import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import { holdsProviderSession, personAccessToken } from '../auth/managed-session';
import { OidcError } from '../auth/oidc';
import type { AppDeps } from '../deps';
import { readBodyCapped } from '../sources/safe-fetch';
import { answerIn } from './cloud-connections';
import { PRODUCT_NAME } from '@slider/shared';

/*
 * Other apps of the cell, through its MCP gateway (eigen-platform `access.appTools`, E-529):
 * the tools of the apps an admin let Eigen Office use, as the person who asks – their token at
 * the login provider traded for one of the gateway (`APP_TOOLS_SCOPE`, no audience), each app's
 * own rights deciding what that person sees there. Tools are named `<app>_<tool>`.
 *
 * - Only as a person signed in in a browser: their session holds the provider's tokens. The
 *   desktop app and work with nobody signed in get {@link AppToolsError} `not_signed_in`.
 * - The gateway is the cell's own, named by the platform (`APP_TOOLS_URL`): called with the
 *   login provider's fetch, not the guard for addresses people give (it lies inside the cell).
 * - A traded token (it lasts five minutes) is kept until shortly before it ends; one the gateway
 *   turns down is traded once more, then the refusal stands.
 * - One talk with the gateway per {@link appToolsReach}: what a page asks at once (the list, then
 *   each app) says hello once.
 */

/** Why the other apps' tools are not there – each said its own way. */
export type AppToolsFailure =
  /** No browser sign-in of the person holds tokens (desktop app, signed out, nobody there). */
  | 'not_signed_in'
  /** The provider would not trade the token, or the gateway or the app turned it down. */
  | 'refused'
  /** The provider, the gateway or the app did not answer. */
  | 'unreachable';

export class AppToolsError extends Error {
  constructor(
    readonly code: AppToolsFailure,
    message: string,
  ) {
    super(message);
    this.name = 'AppToolsError';
  }
}

/** A tool as the gateway lists it: `name` is `<app>_<tool>`; the rest as the app wrote it. */
export interface AppTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  [key: string]: unknown;
}

/** What a tool answered, as MCP has it. */
export interface AppToolResult {
  content: unknown[];
  structuredContent?: unknown;
  isError?: boolean;
}

/** An answer of the gateway, read whole. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;
/** Tools listed per person, at most. */
const MAX_TOOLS = 500;
/** How long a person's tool list is kept: pages ask on opening. */
const LIST_TTL_MS = 60_000;
/** A traded token this close to its end is traded anew. */
const TOKEN_MARGIN_MS = 30_000;
const TIMEOUT_MS = 60_000;

const traded = new Map<string, { token: string; until: number }>();
const listed = new Map<string, { tools: AppTool[]; until: number }>();

/** Whether this instance reaches other apps' tools at all. */
export const appToolsOn = (deps: Pick<AppDeps, 'config' | 'oidc'>): boolean =>
  Boolean(deps.config.appTools && deps.config.auth.managed && deps.oidc);

/** The provider's refusal or silence, as one of ours. */
function fromOidc(error: unknown): never {
  if (error instanceof OidcError) {
    throw new AppToolsError(error.unreachable ? 'unreachable' : 'refused', error.message);
  }
  throw error;
}

/** A token of the gateway for `userId`: kept, else traded from their access token. */
async function gatewayToken(deps: AppDeps, userId: string): Promise<string> {
  const config = deps.config.appTools;
  const client = deps.oidc;
  if (!config || !client || !deps.config.auth.managed)
    throw new AppToolsError('refused', 'Other apps of the cell are not connected here.');
  const now = deps.clock.now().getTime();
  const kept = traded.get(userId);
  // Kept only while they are signed in: signing out ends what was traded for them too.
  if (kept && kept.until - TOKEN_MARGIN_MS > now && (await holdsProviderSession(deps, userId)))
    return kept.token;
  traded.delete(userId);
  const access = await personAccessToken(deps, userId).catch(fromOidc);
  if (!access)
    throw new AppToolsError(
      'not_signed_in',
      'Nobody is signed in in a browser for this person: other apps are reached only as them.',
    );
  const { accessToken, accessExpiresAt } = await client
    .exchangeToken(access, config.scope)
    .catch(fromOidc);
  traded.set(userId, { token: accessToken, until: accessExpiresAt });
  return accessToken;
}

/** One talk with the gateway as `userId`: said hello, then asked. */
class GatewaySession {
  private id: string | null = null;
  private version: string | null = null;
  private next = 1;

  constructor(
    private readonly deps: AppDeps,
    private readonly userId: string,
    private token: string,
  ) {}

  private async post(body: object): Promise<Response> {
    const config = this.deps.config.appTools;
    const client = this.deps.oidc;
    if (!config || !client) throw new AppToolsError('refused', 'No gateway.');
    const send = () =>
      client
        .fetch(config.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            authorization: `Bearer ${this.token}`,
            ...(this.version && { 'mcp-protocol-version': this.version }),
            ...(this.id && { 'mcp-session-id': this.id }),
          },
          body: JSON.stringify(body),
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        .catch(() => {
          throw new AppToolsError('unreachable', 'The cell’s MCP gateway does not answer.');
        });
    let response = await send();
    if (response.status === 401 || response.status === 403) {
      // A token the gateway no longer takes: traded once more, never an OAuth sign-in.
      await response.body?.cancel();
      traded.delete(this.userId);
      this.token = await gatewayToken(this.deps, this.userId);
      response = await send();
    }
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      traded.delete(this.userId);
      throw new AppToolsError(
        'refused',
        `The cell’s MCP gateway turns the call down (${response.status}).`,
      );
    }
    if (response.status >= 500)
      throw new AppToolsError('unreachable', `The cell’s MCP gateway fails (${response.status}).`);
    return response;
  }

  async request(method: string, params: object = {}): Promise<Record<string, unknown>> {
    const id = this.next++;
    const response = await this.post({ jsonrpc: '2.0', id, method, params });
    const bytes = await readBodyCapped(response, MAX_ANSWER_BYTES).catch(() => {
      throw new AppToolsError('unreachable', 'The answer is too large or broke off.');
    });
    const answer = answerIn(
      new TextDecoder().decode(bytes),
      response.headers.get('content-type') ?? '',
      id,
    );
    if (!answer)
      throw new AppToolsError(
        response.ok ? 'unreachable' : 'refused',
        `The cell’s MCP gateway does not answer as expected (${response.status}).`,
      );
    if (answer.error) {
      // A call that could not run as asked (no such tool, wrong arguments: JSON-RPC's -32601 and
      // -32602) is that call's failure, as MCP has tool errors – not a refusal of the person.
      const message = answer.error.message ?? 'The gateway reports an error.';
      if (answer.error.code === -32601 || answer.error.code === -32602)
        return { content: [{ type: 'text', text: message }], isError: true };
      throw new AppToolsError('refused', message);
    }
    if (method === 'initialize') this.id = response.headers.get('mcp-session-id');
    return answer.result ?? {};
  }

  async hello(): Promise<void> {
    const said = await this.request('initialize', {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: PRODUCT_NAME, version: '1' },
    });
    this.version = typeof said.protocolVersion === 'string' ? said.protocolVersion : null;
    const done = await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    await done.body?.cancel();
  }
}

async function session(deps: AppDeps, userId: string): Promise<GatewaySession> {
  const opened = new GatewaySession(deps, userId, await gatewayToken(deps, userId));
  await opened.hello();
  return opened;
}

/** What reaches the other apps for one person: their tools, a call of one. */
export interface AppToolsReach {
  tools: () => Promise<AppTool[]>;
  call: (name: string, args: Record<string, unknown>) => Promise<AppToolResult>;
}

/**
 * The other apps as `userId`, for one piece of work: one talk with the gateway, opened when first
 * needed (a kept tool list needs none) and used for every call after.
 */
export function appToolsReach(deps: AppDeps, userId: string): AppToolsReach {
  let talk: Promise<GatewaySession> | null = null;
  const open = () => (talk ??= session(deps, userId));
  return {
    tools: async () => {
      if (!appToolsOn(deps)) return [];
      const now = deps.clock.now().getTime();
      const kept = listed.get(userId);
      // Kept only while they are signed in, as the traded token is.
      if (kept && kept.until > now && (await holdsProviderSession(deps, userId))) return kept.tools;
      const gateway = await open();
      const tools: AppTool[] = [];
      let cursor: string | undefined;
      do {
        const page = await gateway.request('tools/list', cursor ? { cursor } : {});
        for (const each of Array.isArray(page.tools)
          ? (page.tools as Record<string, unknown>[])
          : []) {
          if (typeof each.name === 'string') tools.push(each as AppTool);
        }
        cursor = typeof page.nextCursor === 'string' ? page.nextCursor : undefined;
      } while (cursor && tools.length < MAX_TOOLS);
      const all = tools.slice(0, MAX_TOOLS);
      listed.set(userId, { tools: all, until: now + LIST_TTL_MS });
      return all;
    },
    call: async (name, args) => {
      if (!appToolsOn(deps))
        throw new AppToolsError('refused', 'Other apps of the cell are not connected here.');
      const result = await (await open()).request('tools/call', { name, arguments: args });
      return {
        content: Array.isArray(result.content) ? result.content : [],
        ...('structuredContent' in result && { structuredContent: result.structuredContent }),
        ...(result.isError === true && { isError: true }),
      };
    },
  };
}

/**
 * The tools of the other apps `userId` may use from here, whole as the gateway lists them (every
 * page), kept a minute. Empty when the instance reaches none ({@link appToolsOn}).
 */
export const appToolsOf = (deps: AppDeps, userId: string): Promise<AppTool[]> =>
  appToolsReach(deps, userId).tools();

/** Calls one tool (`<app>_<tool>`) as `userId`; its answer as MCP gives it. */
export const callAppTool = (
  deps: AppDeps,
  userId: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<AppToolResult> => appToolsReach(deps, userId).call(name, args);

/** The app a gateway tool belongs to: `forgejo_list_issues` → `forgejo` (app names have no `_`). */
export const appOfTool = (name: string): string => name.split('_', 1)[0] ?? name;

/** The tools by the app they belong to. */
export function toolsByApp(tools: readonly AppTool[]): Map<string, AppTool[]> {
  const apps = new Map<string, AppTool[]>();
  for (const tool of tools) {
    const app = appOfTool(tool.name);
    apps.set(app, [...(apps.get(app) ?? []), tool]);
  }
  return apps;
}

/** Forgets what is kept (tests). Signing out needs none: what is kept holds only while signed in. */
export function forgetAppTools(userId?: string): void {
  if (userId) {
    traded.delete(userId);
    listed.delete(userId);
  } else {
    traded.clear();
    listed.clear();
  }
}
