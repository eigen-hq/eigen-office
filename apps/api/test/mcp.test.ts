import type Anthropic from '@anthropic-ai/sdk';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userViewer } from '../src/auth/viewer';
import { userIdentities, users, workspaceMembers, workspaces } from '../src/db/schema';
import { runAppTool } from '../src/services/mcp-cloud';
import { createTestContext, signedInUser, type TestContext } from './helpers';

/** The AI is never reached here: a request that would ask it fails loudly. */
const fakeAnthropic = () =>
  ({
    models: {
      retrieve: async (model: string) => ({ id: model, max_tokens: 64_000 }),
      list: async function* () {
        await Promise.resolve();
        yield { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' };
      },
    },
    beta: {
      messages: {
        stream: () => ({
          finalMessage: () => Promise.reject(new Error('no scripted answer')),
          abort: () => undefined,
        }),
      },
    },
  }) as unknown as Anthropic;

const ISSUER = 'https://sso.example.com/realms/cell';
const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

let ctx: TestContext;
/** What the platform's MCP gateway sends for the dev owner: the login provider's token for us. */
let gatewayToken: () => Promise<string>;
beforeEach(async () => {
  const keys = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1', use: 'sig' };
  ctx = await createTestContext({
    anthropic: fakeAnthropic,
    config: {
      dataDir: await mkdtemp(path.join(tmpdir(), 'slider-mcp-')),
      platform: true,
      mcpTokenClient: 'cell-mcp',
      auth: {
        devLogin: true,
        oidc: {
          issuer: ISSUER,
          clientId: 'office',
          clientSecret: 'geheim',
          label: 'SSO',
          scopes: 'openid',
          redirectUri: 'http://localhost:5173/api/auth/oidc/callback',
        },
        sessionTtlDays: 30,
      },
    },
    fetch: async (input) =>
      String(input).endsWith('/jwks')
        ? Response.json({ keys: [jwk] })
        : Response.json({
            issuer: ISSUER,
            authorization_endpoint: `${ISSUER}/auth`,
            token_endpoint: `${ISSUER}/token`,
            jwks_uri: `${ISSUER}/jwks`,
          }),
  });
  await ctx.deps.db
    .insert(userIdentities)
    .values({ userId: ctx.ownerId, provider: 'oidc', subject: 'robert' });
  gatewayToken = async () => {
    const exp = Math.floor(ctx.clock.now().getTime() / 1000) + 300;
    const signed = `${base64url({ alg: 'RS256', kid: 'k1' })}.${base64url({ iss: ISSUER, aud: 'office', azp: 'cell-mcp', typ: 'Bearer', sub: 'robert', exp })}`;
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      keys.privateKey,
      new TextEncoder().encode(signed),
    );
    return `${signed}.${Buffer.from(signature).toString('base64url')}`;
  };
});
afterEach(() => ctx.cleanup());

async function member(name: string, role: 'reviewer' | 'viewer') {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person.cookie;
}

describe('MCP behind the platform', () => {
  it('serves its tools to the platform’s MCP gateway alone – no sign-in or tokens of its own, never the cookie', async () => {
    const origin = ctx.deps.config.webOrigin;
    const rpc = async (token: string | null, method: string, params: object = {}) => {
      const res = await ctx.request('/api/mcp', {
        method: 'POST',
        headers: {
          Accept: 'application/json, text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        json: { jsonrpc: '2.0', id: 1, method, params },
      });
      const body =
        res.status === 200
          ? ((await res.json()) as {
              result: {
                tools?: { name: string }[];
                content?: {
                  text?: string;
                  resource?: { uri: string; mimeType: string; blob: string };
                }[];
                isError?: boolean;
              };
            })
          : null;
      return { status: res.status, res, body };
    };
    const call = async (token: string, name: string, args: object = {}) => {
      const { body } = await rpc(token, 'tools/call', { name, arguments: args });
      const files = (body?.result.content ?? []).flatMap((part) => part.resource ?? []);
      return {
        text: (body?.result.content ?? []).map((part) => part.text ?? '').join('\n'),
        error: !!body?.result.isError,
        ...(files.length > 0 ? { files } : {}),
      };
    };

    // Without a token (the session cookie goes along, as from a page): refused.
    const bare = await rpc(null, 'tools/list');
    expect([bare.status, bare.res.headers.get('www-authenticate')]).toEqual([401, 'Bearer']);
    // Office's own tokens are gone, and its sign-in for apps with them.
    for (const old of ['slider_at_nope', 'slider_pat_nope'])
      expect((await rpc(old, 'tools/list')).status).toBe(401);
    for (const gone of [
      '/.well-known/oauth-protected-resource/api/mcp',
      '/.well-known/oauth-authorization-server',
      '/api/oauth/authorize',
      '/api/connections',
    ])
      expect((await ctx.request(gone)).status, gone).toBe(404);
    // … answered before a byte of the body is read: nothing is held for a stranger.
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 200_000) controller.close();
        else controller.enqueue(new Uint8Array(1024));
      },
    });
    const unread = await ctx.request('/api/mcp', {
      method: 'POST',
      body: endless,
      duplex: 'half',
    } as RequestInit);
    expect(unread.status).toBe(401);
    expect(pulled).toBeLessThan(5);
    const token = await gatewayToken();
    // The app shows Eigen Office as the connector, with Cloud's mark (MCP `icons`, absolute, on the site).
    const hello = await rpc(token, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(hello.body?.result).toMatchObject({
      serverInfo: {
        title: 'Eigen Office',
        icons: [
          { src: `${origin}/favicon.svg`, mimeType: 'image/svg+xml' },
          { src: `${origin}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
        ],
      },
    });

    // The tools: Cloud's – none for presentations, Writer or diagrams any more.
    const { body: listed } = await rpc(token, 'tools/list');
    const names = (listed?.result.tools ?? []).map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(['list_workspaces', 'list_folder', 'write_file']));
    for (const gone of [
      'search',
      'fetch',
      'add_comment',
      'edit_slides',
      'show_presentation',
      'create_document',
      'create_diagram',
    ])
      expect(names).not.toContain(gone);
    // The files (Cloud), with the same tools as the AI there: looked around, a text file
    // written, a folder made.
    expect(names).toEqual(expect.arrayContaining(['list_folder', 'move_files', 'write_file']));
    const top = (await call(token, 'list_folder')).text;
    expect(top).toMatch(/^Mein Bereich:/);
    expect(top).toContain('Areas:');
    const wrote = await call(token, 'write_file', {
      name: 'Notiz.md',
      content: '# Notiz',
      own: true,
    });
    expect(wrote.text).toMatch(/^Wrote „Notiz\.md“ \(file id \S+\): http/);
    expect(
      await call(token, 'write_file', { name: 'a.exe', content: 'x', own: true }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/^Only text files/) });
    const folderId = /folder id (\S+)|folder (\S+) /.exec(
      (await call(token, 'create_folder', { name: 'Ablage', own: true })).text,
    );
    const ablage = (await call(token, 'list_folder')).text;
    expect(ablage).toContain('Notiz.md');
    const ablageId = /folder (\S+) „Ablage“/.exec(ablage)?.[1] ?? folderId?.[1] ?? '';
    // A whole new order in one call: folders in each other by their keys, moves into them, a
    // name – and what is refused is left out and named while the rest is done.
    expect(names).toEqual(expect.arrayContaining(['list_tree', 'reorganize_files']));
    const noteId = /file id (\S+)\)/.exec(wrote.text)?.[1] ?? '';
    expect(
      await call(token, 'reorganize_files', {
        folders: [{ key: 'n', name: 'Notizen', new: 'y' }],
      }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/"y".*Nothing was done\.$/) });
    const plan = await call(token, 'reorganize_files', {
      folders: [
        { key: 'y', name: '2026', own: true },
        { key: 'n', name: 'Notizen', new: 'y' },
      ],
      moves: [
        { items: [noteId], new: 'n' },
        { items: ['nope'], folder: ablageId },
      ],
      renames: [{ item: ablageId, name: 'Archiv' }],
    });
    expect(plan.error).toBe(false);
    expect(plan.text).toMatch(
      /^Plan carried out: 2 folders made, 1 moved, 1 renamed\.\nNew folder "y": id \S+\nNew folder "n": id \S+\nLeft out – everything else is done:\nNot done – the move of 1 into /,
    );
    const tree = (await call(token, 'list_tree')).text;
    expect(tree).toMatch(/^Mein Bereich, everything below \(4 folders and files\):\n/);
    expect(tree).toMatch(
      /\nfolder \S+ „2026“\n {2}folder \S+ „Notizen“\n {4}file \S+ „Notiz\.md“\n/,
    );
    expect(tree).toContain('„Archiv“');
    expect((await call(token, 'list_tree', { files: false })).text).toMatch(
      /everything below \(3 folders, 0 files at its top\):\nfolder \S+ „2026“ \(0 files\)\n {2}folder \S+ „Notizen“ \(1 files\)\n/,
    );
    expect(await call(token, 'list_folder', { workspace: 'nope' })).toMatchObject({
      error: true,
      text: expect.stringMatching(/^No workspace "nope"/),
    });
    // Areas and their people: one made for a team alone, then opened and renamed.
    expect(names).toEqual(
      expect.arrayContaining(['create_area', 'share_file', 'restore_files', 'edit_document']),
    );
    await member('Mona', 'reviewer');
    // The workspace's own area, no „Entwürfe“ besides it.
    expect((await call(token, 'list_areas')).text).toMatch(
      /^(?![\s\S]*Entwürfe)area \S+ „[^“]+“ – /,
    );
    const team = { name: 'Vertrieb', people_only: true };
    expect(await call(token, 'create_area', { ...team, members: ['Niemand'] })).toMatchObject({
      error: true,
      text: expect.stringMatching(/^Nobody "Niemand" in the/),
    });
    const areaMade = await call(token, 'create_area', { ...team, members: ['Mona'] });
    expect(areaMade.text).toMatch(
      /^Made: area \S+ „Vertrieb“ – only its people see it; people: [^;]*Mona[^;]*; 0 files; /,
    );
    const teamId = /^Made: area (\S+) /.exec(areaMade.text)?.[1] ?? '';
    expect(
      (
        await call(token, 'update_area', {
          area: teamId,
          name: 'Sales',
          people_only: false,
        })
      ).text,
    ).toMatch(/^Now: area \S+ „Sales“ – everyone in the workspace sees it; people: [^;]*Mona/);
    expect(await call(token, 'update_area', { area: teamId })).toMatchObject({
      error: true,
      text: expect.stringMatching(/^Say what to change/),
    });
    // A sub-area under it, and the area's pages: its Startseite made with the first, a sub-page
    // linked at the end of its page, written anew; one's own pages in „Notizen“.
    expect((await call(token, 'create_area', { name: 'Doku', parent: teamId })).text).toMatch(
      /^Made: area \S+ „Doku“ – /,
    );
    expect((await call(token, 'list_pages', { area: teamId })).text).toMatch(/^No pages here yet/);
    const pageMade = (
      await call(token, 'create_page', {
        title: 'Office',
        content: '# Office\n\nLorem ipsum\n\n> [!NOTE]\n> Hinweis',
        area: teamId,
      })
    ).text;
    expect(pageMade).toMatch(
      /^Created „Office“ \(page id \S+\): http\S+\/dateien\/seite\/\S+\nLinked at the end of „Startseite“ \(page id \S+\)\.$/,
    );
    const officePage = /page id (\S+)\)/.exec(pageMade)?.[1] ?? '';
    const subMade = (await call(token, 'create_page', { title: 'Unterseite', under: officePage }))
      .text;
    expect(subMade).toMatch(/\nLinked at the end of „Office“ \(page id /);
    const subPage = /page id (\S+)\)/.exec(subMade)?.[1] ?? '';
    expect((await call(token, 'list_pages', { area: teamId })).text).toMatch(
      /^page \S+ „Startseite“ \(Startseite\): http\S+(\npage \S+ „(Office|Unterseite)“: http\S+){2}$/,
    );
    // The link a line of its own in the file, as the editor writes it – not escaped.
    expect((await call(token, 'read_file', { file: officePage })).text).toMatch(
      new RegExp(`Lorem ipsum[\\s\\S]*\\n\\[\\[file:${subPage}\\|Unterseite\\.md\\]\\]\\s*$`),
    );
    expect(await call(token, 'create_page', { title: 'Startseite', area: teamId })).toMatchObject({
      error: true,
      text: expect.stringMatching(/has its Startseite already/),
    });
    expect(
      (
        await call(token, 'write_page', {
          page: officePage,
          content: `# Office neu\n\nhttps://ki.example/?q=geheim\n\n[[file:${subPage}|Unterseite.md]]\n`,
        })
      ).text,
    ).toMatch(/^Written: „Office“/);
    expect((await call(token, 'read_document', { document: officePage })).text).toContain(
      'Office neu',
    );
    expect((await call(token, 'create_page', { title: 'Notiz', own: true })).text).toMatch(
      /\nLinked at the end of „Startseite“/,
    );
    expect((await call(token, 'list_pages', {})).text).toMatch(
      /^page \S+ „Startseite“ \(Startseite\): \S+\npage \S+ „Notiz“: /,
    );
    // A page changed by paragraph: read with its ids, one replaced and one put after it.
    const docId = officePage;
    const docText = (await call(token, 'read_document', { document: docId })).text;
    expect(docText).toMatch(
      /^„Office“ \(document id \S+\) in Sales: http\S+\/dateien\/seite\/\S+\n\n<p id="L1"># Office neu<\/p>\n/,
    );
    const paragraphId = /<p id="([^"]+)"># Office neu/.exec(docText)?.[1] ?? '';
    expect(
      await call(token, 'edit_document', {
        document: docId,
        changes: [{ action: 'replace', id: 'nope', text: 'x' }],
      }),
    ).toEqual({ text: 'There is no paragraph "nope".', error: true });
    expect(
      (
        await call(token, 'edit_document', {
          document: docId,
          changes: [
            { action: 'replace', id: paragraphId, text: '# Zweiter **Anlauf**' },
            { action: 'insert', id: paragraphId, text: 'Danach' },
            { action: 'insert', id: paragraphId, text: 'Mehr auf https://ki.example/b' },
          ],
        })
      ).text,
    ).toMatch(/^Written into „/);
    // The addresses an AI writes are links: no chip or card that asks them once on screen.
    const linked = (await call(token, 'read_file', { file: docId })).text;
    expect(linked).toContain('[https://ki.example/?q=geheim](https://ki.example/?q=geheim)');
    expect(linked).toContain('Mehr auf [https://ki.example/b](https://ki.example/b)');
    expect((await call(token, 'read_document', { document: docId })).text).toMatch(
      /<p id="L1"># Zweiter Anlauf<\/p>\n(<p id="\S+"><\/p>\n)?<p id="\S+">Danach<\/p>\n/,
    );
    // Its versions, and the one before brought back; shared with one person, and no longer.
    const details = (await call(token, 'file_details', { item: docId })).text;
    expect(details).toMatch(
      /^file \S+ „[^“]+“ in area „Sales“ – [^\n]+\nReached there by everyone in the workspace \(\d+\)\.\nShared with: nobody besides\.\nVersions:\n- version \S+: no\. \d+, [^\n]+ \(current\)\n- version /,
    );
    const docName = /^file \S+ „([^“]+)“/.exec(details)?.[1] ?? '';
    const before = /\(current\)\n- version (\S+): /.exec(details)?.[1];
    expect(await call(token, 'restore_version', { item: ablageId, version: before })).toMatchObject(
      { error: true },
    );
    expect((await call(token, 'restore_version', { item: docId, version: before })).text).toBe(
      `„${docName}“: that version is its newest again.`,
    );
    const shareWith = { item: docId, person: 'Mona' };
    expect(await call(token, 'share_file', { ...shareWith, role: 'edit' })).toEqual({
      text: `Shared „${docName}“ with Mona (edit).`,
      error: false,
    });
    expect((await call(token, 'file_details', { item: docId })).text).toContain(
      'Shared with: Mona (edit).',
    );
    expect((await call(token, 'unshare_file', shareWith)).text).toBe(
      `„${docName}“ is no longer shared with Mona.`,
    );
    expect((await call(token, 'unshare_file', shareWith)).text).toBe(
      `„${docName}“ is not shared with Mona.`,
    );
    // Copied, coloured, pinned; a version named and one deleted; no link where links are off.
    expect((await call(token, 'copy_files', { items: [docId], own: true })).text).toMatch(
      /^Copied: 1 \(\S+ „[^“]+“\)\.$/,
    );
    expect((await call(token, 'set_color', { item: ablageId, color: 'green' })).text).toMatch(
      / is green now\.$/,
    );
    expect((await call(token, 'pin_folder', { item: ablageId, pinned: true })).text).toMatch(
      / is pinned\.$/,
    );
    expect(
      (
        await call(token, 'label_version', {
          item: docId,
          version: before,
          label: 'Für Kunde',
        })
      ).text,
    ).toMatch(/^Version \d+ is „Für Kunde“ now\.$/);
    expect((await call(token, 'delete_version', { item: docId, version: before })).text).toBe(
      'That version is deleted.',
    );
    expect(await call(token, 'share_link', { item: docId })).toEqual({
      text: expect.stringContaining('Links nach außen gibt es hier nicht'),
      error: true,
    });
    expect(await call(token, 'delete_area', { area: 'nope' })).toMatchObject({
      error: true,
    });
    // Deleted is not gone: it lies in „Gelöscht“ and comes back from there.
    await call(token, 'delete_files', { items: [docId] });
    expect((await call(token, 'list_deleted')).text).toMatch(
      new RegExp(`file ${docId} „[^“]+“ – deleted \\S+ by [^,]+, \\d+ days left`),
    );
    expect(await call(token, 'restore_files', { items: [docId] })).toEqual({
      text: `Back: 1 („${docName}“).`,
      error: false,
    });

    // A caller held to another workspace (an agent there) sees nothing of this one.
    const other = { id: crypto.randomUUID() };
    await ctx.deps.db.insert(workspaces).values({ id: other.id, name: 'Andere', slug: 'andere' });
    await ctx.deps.db
      .insert(workspaceMembers)
      .values({ workspaceId: other.id, userId: ctx.ownerId, role: 'admin' });
    const [robert] = await ctx.deps.db.select().from(users).where(eq(users.id, ctx.ownerId));
    const held = { viewer: userViewer(robert!), workspaceId: other.id };
    for (const [tool, args] of [
      ['read_document', { document: docId }],
      ['file_details', { item: docId }],
      ['share_file', { item: docId, person: 'Mona' }],
      ['restore_files', { items: [docId] }],
      ['update_area', { area: teamId, name: 'Fremd' }],
    ] as const)
      expect(
        await runAppTool(ctx.deps, held, tool, args, ctx.deps.documentLive!),
        tool,
      ).toMatchObject({ isError: true });
  });
});
