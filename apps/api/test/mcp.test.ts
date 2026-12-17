import type Anthropic from '@anthropic-ai/sdk';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { workspaceMembers, workspaces } from '../src/db/schema';
import { LiveHub } from '../src/realtime/live-hub';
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

let ctx: TestContext;
let live: LiveHub;
beforeEach(async () => {
  live = new LiveHub();
  ctx = await createTestContext({
    live,
    anthropic: fakeAnthropic,
    config: { dataDir: await mkdtemp(path.join(tmpdir(), 'slider-mcp-')) },
  });
});
afterEach(() => ctx.cleanup());

async function member(name: string, role: 'reviewer' | 'viewer') {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person.cookie;
}

describe('KI-Apps over MCP', () => {
  it('lets AI apps in over MCP – OAuth with PKCE or a token, held to a workspace, never the cookie', async () => {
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

    // Without a token (the session cookie goes along, as from a page): 401 with where to sign in.
    const bare = await rpc(null, 'tools/list');
    expect(bare.status).toBe(401);
    expect(bare.res.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp"`,
    );
    expect((await rpc('slider_at_nope', 'tools/list')).status).toBe(401);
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
    const resource = await (
      await ctx.request('/.well-known/oauth-protected-resource/api/mcp')
    ).json();
    expect(resource).toMatchObject({
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
    });
    const server = await (await ctx.request('/.well-known/oauth-authorization-server')).json();
    expect(server).toMatchObject({
      token_endpoint: `${origin}/api/oauth/token`,
      code_challenge_methods_supported: ['S256'],
    });

    // OAuth: registration, consent on /verbinden (for one workspace), code with PKCE, tokens.
    const redirect = 'https://claude.ai/api/mcp/auth_callback';
    const registered = await ctx.request('/api/oauth/register', {
      method: 'POST',
      json: { client_name: 'Claude', redirect_uris: [redirect] },
    });
    expect(registered.status).toBe(201);
    // These need no session: a body is not read further than they need.
    expect(
      (
        await ctx.request('/api/oauth/register', {
          method: 'POST',
          json: { client_name: 'x'.repeat(70_000), redirect_uris: [redirect] },
        })
      ).status,
    ).toBe(413);
    const { client_id } = (await registered.json()) as { client_id: string };
    const verifier = 'v'.repeat(64);
    const challenge = Buffer.from(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    ).toString('base64url');
    const authorize = await ctx.request(
      `/api/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state: 's1' })}`,
      { redirect: 'manual' },
    );
    expect(authorize.status).toBe(302);
    const request = new URL(authorize.headers.get('location')!, origin).searchParams.get(
      'anfrage',
    )!;
    expect(
      (
        await ctx.request(
          `/api/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: 'https://evil.example/cb', code_challenge: challenge, code_challenge_method: 'S256' })}`,
          { redirect: 'manual' },
        )
      ).status,
    ).toBe(400);
    // A wrong request of a registered client is shown, not sent to its address: anyone may
    // register any address, so that would be an open redirect without sign-in.
    const wrong = await ctx.request(
      `/api/oauth/authorize?${new URLSearchParams({ response_type: 'token', client_id, redirect_uri: redirect })}`,
      { redirect: 'manual' },
    );
    expect([wrong.status, wrong.headers.get('location')]).toEqual([400, null]);
    expect(
      await (
        await ctx.request('/api/connections/request', { method: 'POST', json: { request } })
      ).json(),
    ).toMatchObject({ clientName: 'Claude' });
    const approved = await ctx.request('/api/connections/approve', {
      method: 'POST',
      json: { request, workspaceId: ctx.workspaceId },
    });
    const back = new URL(((await approved.json()) as { redirectUrl: string }).redirectUrl);
    expect([back.origin + back.pathname, back.searchParams.get('state')]).toEqual([redirect, 's1']);
    const token = (fields: Record<string, string>) =>
      ctx.request('/api/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields),
      });
    const code = back.searchParams.get('code')!;
    const exchange = { grant_type: 'authorization_code', code, redirect_uri: redirect, client_id };
    // The request named its redirect, so must the swap (RFC 6749 4.1.3) – the code stays good.
    const { redirect_uri: _named, ...unnamed } = exchange;
    expect((await token({ ...unnamed, code_verifier: verifier })).status).toBe(400);
    const granted = await token({ ...exchange, code_verifier: verifier });
    expect(granted.status).toBe(200);
    const tokens = (await granted.json()) as { access_token: string; refresh_token: string };
    expect(tokens.access_token).toMatch(/^slider_at_/);
    expect((await token({ ...exchange, code_verifier: verifier })).status).toBe(400);
    // The app shows Eigen Office as the connector, with Cloud's mark (MCP `icons`, absolute, on the site).
    const hello = await rpc(tokens.access_token, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(hello.body?.result).toMatchObject({
      serverInfo: {
        title: 'Eigen Office',
        icons: [
          { src: `${origin}/cloud-favicon.svg`, mimeType: 'image/svg+xml' },
          { src: `${origin}/cloud-icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
        ],
      },
    });

    // The tools: Cloud's and Sender's – none for presentations, Writer or diagrams any more.
    const { body: listed } = await rpc(tokens.access_token, 'tools/list');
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
    const top = (await call(tokens.access_token, 'list_folder')).text;
    expect(top).toMatch(/^Meine Dateien:/);
    expect(top).toContain('Areas:');
    const wrote = await call(tokens.access_token, 'write_file', {
      name: 'Notiz.md',
      content: '# Notiz',
      own: true,
    });
    expect(wrote.text).toMatch(/^Wrote „Notiz\.md“ \(file id \S+\): http/);
    expect(
      await call(tokens.access_token, 'write_file', { name: 'a.exe', content: 'x', own: true }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/^Only text files/) });
    const folderId = /folder id (\S+)|folder (\S+) /.exec(
      (await call(tokens.access_token, 'create_folder', { name: 'Ablage', own: true })).text,
    );
    const ablage = (await call(tokens.access_token, 'list_folder')).text;
    expect(ablage).toContain('Notiz.md');
    const ablageId = /folder (\S+) „Ablage“/.exec(ablage)?.[1] ?? folderId?.[1] ?? '';
    // A whole new order in one call: folders in each other by their keys, moves into them, a
    // name – and what is refused is left out and named while the rest is done.
    expect(names).toEqual(expect.arrayContaining(['list_tree', 'reorganize_files']));
    const noteId = /file id (\S+)\)/.exec(wrote.text)?.[1] ?? '';
    expect(
      await call(tokens.access_token, 'reorganize_files', {
        folders: [{ key: 'n', name: 'Notizen', new: 'y' }],
      }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/"y".*Nothing was done\.$/) });
    const plan = await call(tokens.access_token, 'reorganize_files', {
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
    const tree = (await call(tokens.access_token, 'list_tree')).text;
    expect(tree).toMatch(/^Meine Dateien, everything below \(4 folders and files\):\n/);
    expect(tree).toMatch(
      /\nfolder \S+ „2026“\n {2}folder \S+ „Notizen“\n {4}file \S+ „Notiz\.md“\n/,
    );
    expect(tree).toContain('„Archiv“');
    expect((await call(tokens.access_token, 'list_tree', { files: false })).text).toMatch(
      /everything below \(3 folders, 0 files at its top\):\nfolder \S+ „2026“ \(0 files\)\n {2}folder \S+ „Notizen“ \(1 files\)\n/,
    );
    expect(await call(tokens.access_token, 'list_folder', { workspace: 'nope' })).toMatchObject({
      error: true,
      text: expect.stringMatching(/^No workspace "nope"/),
    });
    // Areas and their people: one made for a team alone, then opened and renamed.
    expect(names).toEqual(
      expect.arrayContaining(['create_area', 'share_file', 'restore_files', 'edit_document']),
    );
    await member('Mona', 'reviewer');
    // The workspace's own area, no „Entwürfe“ besides it.
    expect((await call(tokens.access_token, 'list_areas')).text).toMatch(
      /^(?![\s\S]*Entwürfe)area \S+ „[^“]+“ – /,
    );
    const team = { name: 'Vertrieb', people_only: true };
    expect(
      await call(tokens.access_token, 'create_area', { ...team, members: ['Niemand'] }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/^Nobody "Niemand" in the/) });
    const areaMade = await call(tokens.access_token, 'create_area', { ...team, members: ['Mona'] });
    expect(areaMade.text).toMatch(
      /^Made: area \S+ „Vertrieb“ – only its people see it; people: [^;]*Mona[^;]*; 0 files; /,
    );
    const teamId = /^Made: area (\S+) /.exec(areaMade.text)?.[1] ?? '';
    expect(
      (
        await call(tokens.access_token, 'update_area', {
          area: teamId,
          name: 'Sales',
          people_only: false,
        })
      ).text,
    ).toMatch(/^Now: area \S+ „Sales“ – everyone in the workspace sees it; people: [^;]*Mona/);
    expect(await call(tokens.access_token, 'update_area', { area: teamId })).toMatchObject({
      error: true,
      text: expect.stringMatching(/^Say what to change/),
    });
    // A sub-area under it, and the area's pages: its Startseite made with the first, a sub-page
    // linked at the end of its page, written anew; one's own pages in „Notizen“.
    expect(
      (await call(tokens.access_token, 'create_area', { name: 'Doku', parent: teamId })).text,
    ).toMatch(/^Made: area \S+ „Doku“ – /);
    expect((await call(tokens.access_token, 'list_pages', { area: teamId })).text).toMatch(
      /^No pages here yet/,
    );
    const pageMade = (
      await call(tokens.access_token, 'create_page', {
        title: 'Office',
        content: '# Office\n\nLorem ipsum\n\n> [!NOTE]\n> Hinweis',
        area: teamId,
      })
    ).text;
    expect(pageMade).toMatch(
      /^Created „Office“ \(page id \S+\): http\S+\/dateien\/seite\/\S+\nLinked at the end of „Startseite“ \(page id \S+\)\.$/,
    );
    const officePage = /page id (\S+)\)/.exec(pageMade)?.[1] ?? '';
    const subMade = (
      await call(tokens.access_token, 'create_page', { title: 'Unterseite', under: officePage })
    ).text;
    expect(subMade).toMatch(/\nLinked at the end of „Office“ \(page id /);
    const subPage = /page id (\S+)\)/.exec(subMade)?.[1] ?? '';
    expect((await call(tokens.access_token, 'list_pages', { area: teamId })).text).toMatch(
      /^page \S+ „Startseite“ \(Startseite\): http\S+(\npage \S+ „(Office|Unterseite)“: http\S+){2}$/,
    );
    // The link a line of its own in the file, as the editor writes it – not escaped.
    expect((await call(tokens.access_token, 'read_file', { file: officePage })).text).toMatch(
      new RegExp(`Lorem ipsum[\\s\\S]*\\n\\[\\[file:${subPage}\\|Unterseite\\.md\\]\\]\\s*$`),
    );
    expect(
      await call(tokens.access_token, 'create_page', { title: 'Startseite', area: teamId }),
    ).toMatchObject({ error: true, text: expect.stringMatching(/has its Startseite already/) });
    expect(
      (
        await call(tokens.access_token, 'write_page', {
          page: officePage,
          content: `# Office neu\n\n[[file:${subPage}|Unterseite.md]]\n`,
        })
      ).text,
    ).toMatch(/^Written: „Office“/);
    expect(
      (await call(tokens.access_token, 'read_document', { document: officePage })).text,
    ).toContain('Office neu');
    expect(
      (await call(tokens.access_token, 'create_page', { title: 'Notiz', own: true })).text,
    ).toMatch(/\nLinked at the end of „Startseite“/);
    expect((await call(tokens.access_token, 'list_pages', {})).text).toMatch(
      /^page \S+ „Startseite“ \(Startseite\): \S+\npage \S+ „Notiz“: /,
    );
    // A page changed by paragraph: read with its ids, one replaced and one put after it.
    const docId = officePage;
    const docText = (await call(tokens.access_token, 'read_document', { document: docId })).text;
    expect(docText).toMatch(
      /^„Office“ \(document id \S+\) in Sales: http\S+\/dateien\/seite\/\S+\n\n<p id="L1"># Office neu<\/p>\n/,
    );
    const paragraphId = /<p id="([^"]+)"># Office neu/.exec(docText)?.[1] ?? '';
    expect(
      await call(tokens.access_token, 'edit_document', {
        document: docId,
        changes: [{ action: 'replace', id: 'nope', text: 'x' }],
      }),
    ).toEqual({ text: 'There is no paragraph "nope".', error: true });
    expect(
      (
        await call(tokens.access_token, 'edit_document', {
          document: docId,
          changes: [
            { action: 'replace', id: paragraphId, text: '# Zweiter **Anlauf**' },
            { action: 'insert', id: paragraphId, text: 'Danach' },
          ],
        })
      ).text,
    ).toMatch(/^Written into „/);
    expect((await call(tokens.access_token, 'read_document', { document: docId })).text).toMatch(
      /<p id="L1"># Zweiter Anlauf<\/p>\n<p id="\S+">Danach<\/p>\n/,
    );
    // Its versions, and the one before brought back; shared with one person, and no longer.
    const details = (await call(tokens.access_token, 'file_details', { item: docId })).text;
    expect(details).toMatch(
      /^file \S+ „[^“]+“ in area „Sales“ – [^\n]+\nReached there by everyone in the workspace \(\d+\)\.\nShared with: nobody besides\.\nVersions:\n- version \S+: no\. \d+, [^\n]+ \(current\)\n- version /,
    );
    const docName = /^file \S+ „([^“]+)“/.exec(details)?.[1] ?? '';
    const before = /\(current\)\n- version (\S+): /.exec(details)?.[1];
    expect(
      await call(tokens.access_token, 'restore_version', { item: ablageId, version: before }),
    ).toMatchObject({ error: true });
    expect(
      (await call(tokens.access_token, 'restore_version', { item: docId, version: before })).text,
    ).toBe(`„${docName}“: that version is its newest again.`);
    const shareWith = { item: docId, person: 'Mona' };
    expect(await call(tokens.access_token, 'share_file', { ...shareWith, role: 'edit' })).toEqual({
      text: `Shared „${docName}“ with Mona (edit).`,
      error: false,
    });
    expect((await call(tokens.access_token, 'file_details', { item: docId })).text).toContain(
      'Shared with: Mona (edit).',
    );
    expect((await call(tokens.access_token, 'unshare_file', shareWith)).text).toBe(
      `„${docName}“ is no longer shared with Mona.`,
    );
    expect((await call(tokens.access_token, 'unshare_file', shareWith)).text).toBe(
      `„${docName}“ is not shared with Mona.`,
    );
    // Copied, coloured, pinned; a version named and one deleted; no link where links are off.
    expect(
      (await call(tokens.access_token, 'copy_files', { items: [docId], own: true })).text,
    ).toMatch(/^Copied: 1 \(\S+ „[^“]+“\)\.$/);
    expect(
      (await call(tokens.access_token, 'set_color', { item: ablageId, color: 'green' })).text,
    ).toMatch(/ is green now\.$/);
    expect(
      (await call(tokens.access_token, 'pin_folder', { item: ablageId, pinned: true })).text,
    ).toMatch(/ is pinned\.$/);
    expect(
      (
        await call(tokens.access_token, 'label_version', {
          item: docId,
          version: before,
          label: 'Für Kunde',
        })
      ).text,
    ).toMatch(/^Version \d+ is „Für Kunde“ now\.$/);
    expect(
      (await call(tokens.access_token, 'delete_version', { item: docId, version: before })).text,
    ).toBe('That version is deleted.');
    expect(await call(tokens.access_token, 'share_link', { item: docId })).toEqual({
      text: expect.stringContaining('Links nach außen gibt es hier nicht'),
      error: true,
    });
    expect(await call(tokens.access_token, 'delete_area', { area: 'nope' })).toMatchObject({
      error: true,
    });
    // Deleted is not gone: it lies in „Gelöscht“ and comes back from there.
    await call(tokens.access_token, 'delete_files', { items: [docId] });
    expect((await call(tokens.access_token, 'list_deleted')).text).toMatch(
      new RegExp(`file ${docId} „[^“]+“ – deleted \\S+ by [^,]+, \\d+ days left`),
    );
    expect(await call(tokens.access_token, 'restore_files', { items: [docId] })).toEqual({
      text: `Back: 1 („${docName}“).`,
      error: false,
    });

    // Refresh tokens rotate, for their own app only.
    const refresh = (refresh_token: string, fields: Record<string, string> = { client_id }) =>
      token({ grant_type: 'refresh_token', refresh_token, ...fields });
    expect((await refresh(tokens.refresh_token, {})).status).toBe(400);
    expect((await refresh(tokens.refresh_token, { client_id: 'slider_client_x' })).status).toBe(
      400,
    );
    const refreshed = await refresh(tokens.refresh_token);
    expect(refreshed.status).toBe(200);
    const fresh = (await refreshed.json()) as { access_token: string; refresh_token: string };
    expect((await rpc(fresh.access_token, 'tools/list')).status).toBe(200);

    // A token held to another workspace sees nothing of this one.
    const other = { id: crypto.randomUUID() };
    await ctx.deps.db.insert(workspaces).values({ id: other.id, name: 'Andere', slug: 'andere' });
    await ctx.deps.db
      .insert(workspaceMembers)
      .values({ workspaceId: other.id, userId: ctx.ownerId, role: 'admin' });
    const made = await ctx.request('/api/connections/tokens', {
      method: 'POST',
      json: { name: 'Claude Code', workspaceId: other.id },
    });
    expect(made.status).toBe(201);
    const held = ((await made.json()) as { token: string }).token;
    expect(held).toMatch(/^slider_pat_/);
    for (const [tool, args] of [
      ['read_document', { document: docId }],
      ['file_details', { item: docId }],
      ['share_file', { item: docId, person: 'Mona' }],
      ['restore_files', { items: [docId] }],
      ['update_area', { area: teamId, name: 'Fremd' }],
    ] as const)
      expect(await call(held, tool, args), tool).toMatchObject({ error: true });

    // „Entfernen“ on /konto ends an app's access at once.
    const connections = (await (await ctx.request('/api/connections')).json()) as {
      connections: { id: string; name: string; kind: string }[];
    };
    expect(connections.connections.map((each) => [each.name, each.kind]).sort()).toEqual([
      ['Claude Code', 'token'],
      ['Claude', 'oauth'],
    ]);
    const byHand = connections.connections.find((each) => each.kind === 'token')!;
    expect((await ctx.request(`/api/connections/${byHand.id}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    expect((await rpc(held, 'tools/list')).status).toBe(401);
    // A replaced refresh token given again right after its renewal – the app asking twice:
    // refused, the connection stays.
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect((await rpc(fresh.access_token, 'tools/list')).status).toBe(200);
    // Later – someone else has it: the connection ends.
    ctx.clock.advance(2 * 60_000);
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect((await rpc(fresh.access_token, 'tools/list')).status).toBe(401);
    expect((await refresh(fresh.refresh_token)).status).toBe(400);
    expect(
      ((await (await ctx.request('/api/connections')).json()) as { connections: [] }).connections,
    ).toEqual([]);
  });
});
