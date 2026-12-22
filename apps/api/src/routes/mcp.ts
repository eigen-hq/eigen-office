import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { PRODUCT_NAME } from '@slider/shared';
import { personOfAccessToken } from '../auth/managed-session';
import { userViewer } from '../auth/viewer';
import type { UserRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { aiLimits } from '../http/ai-limits';
import { MCP_INSTRUCTIONS } from '../services/mcp';
import { DocumentLive } from '../services/documents';
import { APP_TOOLS, runAppTool } from '../services/mcp-cloud';

/*
 * `/api/mcp`: the MCP server (Streamable HTTP, stateless) behind eigen-platform's MCP gateway.
 * People connect their AI apps to the platform, never to Office: it has no sign-in for apps and
 * makes no tokens. Only the login provider's token for the person the gateway calls for opens it
 * (`personOfAccessToken`) – never the session cookie, so no page can make calls in someone's
 * name. Off the platform nothing does.
 */

/** An MCP request's body: no more than this is buffered. */
const MCP_MAX_BODY_BYTES = 96 * 1024 * 1024;

/** `live`: who has a document open – the same one the documents' routes tell through. */
export function mcpRoutes(deps: AppDeps, live = new DocumentLive()) {
  // A long file written (write_file) is the largest call.
  const mcpBody = bodyLimit({ maxSize: MCP_MAX_BODY_BYTES });
  /**
   * Who calls `/mcp`, before a byte of the body is read: without a token (or past the calls a
   * minute) the answer needs none, and a body held for a stranger is memory given away.
   */
  const mcpCaller = createMiddleware<{ Variables: { person: UserRow } }>(async (c, next) => {
    const given = /^Bearer\s+(\S+)\s*$/i.exec(c.req.header('authorization') ?? '')?.[1];
    const person = given && deps.config.platform ? await personOfAccessToken(deps, given) : null;
    if (!person)
      return c.json(
        {
          error: given ? 'invalid_token' : 'unauthorized',
          error_description: given
            ? 'The token is unknown or expired.'
            : `${PRODUCT_NAME} is reached through the platform's MCP gateway.`,
        },
        401,
        { 'WWW-Authenticate': given ? 'Bearer error="invalid_token"' : 'Bearer' },
      );
    // Per person, whatever the tool – the costly ones count in the page's windows too.
    const hit = aiLimits(deps).mcpCalls.hit(person.id);
    if (!hit.allowed)
      return c.json(
        {
          error: 'rate_limited',
          error_description: `Too many calls at once – try again in ${hit.retryAfterS} s.`,
        },
        429,
        { 'Retry-After': String(hit.retryAfterS) },
      );
    c.set('person', person);
    await next();
  });

  return new Hono().all('/mcp', mcpCaller, mcpBody, async (c) => {
    const user = c.var.person;
    // Held to no workspace: the tools pick the person's own.
    const caller = { viewer: userViewer(user), workspaceId: null };
    // The mark the app shows for the connector once connected (MCP `icons`); before that it
    // only has the site's favicon.
    const server = new Server(
      {
        name: 'office',
        title: PRODUCT_NAME,
        version: '1.0.0',
        websiteUrl: deps.config.webOrigin,
        icons: [
          // Eigen's mark, as every page's tab and the installed app wear it.
          {
            src: `${deps.config.webOrigin}/favicon.svg`,
            mimeType: 'image/svg+xml',
            sizes: ['any'],
          },
          {
            src: `${deps.config.webOrigin}/icon-192.png`,
            mimeType: 'image/png',
            sizes: ['192x192'],
          },
        ],
      },
      { capabilities: { tools: {} }, instructions: MCP_INSTRUCTIONS },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: APP_TOOLS }));
    // One request may carry many calls (a JSON-RPC batch): each counts, the first is paid.
    let calls = 0;
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      calls += 1;
      if (calls > 1) {
        const more = aiLimits(deps).mcpCalls.hit(user.id);
        if (!more.allowed)
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Too many calls at once – try again in ${more.retryAfterS} s.`,
              },
            ],
          };
      }
      const args = (request.params.arguments ?? {}) as Record<string, unknown>;
      const result = await runAppTool(deps, caller, request.params.name, args, live);
      return { ...result };
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      void server.close();
    }
  });
}
