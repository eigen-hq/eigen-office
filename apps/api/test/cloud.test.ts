import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import JSZip from 'jszip';
import {
  COVER_BANNER_PRESETS,
  CHAT_FILES_FOLDER,
  CLOUD_TRASH_DAYS,
  CLOUD_TUS_PATH,
  CLOUD_VERSION_DAYS,
  cloudChangesSchema,
  type CloudChanges,
  type CloudConnection,
  cloudHomeSchema,
  cloudListingSchema,
  cloudNodeDetailSchema,
  cloudOverviewSchema,
  cloudPublicSchema,
  type CloudArea,
  type CloudBatchResult,
  type CloudAgentDetail,
  type CloudAgentOrdered,
  type CloudAgentSummary,
  type CloudListing,
  type CloudNode,
  type CloudSearchResult,
  type CloudNodeDetail,
  type CloudShare,
  type CloudUploadResult,
  type ChatChannel,
  type ChatHome,
  type ChatMessagePage,
  type ChatUnread,
  type WorkspaceRole,
} from '@slider/shared';
import {
  cloudAgentFiles,
  cloudAgents,
  cloudConnections,
  cloudAreaMembers,
  cloudAreas,
  cloudEvents,
  cloudNodes,
  cloudVersions,
  attachments,
  decks,
  documentComments,
  workspaceMembers,
  workspaces,
} from '../src/db/schema';
import { keepAgentMessage, openAgentChat } from '../src/services/agent-chats';
import { backfillAreaNotes } from '../src/services/cloud/area-notes-backfill';
import { backfillNoteNames } from '../src/services/cloud/note-names-backfill';
import { sweepCloud } from '../src/services/cloud';
import { summaryOf } from '../src/services/cloud-agents';
import { runTool } from '../src/services/cloud-tools';
import { workspaceStorageUsage } from '../src/services/workspace-storage';
import type { FetchLike } from '../src/sources/safe-fetch';
import { EICAR, startFakeScanner } from './fake-scanner';
import {
  addMember,
  createReadyDeck,
  createTestContext,
  offlineFetch,
  signedInUser,
  uploadAttachment,
  type TestContext,
} from './helpers';

const DAY_MS = 24 * 60 * 60 * 1000;

let ctx: TestContext;
/** A service outside, as a connection reaches it; none: the network is off. */
let outside: FetchLike | null = null;
beforeEach(async () => {
  outside = null;
  // Links for people outside and sharing by hand are off unless an instance turns them on – on
  // here, to check them.
  ctx = await createTestContext({
    config: { cloud: { publicLinks: true, sharing: true } },
    fetch: (input, init) => (outside ?? offlineFetch)(input, init),
  });
});
afterEach(() => ctx.cleanup());

const bytes = (text: string) => new TextEncoder().encode(text);

const member = (name: string, role: WorkspaceRole) => addMember(ctx, name, role);

/** Sends a file whole, as the browser does: the bytes as the body, the rest in the address. */
async function upload(
  name: string,
  content: string | Uint8Array,
  target: Record<string, string> = {},
  cookie?: string,
) {
  const query = new URLSearchParams({ name, ...target });
  const body = typeof content === 'string' ? bytes(content) : content;
  return ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/files?${query}`, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(body.length) },
    cookie,
  });
}
const uploaded = async (...args: Parameters<typeof upload>) => {
  const res = await upload(...args);
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return (await res.json()) as CloudUploadResult;
};

const post = (url: string, json: unknown, cookie?: string) =>
  ctx.request(`/api${url}`, { method: 'POST', json, cookie });
const list = async (query: Record<string, string> = {}, cookie?: string) => {
  const res = await ctx.request(
    `/api/workspaces/${ctx.workspaceId}/cloud/nodes?${new URLSearchParams(query)}`,
    { cookie },
  );
  expect(res.status, await res.clone().text()).toBe(200);
  return cloudListingSchema.parse(await res.json());
};
const homeOf = async (cookie?: string) =>
  cloudHomeSchema.parse(
    await (await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud`, { cookie })).json(),
  );
const searchWith = async (params: string) =>
  (await (
    await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/search?${params}`)
  ).json()) as CloudSearchResult;
const names = (listing: CloudListing) => listing.nodes.map((node) => node.name);
const folder = async (name: string, target: Record<string, string> = {}, cookie?: string) => {
  const res = await post(
    `/workspaces/${ctx.workspaceId}/cloud/folders`,
    { name, ...target },
    cookie,
  );
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()) as CloudNode;
};
const area = async (name: string, more: Record<string, unknown> = {}, cookie?: string) => {
  const res = await post(
    `/workspaces/${ctx.workspaceId}/cloud/areas`,
    { name, color: 'cyan', ...more },
    cookie,
  );
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()) as CloudArea;
};
/** As a computer keeping a copy asks: page by page until nothing waits. */
const changes = async (cursor?: string, cookie?: string, limit = 2) => {
  const nodes = new Map<string, CloudChanges['nodes'][number]>();
  const removed = new Set<string>();
  let reset = false;
  let roots: string[] = [];
  let places: CloudChanges['roots'] = [];
  for (let more = true, first = true; more; first = false) {
    const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
    const res = await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/changes?${query}`, {
      cookie,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const page = cloudChangesSchema.parse(await res.json());
    if (first) reset = page.reset;
    for (const node of page.nodes) nodes.set(node.id, node);
    for (const id of page.removed) removed.add(id);
    ({ cursor, more } = page);
    roots = page.roots.map((root) => root.name);
    places = page.roots;
  }
  return { cursor, nodes, removed, reset, roots, places };
};
const content = (nodeId: string, init: RequestInit & { cookie?: string } = {}, query = '') =>
  ctx.request(`/api/cloud/nodes/${nodeId}/content${query}`, init);
const detail = async (nodeId: string, cookie?: string) => {
  const res = await ctx.request(`/api/cloud/nodes/${nodeId}`, { cookie });
  expect(res.status).toBe(200);
  return cloudNodeDetailSchema.parse(await res.json());
};

describe('Cloud – the workspace’s files', () => {
  it('keeps files and folders: a second upload of a name is its next version, names never clash, bytes come back as sent', async () => {
    const first = await uploaded('Bericht.txt', 'eins');
    expect(first).toMatchObject({ created: true, node: { name: 'Bericht.txt', versionCount: 1 } });
    expect(first.node).toMatchObject({ fileType: 'text', sizeBytes: 4, areaId: null });

    // The same name in the same place: no „Bericht (1).txt“ – a new version.
    const second = await uploaded('bericht.TXT', 'zweite Fassung');
    expect(second).toMatchObject({ created: false, node: { id: first.node.id, versionCount: 2 } });
    expect(second.node.name).toBe('Bericht.txt');
    // The very same bytes again change nothing.
    const again = await uploaded('Bericht.txt', 'zweite Fassung');
    expect(again.node.versionCount).toBe(2);
    // Unless both are wanted.
    const both = await uploaded('Bericht.txt', 'daneben', { keepBoth: '1' });
    expect(both).toMatchObject({ created: true, node: { name: 'Bericht 2.txt' } });
    // Its id given by the app: sent again after a lost answer (both at once too), it is there once –
    // whatever it is called by then. Never another file's new version.
    const named = { id: crypto.randomUUID(), keepBoth: '1' };
    const twice = await Promise.all([
      uploaded('Notiz.md', 'unterwegs', named),
      uploaded('Notiz.md', 'unterwegs', named),
    ]);
    expect(twice.map(({ node }) => node.id)).toEqual([named.id, named.id]);
    await ctx.request(`/api/cloud/nodes/${named.id}`, {
      method: 'PATCH',
      json: { name: 'Zug.md' },
    });
    expect((await uploaded('Notiz.md', 'unterwegs', named)).node.name).toBe('Zug.md');
    // Named by hand as its first line called it already: it keeps that name from then on.
    const calledBy = async (name: string, fromText: boolean) =>
      (await (
        await ctx.request(`/api/cloud/nodes/${line.node.id}`, {
          method: 'PATCH',
          json: { name, fromText },
        })
      ).json()) as { name: string; namedByHand: boolean };
    const line = await uploaded('Zeile.md', 'Zeile');
    expect(await calledBy('Zeile.md', false)).toMatchObject({ namedByHand: true });
    expect(await calledBy('Anders.md', true)).toMatchObject({
      name: 'Zeile.md',
      namedByHand: true,
    });
    await ctx.request('/api/cloud/nodes/trash', { method: 'POST', json: { ids: [line.node.id] } });
    await ctx.request('/api/cloud/nodes/purge', { method: 'POST', json: { ids: [line.node.id] } });
    expect((await upload('Zug.md', 'unterwegs', { id: crypto.randomUUID() })).status).toBe(409);
    await ctx.request('/api/cloud/nodes/trash', { method: 'POST', json: { ids: [named.id] } });
    await ctx.request('/api/cloud/nodes/purge', { method: 'POST', json: { ids: [named.id] } });

    // The bytes: whole, a range, an earlier version, and saved under its real name.
    const whole = await content(first.node.id);
    expect(await whole.text()).toBe('zweite Fassung');
    expect(whole.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(whole.headers.get('Content-Security-Policy')).toContain('sandbox');
    const part = await content(first.node.id, { headers: { Range: 'bytes=0-5' } });
    expect(part.status).toBe(206);
    expect(await part.text()).toBe('zweite');
    expect(part.headers.get('Content-Range')).toBe('bytes 0-5/14');
    const unchanged = await content(first.node.id, {
      headers: { 'If-None-Match': whole.headers.get('ETag') ?? '' },
    });
    expect(unchanged.status).toBe(304);
    const opened = await detail(first.node.id);
    expect(opened.versions.map((version) => [version.number, version.current])).toEqual([
      [2, true],
      [1, false],
    ]);
    const old = await content(first.node.id, {}, `?v=${opened.versions[1]?.id}&download=1`);
    expect(await old.text()).toBe('eins');
    expect(old.headers.get('Content-Disposition')).toContain('attachment; filename="Bericht.txt"');
    // An uploaded page is shown as text or saved – never run in Slider's origin.
    const page = await uploaded('Seite.html', '<script>alert(1)</script>');
    expect((await content(page.node.id)).headers.get('Content-Type')).toContain('text/plain');
    // Nor a „picture“ that called itself a page when it was sent: its name says what it is.
    const fake = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/cloud/files?${new URLSearchParams({ name: 'Bild.jpg' })}`,
      {
        method: 'POST',
        body: bytes('<script>alert(1)</script>'),
        headers: { 'Content-Type': 'text/html', 'Content-Length': '25' },
      },
    );
    const fakeId = ((await fake.json()) as { node: CloudNode }).node.id;
    expect((await content(fakeId)).headers.get('Content-Type')).toBe('image/jpeg');
    await ctx.deps.db.delete(cloudNodes).where(eq(cloudNodes.id, fakeId));
    const program = await uploaded('Programm.exe', 'MZ');
    expect((await content(program.node.id)).headers.get('Content-Disposition')).toMatch(
      /^attachment/,
    );

    // Folders: nested, a dropped folder's path made on the way, sizes counted through.
    const offers = await folder('Angebote');
    expect(
      (await post(`/workspaces/${ctx.workspaceId}/cloud/folders`, { name: 'angebote' })).status,
    ).toBe(409);
    expect(
      (await post(`/workspaces/${ctx.workspaceId}/cloud/folders`, { name: 'a/b' })).status,
    ).toBe(400);
    // „Neuer Ordner“ asks for no name first: one already there is counted on.
    const counted = await post(`/workspaces/${ctx.workspaceId}/cloud/folders`, {
      name: 'angebote',
      numbered: true,
    });
    const beside = (await counted.json()) as CloudNode;
    expect(beside.name).toBe('angebote 2');
    await ctx.deps.db.delete(cloudNodes).where(eq(cloudNodes.id, beside.id));
    // Its id given by the app, a folder and a copy are there once too, however often asked for.
    const own = { id: crypto.randomUUID(), name: 'Angebote', numbered: true };
    const twin = { ids: [own.id], made: { [own.id]: crypto.randomUUID() } };
    for (let time = 0; time < 2; time++) {
      const made = await post(`/workspaces/${ctx.workspaceId}/cloud/folders`, own);
      expect((await made.json()) as CloudNode).toMatchObject({ id: own.id, name: 'Angebote 2' });
      const copy = (await (await post('/cloud/nodes/copy', twin)).json()) as CloudBatchResult;
      expect(copy).toMatchObject({
        nodes: [{ id: twin.made[own.id], name: 'Angebote 3' }],
        skipped: [],
      });
    }
    for (const id of [own.id, twin.made[own.id]!]) {
      await ctx.deps.db.delete(cloudEvents).where(eq(cloudEvents.nodeId, id));
      await ctx.deps.db.delete(cloudNodes).where(eq(cloudNodes.id, id));
    }
    const deep = await uploaded('Nord.pdf', '%PDF-1', { parentId: offers.id, path: '2026/Kunden' });
    const top = await list();
    expect(names(top)).toEqual([
      'Angebote',
      'Bericht 2.txt',
      'Bericht.txt',
      'Programm.exe',
      'Seite.html',
    ]);
    // A folder wears a colour of its own until it is taken off; a file has none.
    const colour = (id: string, color: string | null) =>
      ctx.request(`/api/cloud/nodes/${id}/color`, { method: 'PUT', json: { color } });
    expect(((await (await colour(offers.id, '#AB12EF')).json()) as CloudNode).color).toBe(
      '#ab12ef',
    );
    expect((await colour(deep.node.id, 'red')).status).toBe(400);
    expect(((await (await colour(offers.id, null)).json()) as CloudNode).color).toBeNull();
    // A folder is pinned to the side bar – each person's own – until it is let go; a file is not.
    const pin = (id: string, pinned: boolean) =>
      ctx.request(`/api/cloud/nodes/${id}/pin`, { method: 'PUT', json: { pinned } });
    const pins = async () => (await homeOf()).pins;
    expect(((await (await pin(offers.id, true)).json()) as CloudNode).pinned).toBe(true);
    expect(await pins()).toEqual([{ id: offers.id, name: offers.name, color: null }]);
    expect((await pin(deep.node.id, true)).status).toBe(400);
    expect(((await (await pin(offers.id, false)).json()) as CloudNode).pinned).toBe(false);
    expect(await pins()).toEqual([]);
    // „Favoriten“: files and folders alike, the last marked first, until taken out again.
    const star = (id: string, starred: boolean) =>
      ctx.request(`/api/cloud/nodes/${id}/star`, { method: 'PUT', json: { starred } });
    const starredNames = async () => names(await list({ scope: 'starred' }));
    expect(await starredNames()).toEqual([]);
    expect(((await (await star(offers.id, true)).json()) as CloudNode).starred).toBe(true);
    expect((await star(deep.node.id, true)).status).toBe(200);
    expect(await starredNames()).toEqual([deep.node.name, offers.name]);
    expect((await list()).nodes.find((node) => node.id === offers.id)?.starred).toBe(true);
    expect(((await (await star(offers.id, false)).json()) as CloudNode).starred).toBe(false);
    expect(await starredNames()).toEqual([deep.node.name]);
    // In an area a folder without a colour of its own wears the area's.
    const shelf = await folder('Regal', { areaId: (await area('Lager')).id });
    await pin(shelf.id, true);
    expect((await pins()).map((each) => each.color)).toEqual(['cyan']);
    await pin(shelf.id, false);
    // A folder's card peeks only at files lying directly in it.
    expect(top.nodes[0]).toMatchObject({ kind: 'folder', fileCount: 1, sizeBytes: 6, peek: [] });
    const inside = await list({ folder: deep.node.parentId ?? '' });
    const year = await list({ folder: inside.path.at(-2)?.id ?? '' });
    expect(year.nodes[0]?.peek).toEqual([
      { id: deep.node.id, versionId: deep.node.versionId, fileType: 'pdf', thumbnail: false },
    ]);
    expect(inside.path.map((each) => each.name)).toEqual(['Angebote', '2026', 'Kunden']);
    expect(names(inside)).toEqual(['Nord.pdf']);

    // Rename, move – not into itself, not onto a name that is there.
    const renamed = await ctx.request(`/api/cloud/nodes/${first.node.id}`, {
      method: 'PATCH',
      json: { name: 'Quartalsbericht.txt' },
    });
    expect(((await renamed.json()) as CloudNode).name).toBe('Quartalsbericht.txt');
    const taken = await ctx.request(`/api/cloud/nodes/${first.node.id}`, {
      method: 'PATCH',
      json: { name: 'Bericht 2.txt' },
    });
    expect(taken.status).toBe(409);
    const moved = (await (
      await post('/cloud/nodes/move', {
        ids: [first.node.id, offers.id],
        parentId: deep.node.parentId,
      })
    ).json()) as CloudBatchResult;
    expect(moved.nodes.map((node) => node.name)).toEqual(['Quartalsbericht.txt']);
    expect(moved.skipped[0]?.reason).toContain('nicht in sich selbst');
    expect(names(await list({ folder: deep.node.parentId ?? '' }))).toEqual([
      'Nord.pdf',
      'Quartalsbericht.txt',
    ]);
    const copied = (await (
      await post('/cloud/nodes/copy', { ids: [offers.id] })
    ).json()) as CloudBatchResult;
    expect(copied.nodes[0]).toMatchObject({ name: 'Angebote 2', fileCount: 2 });

    // The search (every word, any case), what was opened last.
    const hits = await searchWith(`q=${encodeURIComponent('BERICHT quartal')}`);
    expect(hits.nodes.map((node) => node.name)).toEqual([
      'Quartalsbericht.txt',
      'Quartalsbericht.txt',
    ]);
    expect(hits.nodes[0]?.location?.folders.map((each) => each.name)).toContain('Kunden');
    // In what files say: found by a word that is in no name, with the place it stands at.
    const said = await searchWith(`in=text&q=${encodeURIComponent('daneben')}`);
    expect(said.pending).toBe(false);
    expect(said.nodes.length).toBeGreaterThan(0);
    expect(said.snippets?.[said.nodes[0]?.id ?? '']?.toLowerCase()).toContain('daneben');
    // Both at once (the search page): what is called so first, then what says so, each once.
    const allHits = await searchWith(`in=all&q=${encodeURIComponent('daneben')}`);
    expect(allHits.nodes.map((node) => node.id)).toEqual(said.nodes.map((node) => node.id));
    const namedFirst = await searchWith(`in=all&q=${encodeURIComponent('BERICHT quartal')}`);
    expect(namedFirst.nodes.slice(0, 2).map((node) => node.name)).toEqual(
      hits.nodes.map((node) => node.name),
    );
    expect(new Set(namedFirst.nodes.map((node) => node.id)).size).toBe(namedFirst.nodes.length);
    // Narrowed by where it lies and whose it is.
    const topHit = hits.nodes[0];
    const narrowedHits = await searchWith(
      `q=${encodeURIComponent('BERICHT quartal')}&area=${topHit?.areaId ?? 'own'}`,
    );
    expect(narrowedHits.nodes.map((node) => node.id)).toContain(topHit?.id);
    expect(narrowedHits.nodes.every((node) => node.areaId === (topHit?.areaId ?? null))).toBe(true);
    expect(
      (await searchWith(`q=${encodeURIComponent('BERICHT quartal')}&owner=${topHit?.owner.id}`))
        .nodes.length,
    ).toBeGreaterThan(0);
    expect(
      (await searchWith(`q=${encodeURIComponent('BERICHT quartal')}&owner=nobody`)).nodes,
    ).toEqual([]);
    expect(
      (await searchWith(`q=${encodeURIComponent('BERICHT quartal')}&area=shared`)).nodes,
    ).toEqual([]);
    const recent = await list({ scope: 'recent' });
    // On top the two copies made last (which of them first is the database's order).
    expect(
      recent.nodes
        .slice(0, 2)
        .map((node) => node.name)
        .sort(),
    ).toEqual(['Nord.pdf', 'Quartalsbericht.txt']);
    expect(recent.nodes.every((node) => node.kind === 'file')).toBe(true);
    // One place's alone: one's own files (an area's: below, with „Pitch.odp“).
    const ownRecent = (await list({ scope: 'recent', area: 'own' })).nodes;
    expect(ownRecent.length).toBeGreaterThan(0);
    expect(ownRecent.every((node) => node.areaId === null)).toBe(true);
    // Its details name what happened to it, a burst of uploads folded into one line.
    const { events } = await detail(first.node.id);
    expect(events.map((event) => event.kind)).toEqual(
      expect.arrayContaining(['uploaded', 'version', 'renamed', 'moved']),
    );
    expect(events.some((event) => event.kind === 'uploaded' && event.more > 0)).toBe(true);
    const kindsOf = async (id = '') => (await detail(id)).events.map((event) => event.kind);
    expect(await kindsOf(offers.id)).toContain('folder_created');
    expect(await kindsOf(copied.nodes[0]?.id)).toContain('copied');

    // „Seiten“'s own: a page made there (and „Notizen“ made on the way) and a diagram drawn on it
    // lie in no list, count, Zuletzt or computer of the files – only among the place's pages, and
    // by id. The search finds the pages (by name and by what they say), not what is drawn on them.
    const home = await uploaded('Startseite.md', '# Meine Seite', {
      app: 'pages',
      path: 'Notizen',
      keepBoth: '1',
    });
    expect(home.node.app).toBe('pages');
    // A file never goes into „Seiten“'s folder, where nothing of the files would show it.
    expect((await upload('Rechnung.pdf', '%PDF', { path: 'Notizen' })).status).toBe(409);
    const sketch = (
      await uploaded('Skizze.diagram', '{}', { parentId: home.node.parentId!, app: 'pages' })
    ).node;
    const filesTop = await list();
    expect(names(filesTop)).not.toContain('Notizen');
    expect(names(await list({ app: 'pages' }))).toEqual(expect.arrayContaining(['Notizen']));
    const notes = home.node.parentId!;
    expect(names(await list({ folder: notes }))).toEqual([]);
    expect(names(await list({ folder: notes, app: 'pages' }))).toEqual([
      'Skizze.diagram',
      'Startseite.md',
    ]);
    const lately = (await list({ scope: 'recent' })).nodes.map((node) => node.id);
    expect(lately).not.toContain(home.node.id);
    expect(lately).not.toContain(sketch.id);
    const searched = await searchWith(`q=${encodeURIComponent('Startseite')}`);
    const hitIds = searched.nodes.map((n) => n.id);
    expect(hitIds).toContain(home.node.id);
    const saying = await searchWith(`in=all&q=${encodeURIComponent('meine seite')}`);
    expect(saying.nodes.map((n) => n.id)).toEqual([home.node.id]);
    expect(saying.snippets?.[home.node.id]).toContain('Meine Seite');
    const drawn = await searchWith('q=skizze');
    expect(drawn.nodes.map((n) => n.id)).not.toContain(sketch.id);
    const held = await changes();
    expect([...held.nodes.keys()]).not.toContain(home.node.id);
    expect([...held.nodes.keys()]).not.toContain(sketch.id);
    expect(await (await content(home.node.id)).text()).toBe('# Meine Seite');
    // A note is listed with the start of its words (below), the diagram beside it without.
    await uploaded('Einkauf.md', 'Milch und **Brot**', { parentId: notes, app: 'pages' });
    // In an area: at the area's top as its page, never in one's own „Notizen“.
    const lager = await area('Notizlager');
    const areaNote = (
      await uploaded('Inventur.md', 'Regale zählen', { areaId: lager.id, app: 'pages' })
    ).node;
    expect([areaNote.name, areaNote.app, areaNote.areaId, areaNote.parentId]).toEqual([
      'Inventur.md',
      'pages',
      lager.id,
      null,
    ]);
    // Moved or copied to one's own by no folder, a page goes into „Notizen“, where notes are listed –
    // and a note into an area's own „Notizen“, not among the area's pages.
    for (const [way, target] of [
      ['move', {}],
      ['copy', {}],
      ['move', { areaId: lager.id }],
    ] as const) {
      const went = await post(`/cloud/nodes/${way}`, { ids: [areaNote.id], ...target });
      const { nodes } = (await went.json()) as { nodes: CloudNode[] };
      expect(nodes[0]).toMatchObject(
        'areaId' in target
          ? { areaId: lager.id, parentId: expect.any(String) }
          : { areaId: null, parentId: notes },
      );
    }
    const notesOf = async (place: Record<string, string>) =>
      (await list({ scope: 'notes', ...place })).nodes.map((n) => n.name).sort();
    expect(await notesOf({ area: lager.id })).toEqual(['Inventur.md']);
    expect(await notesOf({ area: 'own' })).toEqual([
      'Einkauf.md',
      'Inventur 2.md',
      'Startseite.md',
    ]);
    expect((await list({ scope: 'notes' })).nodes.map((n) => n.id)).toContain(areaNote.id);
    expect(names(await list({ area: lager.id, app: 'pages' }))).toEqual(['Notizen']);
    // Called by its first line it follows it – until someone renames it, then it keeps that name.
    const { node: fresh } = await uploaded('Neue Notiz.md', 'Regale', {
      areaId: lager.id,
      app: 'pages',
    });
    const called = async (name: string, fromText?: boolean) => {
      const answer = await ctx.request(`/api/cloud/nodes/${fresh.id}`, {
        method: 'PATCH',
        json: { name, fromText },
      });
      const node = (await answer.json()) as CloudNode;
      return [answer.status, node.name, node.namedByHand];
    };
    expect(await called('Regale.md', true)).toEqual([200, 'Regale.md', false]);
    expect(await called('Inventur 2026.md')).toEqual([200, 'Inventur 2026.md', true]);
    expect(await called('Regale.md', true)).toEqual([200, 'Inventur 2026.md', true]);
    // From before that was kept: one called as its heading or first line reads, or nothing yet,
    // follows it; any other name is someone's.
    const older = await Promise.all(
      (
        [
          ['Neue Notiz 2.md', 'Milch', false],
          ['Plan Mai 2.md', 'Vorab\n\n# Plan: Mai', false],
          ['Liste.md', '- Liste\n- mehr', false],
          ['Einkaufen.md', 'Milch und Brot', true],
          ['Leer.md', '', true],
        ] as const
      ).map(async ([name, text, byHand]) => {
        const { node } = await uploaded(name, text, { areaId: lager.id, app: 'pages' });
        return { id: node.id, byHand };
      }),
    );
    const ids = older.map((each) => each.id);
    await ctx.deps.db
      .update(cloudNodes)
      .set({ namedByHand: null })
      .where(inArray(cloudNodes.id, ids));
    await backfillNoteNames({ db: ctx.deps.db, storage: ctx.deps.storage, log: ctx.deps.log });
    const settled = await ctx.deps.db.select().from(cloudNodes).where(inArray(cloudNodes.id, ids));
    expect(Object.fromEntries(settled.map((row) => [row.id, row.namedByHand]))).toEqual(
      Object.fromEntries(older.map((each) => [each.id, each.byHand])),
    );
    // From before an area's notes lay apart: what no page links is one, once; the Startseite and the
    // pages under it stay the area's – and all of them where its page lists them.
    const depot = await area('Depot');
    const listed = await area('Depotliste');
    const under = (await uploaded('Regal.md', '', { areaId: depot.id, app: 'pages' })).node;
    await uploaded('Startseite.md', `[[file:${under.id}|Regal.md]]`, {
      areaId: depot.id,
      app: 'pages',
    });
    await uploaded('Zettel.md', 'Schrauben', { areaId: depot.id, app: 'pages' });
    await uploaded('Startseite.md', '{{unterseiten}}', { areaId: listed.id, app: 'pages' });
    await uploaded('Kiste.md', '', { areaId: listed.id, app: 'pages' });
    // One's file is gone: what it linked is not known, its area keeps its pages.
    const torn = await area('Depotrest');
    const lost = (await uploaded('Verloren.md', 'x', { areaId: torn.id, app: 'pages' })).node;
    await uploaded('Rest.md', '', { areaId: torn.id, app: 'pages' });
    const [gone] = await ctx.deps.db
      .select()
      .from(cloudVersions)
      .where(eq(cloudVersions.nodeId, lost.id));
    await ctx.deps.storage.delete(gone!.storageKey);
    const apart = { db: ctx.deps.db, storage: ctx.deps.storage, log: ctx.deps.log };
    await backfillAreaNotes(apart);
    await uploaded('Später.md', '', { areaId: depot.id, app: 'pages' });
    await backfillAreaNotes(apart);
    expect(await notesOf({ area: depot.id })).toEqual(['Zettel.md']);
    expect(await notesOf({ area: listed.id })).toEqual([]);
    expect(await notesOf({ area: torn.id })).toEqual([]);
    const linkable = (await list({ scope: 'pages' })).nodes.map((n) => [
      n.name,
      n.location?.areaName,
      n.location?.folders.map((each) => each.name),
    ]);
    expect(linkable).toEqual(
      expect.arrayContaining([
        ['Regal.md', 'Depot', []],
        ['Später.md', 'Depot', []],
        ['Zettel.md', 'Depot', ['Notizen']],
      ]),
    );
    // Deleted, a note is in no list and nothing to link; the trash says it lay among the notes.
    const [slip] = (await list({ scope: 'notes', area: depot.id })).nodes;
    await post('/cloud/nodes/trash', { ids: [slip!.id] });
    expect(await notesOf({ area: depot.id })).toEqual([]);
    expect((await list({ scope: 'pages' })).nodes.map((n) => n.id)).not.toContain(slip!.id);
    const thrown = (await list({ scope: 'trash' })).nodes.find((n) => n.id === slip!.id);
    expect([thrown?.areaId, thrown?.location?.folders.map((each) => each.name)]).toEqual([
      depot.id,
      ['Notizen'],
    ]);
    await post('/cloud/nodes/restore', { ids: [slip!.id] });
    expect(await notesOf({ area: depot.id })).toEqual(['Zettel.md']);
    // A page's front matter (a `cover:` from its old „Hintergrundbild“ too) is no word of it.
    await uploaded('Baum.md', '---\ncover: {"fileId":"f1"}\n---\n\n# Baum\n\nAst', {
      parentId: notes,
      app: 'pages',
    });
    // Words in a colour read without their tags; a drawing by what its handwriting says.
    await uploaded(
      'Bunt.md',
      '<span style="color:red">Rot</span> und <u>wichtig</u>\n\n```ink 0\ndraw pen text 4 1 2 3 4\ntext abc Hallo / Welt\n```\n',
      { parentId: notes, app: 'pages' },
    );
    const excerpts = Object.fromEntries(
      (await list({ folder: notes, app: 'pages' })).nodes.map((n) => [n.name, n.excerpt]),
    );
    expect(excerpts).toMatchObject({
      'Einkauf.md': expect.stringContaining('Milch und Brot'),
      'Baum.md': 'Baum Ast',
      'Bunt.md': 'Rot und wichtig Hallo Welt',
    });
    expect(excerpts['Skizze.diagram']).toBeUndefined();

    // Put there without a connection, under an id of its own: the next version, sent twice one.
    const plan = await uploaded('Fahrplan.txt', 'alt');
    const waited = { id: crypto.randomUUID(), orVersion: '1' };
    for (let sent = 0; sent < 2; sent += 1) {
      const { created, node } = await uploaded('Fahrplan.txt', 'im Zug', waited);
      expect([created, node.id, node.versionCount]).toEqual([false, plan.node.id, 2]);
    }
  });

  it('opens an area to its people by their role, keeps one’s own files one’s own, and shares add to that', async () => {
    const anna = await member('Anna', 'member');
    const vera = await member('Vera', 'viewer');
    const sales = await area('Vertrieb', {
      description: 'Angebote und Verträge',
      color: '#AB12EF',
    });
    expect(sales).toMatchObject({ access: 'manage', visibility: 'workspace', fileCount: 0 });
    expect(sales.members.map((each) => each.name)).toEqual(['Robert Hofmann']);
    expect(
      (await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, { name: 'vertrieb', color: 'red' }))
        .status,
    ).toBe(409);
    expect(
      (
        await post(
          `/workspaces/${ctx.workspaceId}/cloud/areas`,
          { name: 'X', color: 'red' },
          vera.cookie,
        )
      ).status,
    ).toBe(403);
    // Made again under the app's id, the answer lost: there once – and nobody else's to ask for.
    const own = { id: crypto.randomUUID(), name: 'Einmal', color: 'red', visibility: 'members' };
    const askArea = (cookie?: string) =>
      post(`/workspaces/${ctx.workspaceId}/cloud/areas`, own, cookie);
    for (let time = 0; time < 2; time++)
      expect((await (await askArea()).json()) as CloudArea).toMatchObject({
        id: own.id,
        name: 'Einmal',
      });
    expect((await askArea(anna.cookie)).status).toBe(404);
    await ctx.deps.db.delete(cloudAreas).where(eq(cloudAreas.id, own.id));
    // A colour of one's own is a hex colour, kept in lower case; anything else is refused.
    expect(sales.color).toBe('#ab12ef');
    expect(
      (await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, { name: 'Y', color: 'pink' }))
        .status,
    ).toBe(400);

    // Members edit, viewers only read.
    const pitch = await uploaded('Pitch.odp', 'ODP', { areaId: sales.id }, anna.cookie);
    expect(pitch.node).toMatchObject({ areaId: sales.id, access: 'edit', owner: { name: 'Anna' } });
    // „Zuletzt“ of the area alone has it, that of one's own files does not.
    const lately = async (place: string) =>
      (await list({ scope: 'recent', area: place }, anna.cookie)).nodes.map((node) => node.id);
    expect(await lately(sales.id)).toEqual([pitch.node.id]);
    expect(await lately('own')).not.toContain(pitch.node.id);
    expect((await upload('Nein.txt', 'x', { areaId: sales.id }, vera.cookie)).status).toBe(403);
    expect((await list({ area: sales.id }, vera.cookie)).nodes[0]).toMatchObject({
      name: 'Pitch.odp',
      access: 'view',
    });

    // The files' tools of a connected app (`cloud-tools.ts`, MCP) work with the person's rights.
    const note = await uploaded('scan0001.txt', 'Rechnung Müller GmbH, März', {}, anna.cookie);
    const tool = (userId: string, name: string, input: unknown) =>
      runTool(ctx.deps, { userId, workspaceId: ctx.workspaceId }, name, input).then(
        (done) => done.content,
        (error: Error) => `ERROR ${error.message}`,
      );
    const annas = (name: string, input: unknown) => tool(anna.user.id, name, input);
    const veras = (name: string, input: unknown) => tool(vera.user.id, name, input);
    expect(await annas('list_folder', { area: sales.id })).toContain('Pitch.odp');
    expect(await annas('read_file', { file: note.node.id })).toContain('Rechnung Müller GmbH');
    const made =
      /id (\S+)\.$/.exec(await annas('create_folder', { name: 'Angebote', area: sales.id }))?.[1] ??
      '';
    expect(await annas('move', { items: [pitch.node.id], folder: made })).toBe('Moved: 1.');
    // The extension left out is kept: the file still opens as what it is.
    await annas('rename', { item: note.node.id, name: '2026-03 Rechnung Müller' });
    expect(names(await list({ folder: made }, anna.cookie))).toEqual(['Pitch.odp']);
    expect(names(await list({}, anna.cookie))).toEqual(['2026-03 Rechnung Müller.txt']);
    // A viewer sees the area and changes nothing; someone's own files stay out of reach.
    expect(await veras('rename', { item: pitch.node.id, name: 'Meins.odp' })).toMatch(/^ERROR /);
    expect(await veras('delete', { items: [pitch.node.id] })).toContain('looks (and may comment)');
    expect(await veras('read_file', { file: note.node.id })).toMatch(/^ERROR /);
    expect(await veras('list_folder', { folder: made })).toContain('Pitch.odp');
    // A whole plan is a change like each of its steps; the tree she sees, at any depth.
    expect(
      await veras('apply_plan', { renames: [{ item: pitch.node.id, name: 'Meins.odp' }] }),
    ).toContain('looks (and may comment)');
    expect(await veras('list_tree', { area: sales.id })).toMatch(
      /^Area „Vertrieb“, everything below \(2 folders and files\):\nfolder \S+ „Angebote“\n {2}file \S+ „Pitch\.odp“$/,
    );
    expect(names(await list({ folder: made }, anna.cookie))).toEqual(['Pitch.odp']);
    // Tidied back, so the rest goes on as before – a move that does not say where to moves nothing
    // (not into her own files).
    expect(await annas('move', { items: [pitch.node.id] })).toMatch(/^ERROR Say where to/);
    expect(await annas('move', { items: [pitch.node.id], area: sales.id })).toBe('Moved: 1.');
    await annas('delete', { items: [made, note.node.id] });
    expect(names(await list({ area: sales.id }, anna.cookie))).toEqual(['Pitch.odp']);
    expect((await content(pitch.node.id, { cookie: vera.cookie })).status).toBe(200);
    expect(
      (
        await ctx.request(`/api/cloud/nodes/${pitch.node.id}`, {
          method: 'PATCH',
          json: { name: 'x.odp' },
          cookie: vera.cookie,
        })
      ).status,
    ).toBe(403);
    // The workspace itself is an area too: called as it is, everyone in it its people; not
    // deleted, not renamed, nobody named for it – and an area under it lies under it, as under any.
    const rootArea = (await homeOf()).areas.find((area) => area.root);
    const [workspaceRow] = await ctx.deps.db
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, ctx.workspaceId));
    expect([rootArea?.name, rootArea?.visibility, (await homeOf()).areas[0]?.id]).toEqual([
      workspaceRow?.name,
      'workspace',
      rootArea?.id,
    ]);
    expect(rootArea?.members.map((each) => each.name)).toEqual(
      expect.arrayContaining(['Anna', 'Vera']),
    );
    const patchRoot = (json: object) =>
      ctx.request(`/api/cloud/areas/${rootArea?.id}`, { method: 'PATCH', json });
    expect([
      (await ctx.request(`/api/cloud/areas/${rootArea?.id}`, { method: 'DELETE' })).status,
      (await patchRoot({ name: 'Anders' })).status,
      (await patchRoot({ visibility: 'members' })).status,
      (await patchRoot({ name: rootArea?.name, color: 'green', description: 'Für alle' })).status,
      (
        await ctx.request(`/api/cloud/areas/${rootArea?.id}/members`, {
          method: 'PUT',
          json: { members: [] },
        })
      ).status,
    ]).toEqual([400, 400, 400, 200, 400]);
    const underRoot = (await (
      await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, {
        name: 'Unter dem Workspace',
        color: 'cyan',
        parentId: rootArea?.id,
      })
    ).json()) as CloudArea;
    expect(underRoot.parentId).toBe(rootArea?.id);
    // One thing changed, the rest stays: a new name opens an area for its people to nobody else.
    const patched = async (json: object) =>
      (await (
        await ctx.request(`/api/cloud/areas/${underRoot.id}`, { method: 'PATCH', json })
      ).json()) as CloudArea;
    await patched({ visibility: 'members', description: 'Nur wir' });
    expect(await patched({ name: 'Umbenannt' })).toMatchObject({
      name: 'Umbenannt',
      visibility: 'members',
      description: 'Nur wir',
    });
    // „Archiv“: for who manages it; the areas under it go along and come back with it, nothing in
    // it closes. The workspace's own stays, and one there gets none under it.
    const shelved = await area('Alt', { visibility: 'workspace' });
    const below = await area('Alt darunter', { parentId: shelved.id });
    const putAway = async (id: string | undefined, archived: boolean, cookie?: string) =>
      (
        await ctx.request(`/api/cloud/areas/${id}`, {
          method: 'PATCH',
          json: { archived },
          ...(cookie && { cookie }),
        })
      ).status;
    const archivedNow = async () =>
      (await homeOf()).areas
        .filter((each) => each.archived)
        .map((each) => [each.name, each.archivedItself]);
    expect([
      await putAway(shelved.id, true, anna.cookie),
      await putAway(rootArea?.id, true),
      await putAway(shelved.id, true),
    ]).toEqual([403, 400, 200]);
    expect(await archivedNow()).toEqual([
      ['Alt', true],
      ['Alt darunter', false],
    ]);
    await uploaded('Trotzdem.txt', 'x', { areaId: below.id }, anna.cookie);
    expect(
      (
        await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, {
          name: 'Noch darunter',
          color: 'cyan',
          parentId: shelved.id,
        })
      ).status,
    ).toBe(400);
    expect([await putAway(shelved.id, false), await archivedNow()]).toEqual([200, []]);
    for (const each of [below, shelved])
      await ctx.request(`/api/cloud/areas/${each.id}`, { method: 'DELETE' });
    await ctx.request(`/api/cloud/areas/${underRoot.id}`, { method: 'DELETE' });
    // Files in no area: a place of the workspace's for them alone, seen by all, no area anywhere –
    // nothing under it, no to-dos, not renamed, coloured or deleted.
    const topHome = await homeOf();
    const top = topHome.top!;
    expect([top.top, top.root, topHome.areas.some((each) => each.id === top.id)]).toEqual([
      true,
      false,
      false,
    ]);
    const loose = await uploaded('Lose.txt', 'l', { areaId: top.id }, anna.cookie);
    const looseSeen = (await (
      await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/nodes?area=${top.id}`, {
        cookie: vera.cookie,
      })
    ).json()) as CloudListing;
    expect(looseSeen.nodes.map((each) => [each.name, each.access])).toEqual([['Lose.txt', 'view']]);
    expect([
      (
        await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, {
          name: 'Darunter',
          color: 'cyan',
          parentId: top.id,
        })
      ).status,
      (await post(`/workspaces/${ctx.workspaceId}/todos`, { title: 'x', areaId: top.id })).status,
      (
        await ctx.request(`/api/cloud/areas/${top.id}`, {
          method: 'PATCH',
          json: { color: 'green' },
        })
      ).status,
      (await ctx.request(`/api/cloud/areas/${top.id}`, { method: 'DELETE' })).status,
    ]).toEqual([404, 404, 404, 404]);
    await post('/cloud/nodes/trash', { ids: [loose.node.id] }, anna.cookie);
    // Renamed, the workspace's area is called as the workspace is now.
    await ctx.deps.db
      .update(workspaces)
      .set({ name: 'Umbenannt' })
      .where(eq(workspaces.id, ctx.workspaceId));
    expect((await homeOf()).areas.find((area) => area.root)?.name).toBe('Umbenannt');
    await ctx.deps.db
      .update(workspaces)
      .set({ name: workspaceRow?.name ?? '' })
      .where(eq(workspaces.id, ctx.workspaceId));

    // An area only for its people: the others don't even learn it exists.
    const board = await area('Geschäftsführung', { visibility: 'members', color: 'yellow' });
    const secret = await uploaded('Gehälter.ods', 'PK', { areaId: board.id });
    const todo = (await (
      await post(`/workspaces/${ctx.workspaceId}/todos`, { title: 'Prämien', areaId: board.id })
    ).json()) as { id: string };
    const chatOf = async (cookie?: string) => {
      const res = await ctx.request(`/api/workspaces/${ctx.workspaceId}/chat`, {
        ...(cookie && { cookie }),
      });
      const chat = (await res.json()) as {
        areas: { id: string; channels: { id: string }[] }[];
      };
      return chat.areas.find((each) => each.id === board.id)?.channels[0]?.id;
    };
    const channel = await chatOf();
    expect([typeof todo.id, typeof channel]).toEqual(['string', 'string']);
    const home = await homeOf(anna.cookie);
    expect(home.areas.map((each) => each.name).slice(1)).toEqual(['Vertrieb']);
    expect((await content(secret.node.id, { cookie: anna.cookie })).status).toBe(404);
    expect(
      (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/nodes?area=${board.id}`, {
          cookie: anna.cookie,
        })
      ).status,
    ).toBe(404);
    const put = await ctx.request(`/api/cloud/areas/${board.id}/members`, {
      method: 'PUT',
      json: { members: [{ userId: anna.user.id, title: 'Assistenz' }] },
    });
    expect(((await put.json()) as CloudArea).members).toMatchObject([
      { name: 'Anna', title: 'Assistenz' },
    ]);
    expect((await content(secret.node.id, { cookie: anna.cookie })).status).toBe(200);
    // Out of it, the admin knows it is there and who is in it – nothing in it is theirs, nor may
    // they open it to all. They may put it away, and say who is in it.
    const known = await homeOf();
    expect(known.areas.map((each) => each.id)).not.toContain(board.id);
    expect(known.closedAreas).toMatchObject([
      { id: board.id, closed: true, members: [{ name: 'Anna' }], activeAt: null, peek: [] },
    ]);
    expect((await homeOf(anna.cookie)).closedAreas).toEqual([]);
    const asAdmin = async (path: string, init: { method?: string; json?: unknown } = {}) =>
      (await ctx.request(`/api${path}`, init)).status;
    expect([
      (await content(secret.node.id)).status,
      await asAdmin(`/cloud/nodes/${secret.node.id}`),
      await asAdmin(`/workspaces/${ctx.workspaceId}/cloud/nodes?area=${board.id}`),
      await asAdmin(`/todos/${todo.id}`),
      await asAdmin(`/chat/channels/${channel}/messages`),
      await chatOf(),
      await asAdmin(`/cloud/areas/${board.id}`, { method: 'PATCH', json: { name: 'Offen' } }),
      await asAdmin(`/cloud/areas/${board.id}`, {
        method: 'PATCH',
        json: { visibility: 'workspace' },
      }),
      await putAway(board.id, true),
      await putAway(board.id, false),
    ]).toEqual([404, 404, 404, 404, 404, undefined, 403, 403, 200, 200]);
    expect((await searchWith('q=Gehälter')).nodes).toEqual([]);
    // Themself only while nobody is in it – nor in one under it that opens with it –, and never
    // all others out: the way round that.
    const annaIn = { userId: anna.user.id, title: 'Assistenz' };
    const named = (members: object[]) =>
      asAdmin(`/cloud/areas/${board.id}/members`, { method: 'PUT', json: { members } });
    const both = [{ userId: ctx.ownerId, title: null }, annaIn];
    expect([
      await named(both),
      await named([both[0]!]),
      await named([]),
      // Another in her place, to be taken out of the workspace next.
      await named([{ userId: vera.user.id, title: null }]),
      await named([annaIn, { userId: vera.user.id, title: null }]),
      await named([annaIn]),
    ]).toEqual([403, 403, 400, 400, 200, 200]);
    const [within] = await ctx.deps.db
      .insert(cloudAreas)
      .values({
        id: 'board-inside',
        workspaceId: ctx.workspaceId,
        name: 'Darin',
        color: 'cyan',
        visibility: 'parent',
        parentId: board.id,
      })
      .returning();
    await ctx.deps.db
      .update(cloudAreaMembers)
      .set({ areaId: within!.id })
      .where(eq(cloudAreaMembers.areaId, board.id));
    expect(await named(both)).toBe(403);
    await ctx.deps.db.delete(cloudAreas).where(eq(cloudAreas.id, within!.id));
    expect(await named(both)).toBe(200);
    expect((await content(secret.node.id)).status).toBe(200);
    expect((await homeOf()).closedAreas).toEqual([]);
    // An area under it is seen by who sees it („wie darüber“), its own people besides – more
    // than above may: Vera sees the one she is named for, at the top, not the area above.
    const minutes = await area('Protokolle', { parentId: board.id });
    const visit = await area('Besuch', { parentId: board.id });
    await ctx.request(`/api/cloud/areas/${visit.id}/members`, {
      method: 'PUT',
      json: { members: [{ userId: vera.user.id, title: null }] },
    });
    const seenAreas = async (cookie: string) =>
      (await homeOf(cookie)).areas
        .filter((each) => [board.id, minutes.id, visit.id].includes(each.id))
        .map((each) => `${each.name}:${each.parentId === board.id ? 'unter' : 'oben'}`);
    expect([
      minutes.visibility,
      (
        await post(`/workspaces/${ctx.workspaceId}/cloud/areas`, {
          name: 'Ganz oben',
          color: 'cyan',
          visibility: 'parent',
        })
      ).status,
      await seenAreas(anna.cookie),
      await seenAreas(vera.cookie),
    ]).toEqual([
      'parent',
      400,
      ['Geschäftsführung:oben', 'Protokolle:unter', 'Besuch:unter'],
      ['Besuch:oben'],
    ]);
    await ctx.request(`/api/cloud/areas/${visit.id}`, { method: 'DELETE' });
    await ctx.request(`/api/cloud/areas/${minutes.id}`, { method: 'DELETE' });

    // One's own files: not even the workspace's admin sees them.
    const diary = await uploaded('Notizen.md', '# privat', {}, anna.cookie);
    const drafts = await folder('Entwürfe', {}, anna.cookie);
    const draft = await uploaded('Entwurf.txt', 'v1', { parentId: drafts.id }, anna.cookie);
    expect(names(await list())).toEqual([]);
    expect((await content(diary.node.id)).status).toBe(404);
    expect((await ctx.request(`/api/cloud/nodes/${diary.node.id}`)).status).toBe(404);
    expect((await searchWith('q=Notizen')).nodes).toEqual([]);
    // One's own area („Mein Bereich“): there from the start, hers alone – not the admin's; she
    // may rename it (then her files are called so), never open or delete it; its files are her own files. An area under it is seen
    // as it („wie darüber“) and by whom she names – the admin only once named.
    const annaOwn = (await homeOf(anna.cookie)).ownArea;
    const plans = await area('Pläne', { parentId: annaOwn?.id }, anna.cookie);
    const inOwnArea = await uploaded('Liste.txt', 'x', { areaId: annaOwn?.id ?? '' }, anna.cookie);
    // Counted as its folder in „Dateien“ says it.
    const annaNow = (await homeOf(anna.cookie)).ownArea;
    expect(annaNow?.fileCount).toBe((annaOwn?.fileCount ?? 0) + 1);
    // Its tile peeks at the newest files directly in it – not at one in a folder.
    expect(annaNow?.peek?.[0]).toMatchObject({ id: inOwnArea.node.id, fileType: 'text' });
    expect(annaNow?.peek).toHaveLength(2);
    expect(annaNow?.peek?.map((file) => file.id)).not.toContain(draft.node.id);
    expect(JSON.stringify(await homeOf())).not.toContain(inOwnArea.node.id);
    const ids = async (cookie?: string) => {
      const home = await homeOf(cookie);
      return [home.ownArea?.id, ...home.areas.map((each) => each.id)].filter(
        (id) => id === annaOwn?.id || id === plans.id,
      );
    };
    expect([
      annaOwn && [annaOwn.name, annaOwn.personal, annaOwn.access],
      [plans.visibility, plans.inOwn, plans.parentId === annaOwn?.id],
      inOwnArea.node.areaId,
      await ids(anna.cookie),
      await ids(),
      (await homeOf(vera.cookie)).ownArea,
      (
        await ctx.request(`/api/cloud/areas/${annaOwn?.id}`, {
          method: 'PATCH',
          json: { name: 'Annas Ablage' },
          cookie: anna.cookie,
        })
      ).status,
      (await homeOf(anna.cookie)).ownArea?.name,
      (
        await ctx.request(`/api/cloud/areas/${annaOwn?.id}`, {
          method: 'PATCH',
          json: { visibility: 'workspace' },
          cookie: anna.cookie,
        })
      ).status,
      (await homeOf(anna.cookie)).ownArea?.visibility,
      (
        await ctx.request(`/api/cloud/areas/${annaOwn?.id}`, {
          method: 'PATCH',
          json: { name: 'Mein Bereich' },
          cookie: anna.cookie,
        })
      ).status,
      (
        await ctx.request(`/api/cloud/areas/${annaOwn?.id}`, {
          method: 'DELETE',
          cookie: anna.cookie,
        })
      ).status,
      (await ctx.request(`/api/cloud/areas/${annaOwn?.id}`, { method: 'DELETE' })).status,
    ]).toEqual([
      ['Mein Bereich', true, 'manage'],
      ['parent', true, true],
      null,
      [annaOwn?.id, plans.id],
      [],
      null,
      200,
      'Annas Ablage',
      200,
      'members',
      200,
      400,
      404,
    ]);
    // Made with a picture: a random banner or the one said – an Unterbereich follows its area's.
    const banners: readonly string[] = COVER_BANNER_PRESETS;
    const poster = await area('Plakat', { cover: 'stift-tag' });
    expect([
      banners.includes(board.cover?.preset ?? ''),
      banners.includes(annaOwn?.cover?.preset ?? ''),
      banners.includes(rootArea?.cover?.preset ?? ''),
      poster.cover?.preset,
      plans.cover,
    ]).toEqual([true, true, true, 'stift-tag', null]);
    await ctx.request(`/api/cloud/areas/${poster.id}`, { method: 'DELETE' });
    // An area's picture: one for all who see it, picked by who manages it – one's own area
    // too; an admin does not even find someone's own.
    const putCover = (of: string, cookie?: string, preset = 'wal-tag') => {
      const form = new FormData();
      form.append('preset', preset);
      return ctx.request(`/api/cloud/${of}/cover`, {
        method: 'PUT',
        body: form,
        cookie,
      });
    };
    const coverOf = (areaId: string | undefined, cookie?: string, preset?: string) =>
      putCover(`areas/${areaId}`, cookie, preset);
    expect([
      (await coverOf(annaOwn?.id, anna.cookie)).status,
      (await homeOf(anna.cookie)).ownArea?.cover?.preset,
      // A banner we no longer have.
      (await coverOf(annaOwn?.id, anna.cookie, 'berge-tag')).status,
      (await coverOf(annaOwn?.id)).status,
      (await coverOf(rootArea?.id, vera.cookie)).status,
      (await coverOf(rootArea?.id)).status,
      (await homeOf(vera.cookie)).areas.find((each) => each.root)?.cover?.preset,
    ]).toEqual([200, 'wal-tag', 400, 404, 403, 200, 'wal-tag']);
    // Kept from before: a banner we no longer have shows none.
    const rootCover = async (preset: string) => {
      await ctx.deps.db.execute(
        sql`update head_covers set cover = ${JSON.stringify({ preset })}::jsonb where head = ${`area:${rootArea?.id}`}`,
      );
      return (await homeOf(vera.cookie)).areas.find((each) => each.root)?.cover ?? null;
    };
    expect([(await rootCover('strom-tag'))?.preset, await rootCover('berge-tag')]).toEqual([
      'strom-tag',
      null,
    ]);
    await ctx.request(`/api/cloud/areas/${plans.id}/members`, {
      method: 'PUT',
      cookie: anna.cookie,
      json: {
        members: [
          { userId: anna.user.id, title: null },
          { userId: ctx.ownerId, title: null },
        ],
      },
    });
    expect(await ids()).toEqual([plans.id]);
    await ctx.request(`/api/cloud/areas/${plans.id}`, { method: 'DELETE', cookie: anna.cookie });

    // Shared: the folder and what is in it, nothing above or beside it.
    const share = await post(
      `/cloud/nodes/${drafts.id}/shares`,
      { userId: vera.user.id },
      anna.cookie,
    );
    expect(share.status).toBe(201);
    expect(((await share.json()) as CloudShare).user?.name).toBe('Vera');
    expect(
      (await post(`/cloud/nodes/${drafts.id}/shares`, { userId: 'nobody' }, anna.cookie)).status,
    ).toBe(400);
    // A page's own picture: set by who may write it, only on a page, not found by who may not see it.
    const cardOf = (id: string, cookie?: string) =>
      ctx.request(`/api/cloud/nodes/${id}/card`, { cookie });
    expect([
      (await putCover(`nodes/${diary.node.id}`, anna.cookie)).status,
      await (await cardOf(diary.node.id, anna.cookie)).json(),
      (await putCover(`nodes/${diary.node.id}`)).status,
      (await cardOf(diary.node.id)).status,
      (await putCover(`nodes/${draft.node.id}`, anna.cookie)).status,
      (await putCover(`nodes/${draft.node.id}`, vera.cookie)).status,
      await (await cardOf(draft.node.id, vera.cookie)).json(),
      (
        await ctx.request(`/api/cloud/nodes/${diary.node.id}/cover`, {
          method: 'DELETE',
          cookie: anna.cookie,
        })
      ).status,
      ((await (await cardOf(diary.node.id, anna.cookie)).json()) as { cover: unknown }).cover,
    ]).toMatchObject([
      200,
      { name: 'Notizen.md', areaId: null, cover: { preset: 'wal-tag' }, canEdit: true },
      404,
      404,
      400,
      403,
      { name: 'Entwurf.txt', cover: null, canEdit: false },
      204,
      null,
    ]);
    const verasHome = await homeOf(vera.cookie);
    const reached = await list({ folder: drafts.id }, vera.cookie);
    expect(reached).toMatchObject({ access: 'view', sharedBy: { name: 'Anna' }, area: null });
    const shared = await list({ scope: 'shared' }, vera.cookie);
    expect(shared.nodes).toMatchObject([
      { name: 'Entwürfe', access: 'view', owner: { name: 'Anna' } },
    ]);
    expect(reached.path.map((each) => each.name)).toEqual(['Entwürfe']);
    expect((await content(draft.node.id, { cookie: vera.cookie })).status).toBe(200);
    expect((await content(diary.node.id, { cookie: vera.cookie })).status).toBe(404);
    expect((await upload('Dazu.txt', 'x', { parentId: drafts.id }, vera.cookie)).status).toBe(403);
    // On her computer it lies under „Geteilt“, the shared folder at its top …
    const drive = await changes(undefined, vera.cookie);
    // Who only looks has no files of their own, here as in the browser.
    expect(drive.roots).toEqual(['Ohne Bereich', 'Mein Workspace', 'Vertrieb', 'Geteilt']);
    expect([
      (await upload('Eigenes.txt', 'x', {}, vera.cookie)).status,
      verasHome.ownFiles,
      verasHome.shared,
    ]).toEqual([403, false, true]);
    expect([drive.nodes.get(drafts.id), drive.nodes.get(draft.node.id)]).toMatchObject([
      { rootId: 'shared', parentId: null, canEdit: false },
      { rootId: 'shared', parentId: drafts.id, canEdit: false },
    ]);
    expect(drive.nodes.has(diary.node.id)).toBe(false);
    // … and a folder Anna moves into it or out again comes and goes with what is in it.
    const binder = await folder('Mappe', {}, anna.cookie);
    const sheet = await uploaded('Blatt.txt', 'x', { parentId: binder.id }, anna.cookie);
    await post('/cloud/nodes/move', { ids: [binder.id], parentId: drafts.id }, anna.cookie);
    const movedIn = await changes(drive.cursor, vera.cookie);
    expect([movedIn.reset, movedIn.nodes.get(sheet.node.id)]).toMatchObject([
      false,
      { rootId: 'shared', parentId: binder.id },
    ]);
    await post('/cloud/nodes/move', { ids: [binder.id] }, anna.cookie);
    // What changed where she never saw it is not told to her, not even as gone.
    const hidden = await folder('Ablage', {}, anna.cookie);
    const kept = await uploaded('Brief.txt', 'x', { parentId: hidden.id }, anna.cookie);
    const archive = await folder('Archiv', {}, anna.cookie);
    await post('/cloud/nodes/move', { ids: [hidden.id], parentId: archive.id }, anna.cookie);
    const movedOut = await changes(movedIn.cursor, vera.cookie);
    expect([binder.id, sheet.node.id].every((id) => movedOut.removed.has(id))).toBe(true);
    expect([hidden.id, kept.node.id, archive.id].some((id) => movedOut.removed.has(id))).toBe(
      false,
    );
    // „Kann bearbeiten“: what Vera puts there is Anna's.
    const dto = (await (
      await ctx.request(`/api/cloud/nodes/${drafts.id}`, { cookie: anna.cookie })
    ).json()) as CloudNodeDetail;
    const shareId = dto.shares[0]?.id;
    await ctx.request(`/api/cloud/shares/${shareId}`, {
      method: 'PATCH',
      json: { role: 'edit' },
      cookie: anna.cookie,
    });
    // Not for who only looks, whatever the share says – as a member she may.
    const veraIs = (role: WorkspaceRole) =>
      ctx.deps.db
        .update(workspaceMembers)
        .set({ role })
        .where(eq(workspaceMembers.userId, vera.user.id));
    expect((await upload('Dazu.txt', 'x', { parentId: drafts.id }, vera.cookie)).status).toBe(403);
    await veraIs('member');
    const added = await uploaded('Dazu.txt', 'von Vera', { parentId: drafts.id }, vera.cookie);
    expect(added.node).toMatchObject({ owner: { name: 'Anna' }, updatedBy: { name: 'Vera' } });
    expect(names(await list({ scope: 'sharedByMe' }, anna.cookie))).toEqual(['Entwürfe']);
    // Deleted by her through the share, it is hers to bring back – while the share lasts.
    // Her own share she can't change: not make it run longer, not give herself more.
    const selfExtended = await ctx.request(`/api/cloud/shares/${shareId}`, {
      method: 'PATCH',
      json: { expiresAt: null },
      cookie: vera.cookie,
    });
    expect(selfExtended.status).toBe(403);
    await post('/cloud/nodes/trash', { ids: [added.node.id] }, vera.cookie);
    const veraTrash = async () =>
      names(await list({ scope: 'trash' }, vera.cookie)).includes('Dazu.txt');
    expect(await veraTrash()).toBe(true);
    // Taken back: gone at once.
    await ctx.request(`/api/cloud/shares/${shareId}`, { method: 'DELETE', cookie: anna.cookie });
    const veraRestores = await post('/cloud/nodes/restore', { ids: [added.node.id] }, vera.cookie);
    expect([
      await veraTrash(),
      ((await veraRestores.json()) as CloudBatchResult).skipped.length,
    ]).toEqual([false, 1]);
    await veraIs('viewer');
    await post('/cloud/nodes/restore', { ids: [added.node.id] }, anna.cookie);
    expect((await content(draft.node.id, { cookie: vera.cookie })).status).toBe(404);
    expect((await list({ scope: 'shared' }, vera.cookie)).nodes).toEqual([]);
    const unshared = await changes(movedOut.cursor, vera.cookie);
    expect([unshared.reset, unshared.roots, unshared.nodes.size]).toEqual([
      true,
      ['Ohne Bereich', 'Mein Workspace', 'Vertrieb'],
      drive.nodes.size - 2,
    ]);
    // Who something in an area was shared with is not for who only looks there.
    const memo = await uploaded('Notiz.txt', 'x', { areaId: sales.id });
    await post(`/cloud/nodes/${memo.node.id}/shares`, { userId: anna.user.id });
    const eventsOf = async (cookie?: string) =>
      (await detail(memo.node.id, cookie)).events.map((event) => event.kind);
    expect(await eventsOf()).toEqual(expect.arrayContaining(['uploaded', 'shared']));
    expect(await eventsOf(vera.cookie)).toEqual(['uploaded']);
    // Moved where she does not look, its history goes along.
    const beforeMove = await changes(undefined, vera.cookie);
    await post('/cloud/nodes/move', { ids: [memo.node.id], areaId: board.id });
    expect(
      (await ctx.request(`/api/cloud/nodes/${memo.node.id}`, { cookie: vera.cookie })).status,
    ).toBe(404);
    // Her computer is told to drop it: she saw it where it left.
    expect((await changes(beforeMove.cursor, vera.cookie)).removed.has(memo.node.id)).toBe(true);
    await post('/cloud/nodes/trash', { ids: [memo.node.id] });
    await post('/cloud/nodes/purge', { ids: [memo.node.id] });
    // „Bibliothek“: fonts from any folder, by kind – never someone's own or a closed area's.
    const annasFont = await uploaded('Haus.ttf', 'x', { parentId: drafts.id }, anna.cookie);
    const salesFont = await uploaded('Firma.otf', 'x', { areaId: sales.id });
    const boardFont = await uploaded('Vorstand.woff2', 'x', { areaId: board.id });
    const deck = await uploaded('Pitch neu.odp', 'x', { areaId: sales.id });
    expect(names(await list({ scope: 'fonts' }, vera.cookie))).toEqual(['Firma.otf']);
    expect(names(await list({ scope: 'fonts' }, anna.cookie))).toContain('Haus.ttf');
    expect(names(await list({ scope: 'fonts' }))).toEqual(['Firma.otf', 'Vorstand.woff2']);
    // „Folien“: templates alone, no presentation.
    const master = await uploaded('Firma.potx', 'x', { areaId: sales.id });
    expect(names(await list({ scope: 'slideTemplates' }, vera.cookie))).toEqual(['Firma.potx']);
    // … or marked as one, by who may change it: for everyone who sees it, until taken out.
    const asTemplate = async (id: string, template: boolean, cookie?: string) =>
      (
        await ctx.request(`/api/cloud/nodes/${id}/template`, {
          method: 'PUT',
          json: { template },
          cookie,
        })
      ).status;
    expect([
      await asTemplate(deck.node.id, true, vera.cookie),
      await asTemplate(salesFont.node.id, true),
      await asTemplate(deck.node.id, true),
    ]).toEqual([403, 400, 200]);
    const marked = await list({ scope: 'slideTemplates' }, vera.cookie);
    expect(names(marked)).toEqual(['Firma.potx', 'Pitch neu.odp']);
    expect(await asTemplate(deck.node.id, false)).toBe(200);
    expect(names(await list({ scope: 'slideTemplates' }, vera.cookie))).toEqual(['Firma.potx']);
    await post('/cloud/nodes/trash', { ids: [annasFont.node.id] }, anna.cookie);
    await post('/cloud/nodes/purge', { ids: [annasFont.node.id] }, anna.cookie);
    const mine = [salesFont.node.id, boardFont.node.id, deck.node.id, master.node.id];
    await post('/cloud/nodes/trash', { ids: mine });
    await post('/cloud/nodes/purge', { ids: mine });

    // Deleting an area takes its files along, bytes included.
    const stored = await ctx.deps.db
      .select()
      .from(cloudVersions)
      .where(eq(cloudVersions.nodeId, secret.node.id));
    expect(await ctx.deps.storage.size(stored[0]?.storageKey ?? '')).toBe(2);
    // An area under an area: its manager's to make, an area of its own, and in the way of
    // deleting the one above.
    const areasUrl = `/workspaces/${ctx.workspaceId}/cloud/areas`;
    const under = await area('Ausschuss', { parentId: board.id });
    expect([board.parentId, under.parentId]).toEqual([null, board.id]);
    // On a computer the one under stands in the other's folder, the workspace's own area is one as
    // any, and the files in no area lie right in the workspace's.
    expect(
      (await changes()).places
        .filter(
          (place) =>
            [under.id, board.id].includes(place.id) ||
            place.kind === 'workspace' ||
            place.name === 'Mein Workspace',
        )
        .map((place) => [place.name, place.kind, place.parentId]),
    ).toEqual([
      ['Ohne Bereich', 'workspace', null],
      ['Mein Workspace', 'area', null],
      [board.name, 'area', null],
      ['Ausschuss', 'area', board.id],
    ]);
    const statuses: number[] = [];
    for (const ask of [
      () => post(areasUrl, { name: 'Fremd', color: 'red', parentId: board.id }, anna.cookie),
      () => post(areasUrl, { name: 'Nirgends', color: 'red', parentId: 'nope' }),
      () => ctx.request(`/api/cloud/areas/${board.id}`, { method: 'DELETE' }),
      () => ctx.request(`/api/cloud/areas/${under.id}`, { method: 'DELETE' }),
    ]) {
      statuses.push((await ask()).status);
    }
    expect(statuses).toEqual([403, 404, 400, 204]);
    expect(
      (await ctx.request(`/api/cloud/areas/${board.id}`, { method: 'DELETE', cookie: anna.cookie }))
        .status,
    ).toBe(403);
    expect((await ctx.request(`/api/cloud/areas/${board.id}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    expect(await ctx.deps.storage.size(stored[0]?.storageKey ?? '')).toBeNull();

    // „Verbindungen“: a service outside, connected by its person so that their agents work
    // there – signed in to by them, reached over public https only, read freely and changed
    // only once they said so. It is theirs: nobody else lists it, signs in to it or uses it.
    const kim = await member('Kim', 'member');
    const lou = await member('Lou', 'member');
    const revoked: Record<string, string>[] = [];
    const registered: string[][] = [];
    const answer = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', 'mcp-session-id': 's1' },
      });
    outside = async (input, init) => {
      const url = new URL(input);
      if (url.host === 'auth.figma.test') {
        if (url.pathname === '/.well-known/oauth-authorization-server')
          return answer({
            issuer: 'https://auth.figma.test',
            authorization_endpoint: 'https://auth.figma.test/authorize',
            token_endpoint: 'https://auth.figma.test/token',
            registration_endpoint: 'https://auth.figma.test/register',
            revocation_endpoint: 'https://auth.figma.test/revoke',
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            code_challenge_methods_supported: ['S256'],
            token_endpoint_auth_methods_supported: ['none'],
          });
        if (url.pathname === '/register') {
          const client = JSON.parse(String(init?.body)) as { redirect_uris: string[] };
          registered.push(client.redirect_uris);
          return answer({ ...client, client_id: 'slider-1' }, 201);
        }
        if (url.pathname === '/revoke') {
          revoked.push(Object.fromEntries(new URLSearchParams(String(init?.body))));
          return answer({});
        }
        if (url.pathname === '/token')
          return answer({
            access_token: 'good',
            token_type: 'Bearer',
            refresh_token: 'again',
            expires_in: 3600,
          });
        return answer({}, 404);
      }
      if (url.host !== 'mcp.figma.test') throw new Error(`unexpected ${url.href}`);
      if (url.pathname === '/.well-known/oauth-protected-resource')
        return answer({
          resource: 'https://mcp.figma.test/mcp',
          authorization_servers: ['https://auth.figma.test'],
        });
      if (url.pathname !== '/mcp') return answer({}, 404);
      if (new Headers(init?.headers).get('authorization') !== 'Bearer good')
        return new Response('Unauthorized', {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer resource_metadata="https://mcp.figma.test/.well-known/oauth-protected-resource", scope="files:read"',
          },
        });
      const said = JSON.parse(String(init?.body)) as {
        id?: number;
        method: string;
      };
      const result = (value: unknown) => answer({ jsonrpc: '2.0', id: said.id, result: value });
      if (said.method === 'initialize')
        return result({ protocolVersion: '2025-06-18', capabilities: { tools: {} } });
      if (said.method === 'notifications/initialized') return new Response(null, { status: 202 });
      if (said.method === 'tools/list')
        return result({
          tools: [
            {
              name: 'get_file',
              description: 'Reads a file.',
              inputSchema: { type: 'object', properties: { key: { type: 'string' } } },
              annotations: { readOnlyHint: true },
            },
            { name: 'post_comment', description: 'Comments.', inputSchema: { type: 'object' } },
          ],
        });
      throw new Error(`unexpected ${said.method}`);
    };
    const connectionsUrl = `/workspaces/${ctx.workspaceId}/cloud/connections`;
    const connections = async (cookie: string) =>
      (await (await ctx.request(`/api${connectionsUrl}`, { cookie })).json()) as CloudConnection[];
    // Only https, and what is no address names the services that go by name.
    expect((await post(connectionsUrl, { url: 'http://intern/mcp' }, kim.cookie)).status).toBe(400);
    expect(
      await (await post(connectionsUrl, { url: 'irgendwas' }, kim.cookie)).json(),
    ).toMatchObject({ error: { message: expect.stringContaining('Figma, Linear') } });
    const linked = await post(
      connectionsUrl,
      { url: 'https://mcp.figma.test/mcp', name: 'Figma' },
      kim.cookie,
    );
    expect(linked.status).toBe(201);
    const figma = (await linked.json()) as CloudConnection;
    expect(figma).toMatchObject({
      name: 'Figma',
      host: 'mcp.figma.test',
      state: 'sign_in',
      tools: [],
      mayChange: false,
    });
    const figmaUrl = `/api/cloud/connections/${figma.id}`;
    expect(figma.signInUrl).toMatch(new RegExp(`${figmaUrl}/sign-in$`));
    // Hers alone.
    expect(await connections(lou.cookie)).toEqual([]);
    expect((await ctx.request(`${figmaUrl}/sign-in`, { cookie: lou.cookie })).status).toBe(404);
    expect(
      (
        await ctx.request(figmaUrl, {
          method: 'PATCH',
          json: { mayChange: true },
          cookie: lou.cookie,
        })
      ).status,
    ).toBe(404);
    expect((await ctx.request(figmaUrl, { method: 'DELETE', cookie: lou.cookie })).status).toBe(
      404,
    );
    // Signing in: she is sent to the service, registered as a client there, with PKCE – and
    // only the way back of that sign-in ends it.
    const sent = await ctx.request(`${figmaUrl}/sign-in`, { cookie: kim.cookie });
    expect(sent.status).toBe(302);
    const at = new URL(sent.headers.get('location') ?? '');
    expect(at.origin + at.pathname).toBe('https://auth.figma.test/authorize');
    expect(Object.fromEntries(at.searchParams)).toMatchObject({
      client_id: 'slider-1',
      code_challenge_method: 'S256',
      scope: 'files:read',
      redirect_uri: expect.stringMatching(/\/api\/cloud\/connections\/callback$/),
      state: expect.stringMatching(new RegExp(`^${figma.id}\\.`)),
    });
    const callback = (state: string, cookie: string) =>
      ctx.request(`/api/cloud/connections/callback?code=abc&state=${encodeURIComponent(state)}`, {
        cookie,
      });
    expect((await callback(`${figma.id}.falsch`, kim.cookie)).status).toBe(400);
    expect((await callback(at.searchParams.get('state') ?? '', lou.cookie)).status).toBe(404);
    const landed = await callback(at.searchParams.get('state') ?? '', kim.cookie);
    expect(landed.status).toBe(302);
    expect(landed.headers.get('location')).toMatch(
      new RegExp(`/w/${ctx.workspaceId}/dateien/verbindungen$`),
    );
    // Slider moved to another address: signing in again registers it anew with its new way back –
    // the one registered before would be refused there.
    const way = at.searchParams.get('redirect_uri') ?? '';
    expect(registered).toEqual([[way]]);
    const [figmaRow] = await ctx.deps.db
      .select()
      .from(cloudConnections)
      .where(eq(cloudConnections.id, figma.id));
    const auth = figmaRow!.auth;
    await ctx.deps.db
      .update(cloudConnections)
      .set({
        auth: {
          ...auth,
          tokens: undefined,
          client: {
            ...auth.client,
            redirect_uris: ['https://alt.test/api/cloud/connections/callback'],
          },
        },
      })
      .where(eq(cloudConnections.id, figma.id));
    const again = new URL(
      (await ctx.request(`${figmaUrl}/sign-in`, { cookie: kim.cookie })).headers.get('location') ??
        '',
    );
    expect(again.searchParams.get('redirect_uri')).toBe(way);
    expect(registered).toEqual([[way], [way]]);
    expect((await callback(again.searchParams.get('state') ?? '', kim.cookie)).status).toBe(302);
    expect(await connections(kim.cookie)).toMatchObject([
      {
        state: 'connected',
        signInUrl: null,
        tools: [
          { name: 'get_file', reading: true },
          { name: 'post_comment', reading: false },
        ],
      },
    ]);
    // Whether things there may be changed is hers to say.
    expect(
      (
        await ctx.request(figmaUrl, {
          method: 'PATCH',
          json: { mayChange: true },
          cookie: kim.cookie,
        })
      ).status,
    ).toBe(204);
    expect((await connections(kim.cookie))[0]).toMatchObject({ mayChange: true });
    // Removed: the sign-in goes with it – handed back to the service, which stays.
    expect(revoked).toEqual([]);
    expect((await ctx.request(figmaUrl, { method: 'DELETE', cookie: kim.cookie })).status).toBe(
      204,
    );
    expect(await connections(kim.cookie)).toEqual([]);
    await ctx.deps.background?.idle();
    expect(revoked).toEqual([
      { token: 'again', token_type_hint: 'refresh_token', client_id: 'slider-1' },
      { token: 'good', token_type_hint: 'access_token', client_id: 'slider-1' },
    ]);

    // An HTTP API beside the MCP servers: its key typed once, sealed, put on by the server only
    // – never shown to the page, cut out of what comes back.
    const figmaServer = outside;
    const lagerHits: { at: string; method: string; key: string | null; body: string | null }[] = [];
    outside = async (input, init) => {
      const url = new URL(input);
      if (url.host !== 'api.lager.test') return figmaServer!(input, init);
      const key = new Headers(init?.headers).get('x-api-key');
      lagerHits.push({
        at: url.pathname + url.search,
        method: init?.method ?? 'GET',
        key,
        body: init?.body ? String(init.body) : null,
      });
      if (url.pathname === '/openapi.json')
        return answer({
          openapi: '3.0.0',
          paths: {
            '/items': {
              get: { summary: 'Lists items', parameters: [{ name: 'limit', in: 'query' }] },
              post: { summary: 'Adds an item', requestBody: {} },
            },
            // A description that names the key is shown without it.
            '/me': { get: { summary: `Signed in as ${key}` } },
          },
        });
      return answer({ items: ['Schraube'] });
    };
    const lager = {
      url: 'https://api.lager.test/v1/',
      kind: 'api',
      name: 'Lager',
      api: {
        auth: 'header',
        header: 'X-Api-Key',
        spec: 'https://api.lager.test/openapi.json',
        about: 'Der Lagerbestand',
      },
    };
    expect((await post(connectionsUrl, lager, kim.cookie)).status).toBe(400);
    // Not in a header that steers the request, nor one a redirect to another server keeps.
    for (const header of ['Cookie', 'User-Agent', 'Accept'])
      expect(
        (
          await post(
            connectionsUrl,
            { ...lager, api: { auth: 'header', header }, token: 'x' },
            kim.cookie,
          )
        ).status,
      ).toBe(400);
    // Inside the instance's network: refused, and nothing kept.
    const inside = await post(
      connectionsUrl,
      { url: 'https://10.0.0.7/v1', kind: 'api', api: { auth: 'none' } },
      kim.cookie,
    );
    expect(inside.status).toBe(422);
    expect(await inside.json()).toMatchObject({ error: { code: 'connection_failed' } });
    const lagerMade = await post(connectionsUrl, { ...lager, token: 'lager/geheim' }, kim.cookie);
    expect(lagerMade.status).toBe(201);
    const lagerText = await lagerMade.text();
    expect(lagerText).not.toContain('lager/geheim');
    const lagerRow = JSON.parse(lagerText) as CloudConnection;
    expect(lagerRow).toMatchObject({
      kind: 'api',
      url: 'https://api.lager.test/v1',
      state: 'connected',
      api: { auth: 'header', header: 'X-Api-Key' },
      tools: [
        { name: 'GET /items', reading: true },
        { name: 'POST /items', reading: false },
        { name: 'GET /me', reading: true, description: 'Signed in as [Schlüssel]' },
      ],
    });
    // The description lies on the API's own server: read once, with the key.
    expect(lagerHits).toEqual([
      { at: '/openapi.json', method: 'GET', key: 'lager/geheim', body: null },
    ]);
    expect(await connections(lou.cookie)).toEqual([]);
    expect(
      (
        await ctx.request(`/api/cloud/connections/${lagerRow.id}`, {
          method: 'DELETE',
          cookie: lou.cookie,
        })
      ).status,
    ).toBe(404);
    // One an agent proposed before reaches nothing until she connects it herself.
    const [personio] = await ctx.deps.db
      .insert(cloudConnections)
      .values({
        id: crypto.randomUUID(),
        workspaceId: ctx.workspaceId,
        userId: kim.user.id,
        kind: 'api',
        name: 'Personio',
        url: 'https://api.personio.test/v2',
        state: 'proposed',
        api: { auth: 'bearer', about: 'Urlaube' },
        auth: {},
        tools: [],
      })
      .returning();
    expect((await post(`/cloud/connections/${personio?.id}/check`, {}, kim.cookie)).status).toBe(
      400,
    );
    // An API signs in with its key only: no sign-in of its own is started.
    expect(
      (await ctx.request(`/api/cloud/connections/${lagerRow.id}/sign-in`, { cookie: kim.cookie }))
        .status,
    ).toBe(400);
    // One long walk through areas, shares and connections: slow beside the whole suite.
  }, 60_000);

  it('keeps agents: made, named, shared, given orders and conversations – and none of them does anything', async () => {
    const anna = await member('Anna', 'member');
    const vera = await member('Vera', 'viewer');
    const ben = await member('Ben', 'member');
    const agentsUrl = `/workspaces/${ctx.workspaceId}/cloud/agents`;
    const agentOf = async (id: string, cookie?: string) =>
      (await (await ctx.request(`/api/cloud/agents/${id}`, { cookie })).json()) as CloudAgentDetail;
    const listed = async (cookie?: string) =>
      (await (await ctx.request(`/api${agentsUrl}`, { cookie })).json()) as CloudAgentSummary[];
    const statusOf = async (id: string, cookie?: string) =>
      (await ctx.request(`/api/cloud/agents/${id}`, { cookie })).status;
    const said = (detail: CloudAgentDetail) =>
      detail.chats.flatMap((chat) => chat.messages.map((each) => each.text));

    // An order is kept as its first message; nothing answers it, no AI is set up nor asked for.
    // Each asked for twice under the app's ids, as after a lost answer: there once.
    const bericht = {
      id: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
      text: 'Schreib einen Bericht',
    };
    await post(agentsUrl, bericht, anna.cookie);
    expect((await post(agentsUrl, bericht, ben.cookie)).status).toBe(404);
    const ordered = await post(agentsUrl, bericht, anna.cookie);
    expect(ordered.status, await ordered.clone().text()).toBe(201);
    const agentId = ((await ordered.json()) as CloudAgentDetail).id;
    const messagesUrl = `/cloud/agents/${agentId}/messages`;
    await ctx.deps.background?.idle();
    expect(await agentOf(agentId, anna.cookie)).toMatchObject({
      title: 'Schreib einen Bericht',
      summary: null,
      owner: { name: 'Anna' },
      mine: true,
      shared: false,
      chats: [{ id: agentId, messages: [{ role: 'user', text: 'Schreib einen Bericht' }] }],
    });
    expect((await post(agentsUrl, { text: '  ' }, anna.cookie)).status).toBe(400);
    expect(await listed(anna.cookie)).toHaveLength(1);
    // One more order is a chat of its own, open; what an agent answered before stays to be read.
    const zahlen = {
      id: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
      text: 'Prüf die Zahlen',
    };
    const orderNow = async () =>
      (await (
        await post(`/cloud/agents/${agentId}/orders`, zahlen, anna.cookie)
      ).json()) as CloudAgentOrdered;
    const order = await orderNow();
    expect([order.chatId, (await orderNow()).chatId]).toEqual([zahlen.id, zahlen.id]);
    // Asked for twice counts twice: a minute on, all of them may be asked again.
    ctx.clock.advance(60_000);
    expect((await listed(anna.cookie))[0]?.orders).toMatchObject([
      { id: order.chatId, title: 'Prüf die Zahlen', state: 'open', said: null },
    ]);
    const answered = await keepAgentMessage(
      ctx.deps.db,
      { id: order.chatId, agentId },
      ctx.deps.clock.now(),
      { byAgent: true, text: '**Fertig.**', state: 'done' },
    );
    expect((await listed(anna.cookie))[0]?.orders).toMatchObject([
      { state: 'done', said: 'Fertig.' },
    ]);
    expect((await listed(anna.cookie))[0]).toMatchObject({ summary: 'Fertig.', ended: null });
    // A card's summary is plain words: links by their names, no marks, one line, cut at its end.
    expect([
      summaryOf(
        '## Ergebnis\n\n- **Zwei** Dateien in [[folder:11111111-1111-4111-8111-111111111111|Ablage]]',
      ),
      summaryOf('  \n'),
      summaryOf('x'.repeat(300))?.length,
    ]).toEqual(['Ergebnis Zwei Dateien in Ablage', null, 241]);

    // Its owner's alone until shared – by them only; then everyone reads along, members write.
    const place = (json: unknown, cookie: string, id = agentId) =>
      ctx.request(`/api/cloud/agents/${id}`, { method: 'PATCH', json, cookie });
    expect(await statusOf(agentId, vera.cookie)).toBe(404);
    expect(await listed(vera.cookie)).toEqual([]);
    expect((await place({ shared: true }, vera.cookie)).status).toBe(404);
    // An area's agent is seen by who sees the area – there, not by the rest of the workspace;
    // into an area only by who may change things in it.
    const lab = await area('Labor', { visibility: 'members' }, anna.cookie);
    expect((await place({ shared: true, areaId: 'nirgends' }, anna.cookie)).status).toBe(404);
    expect((await place({ shared: true, areaId: lab.id }, anna.cookie)).status).toBe(204);
    expect(await agentOf(agentId, anna.cookie)).toMatchObject({ areaId: lab.id, shared: true });
    expect(await statusOf(agentId, vera.cookie)).toBe(404);
    // The area deleted, the agent is its owner's alone again.
    await ctx.request(`/api/cloud/areas/${lab.id}`, { method: 'DELETE', cookie: anna.cookie });
    expect(await agentOf(agentId, anna.cookie)).toMatchObject({ areaId: null, shared: false });
    const sales = await area('Vertrieb', {}, anna.cookie);
    // Ordered in an area: its people's from the start. In an area and its owner's alone: theirs.
    const given = (await (
      await post(agentsUrl, { text: 'Fass zusammen', areaId: sales.id, shared: true }, anna.cookie)
    ).json()) as CloudAgentDetail;
    expect(await agentOf(given.id, vera.cookie)).toMatchObject({
      areaId: sales.id,
      shared: true,
      mine: false,
      canWrite: false,
    });
    await place({ shared: false, areaId: sales.id }, anna.cookie, given.id);
    expect(await statusOf(given.id, vera.cookie)).toBe(404);
    expect(
      (
        await ctx.request(`/api/cloud/agents/${given.id}`, {
          method: 'DELETE',
          cookie: anna.cookie,
        })
      ).status,
    ).toBe(204);
    expect(await statusOf(given.id, anna.cookie)).toBe(404);

    // Files on a message lie in „Chat-Dateien“: an area's agent's in the area, one's own in
    // one's own; a Cloud file pointed to is not copied.
    for (const [name, shared] of [
      ['Zahlen.txt', true],
      ['Privat.txt', false],
    ] as const)
      expect(
        (
          await post(
            agentsUrl,
            {
              text: 'Lies das',
              attachments: [(await uploadAttachment(ctx, name, 'Zahlen', anna.cookie)).id],
              areaId: sales.id,
              shared,
            },
            anna.cookie,
          )
        ).status,
      ).toBe(201);
    await ctx.deps.background?.idle();
    const nodes = await ctx.deps.db
      .select()
      .from(cloudNodes)
      .where(eq(cloudNodes.workspaceId, ctx.workspaceId));
    const filed = nodes.find((node) => node.name === 'Zahlen.txt')!;
    expect(filed.areaId).toBe(sales.id);
    expect(nodes.find((node) => node.id === filed.parentId)?.name).toBe(CHAT_FILES_FOLDER);
    expect(nodes.find((node) => node.name === 'Privat.txt')?.areaId).toBeNull();
    expect(
      (await post(messagesUrl, { text: 'Lies die', attachments: [filed.id] }, anna.cookie)).status,
    ).toBe(200);
    // (Names are sealed: compared here, not in the query.)
    const named = await ctx.deps.db.select({ name: cloudNodes.name }).from(cloudNodes);
    expect(named.filter((node) => node.name === 'Zahlen.txt')).toHaveLength(1);

    // Shared with the workspace its memory starts empty – what it kept for her alone does not go
    // to the others; hers alone again, what others kept goes.
    const remember = (path: string, content: string, cookie: string) =>
      ctx.request(`/api/cloud/agents/${agentId}/memories`, {
        method: 'PUT',
        json: { path, content },
        cookie,
      });
    expect((await remember('/memories/team.md', 'Kurz.', anna.cookie)).status).toBe(204);
    expect((await remember('/memories/team.md', 'Ben.', ben.cookie)).status).toBe(404);
    const wrongPath = await remember('/etc/x', 'x', anna.cookie);
    expect(wrongPath.status).toBe(400);
    expect(await wrongPath.json()).toMatchObject({
      error: {
        message: 'Eine Datei des Gedächtnisses liegt unter /memories, etwa /memories/notizen.md.',
      },
    });
    expect((await agentOf(agentId, anna.cookie)).memoryFiles).toBe(1);
    expect((await place({ shared: true }, anna.cookie)).status).toBe(204);
    expect((await agentOf(agentId, anna.cookie)).memories).toEqual([]);
    expect((await remember('/memories/ben.md', 'Bens.', ben.cookie)).status).toBe(204);
    expect((await remember('/memories/anna.md', 'Meins.', anna.cookie)).status).toBe(204);
    expect(
      (await agentOf(agentId, vera.cookie)).memories
        .map((each) => [each.path, each.updatedBy])
        .sort(),
    ).toEqual([
      ['/memories/anna.md', 'Anna'],
      ['/memories/ben.md', 'Ben'],
    ]);
    // Its owner names it and says how it is to work – nobody else, and not empty.
    const rename = (title: string, cookie: string) =>
      ctx.request(`/api/cloud/agents/${agentId}/title`, {
        method: 'PATCH',
        json: { title },
        cookie,
      });
    expect((await rename('Meins', ben.cookie)).status).toBe(403);
    expect((await rename('  ', anna.cookie)).status).toBe(400);
    expect((await rename('x'.repeat(61), anna.cookie)).status).toBe(400);
    expect((await rename(' Ablage ordnen ', anna.cookie)).status).toBe(204);
    const instruct = (cookie: string) =>
      ctx.request(`/api/cloud/agents/${agentId}/instructions`, {
        method: 'PUT',
        json: { instructions: 'Stichpunkte, keine Floskeln.' },
        cookie,
      });
    expect((await instruct(ben.cookie)).status).toBe(403);
    expect((await instruct(anna.cookie)).status).toBe(204);
    expect(await agentOf(agentId, ben.cookie)).toMatchObject({
      title: 'Ablage ordnen',
      named: true,
      instructions: 'Stichpunkte, keine Floskeln.',
      others: { count: 3 },
    });
    // Who only looks reads along; who else is there and who is writing shows to the others.
    expect((await post(messagesUrl, { text: 'Weiter' }, vera.cookie)).status).toBe(403);
    expect((await post(agentsUrl, { text: 'Schreib rein' }, vera.cookie)).status).toBe(403);
    await post(`/cloud/agents/${agentId}/typing`, {}, ben.cookie);
    const withBen = await agentOf(agentId, anna.cookie);
    expect(withBen.here.map((each) => each.name)).toContain('Ben');
    expect(withBen.chats[0]?.typing.map((each) => each.name)).toEqual(['Ben']);

    // Its chat is a conversation like any: a reaction, a change, a message answered – by who may
    // write to the agent; its own words stay its own, nobody rules over others'.
    expect((await post(messagesUrl, { text: 'Danke' }, anna.cookie)).status).toBe(200);
    const danke = (await agentOf(agentId, anna.cookie)).chats[0]!.messages.at(-1)!;
    const chatMessage = (id: string, method: string, json: unknown, cookie?: string) =>
      ctx.request(`/api/chat/messages/${id}${method === 'PUT' ? '/reaction' : ''}`, {
        method,
        ...(json ? { json } : {}),
        cookie,
      });
    expect([
      (await chatMessage(danke.id, 'PUT', { kind: '👍', on: true }, ben.cookie)).status,
      (await chatMessage(danke.id, 'PATCH', { text: 'Danke!' }, anna.cookie)).status,
      (await chatMessage(danke.id, 'PATCH', { text: 'Nein' }, ben.cookie)).status,
      (await chatMessage(answered, 'PATCH', { text: 'Nein' }, anna.cookie)).status,
      (await chatMessage(answered, 'DELETE', null, anna.cookie)).status,
      (await chatMessage(danke.id, 'DELETE', null)).status,
      (await post(messagesUrl, { text: 'Bens Frage', replyTo: danke.id }, ben.cookie)).status,
      (await post(messagesUrl, { text: 'Hm', replyTo: 'nichts' }, anna.cookie)).status,
    ]).toEqual([200, 200, 403, 403, 403, 403, 200, 400]);
    expect((await agentOf(agentId, anna.cookie)).chats[0]?.messages.slice(-2)).toMatchObject([
      { text: 'Danke!', reactions: [{ kind: '👍', author: { name: 'Ben' } }] },
      { text: 'Bens Frage', replyTo: { text: 'Danke!' } },
    ]);

    // What an agent did before still lies on its desk: taken back by its person, once – had
    // someone written on since, theirs stays –, and what waited there from before is taken over.
    const plan = await uploaded('Plan.md', 'alt', {}, anna.cookie);
    const planNow = await uploaded('Plan.md', 'neu', { nodeId: plan.node.id }, anna.cookie);
    const report = await uploaded('Bericht.md', '# Bericht', {}, anna.cookie);
    const bens = await uploaded('Bens.md', 'Geheim', {}, ben.cookie);
    const at = ctx.deps.clock.now();
    const onDesk = (
      id: string,
      kind: 'new' | 'change',
      name: string,
      more: Partial<typeof cloudAgentFiles.$inferInsert>,
    ) => ({
      id,
      agentId,
      kind,
      name,
      content: '',
      status: 'taken' as const,
      createdAt: at,
      updatedAt: at,
      ...more,
    });
    await ctx.deps.db.insert(cloudAgentFiles).values([
      onDesk('desk-new', 'new', 'Bericht.md', { nodeId: report.node.id, undo: {} }),
      onDesk('desk-change', 'change', 'Plan.md', {
        nodeId: plan.node.id,
        undo: { from: plan.node.versionId, to: planNow.node.versionId },
      }),
      onDesk('desk-open', 'new', 'Notiz.md', { status: 'open', content: 'Offen' }),
      onDesk('desk-bens', 'new', 'Bens.md', { nodeId: bens.node.id, undo: {} }),
    ]);
    const desk = await agentOf(agentId, vera.cookie);
    expect(
      desk.files.map((each) => [each.name, each.kind, each.status, each.undoable]).sort(),
    ).toEqual([
      ['Bens.md', 'new', 'taken', true],
      ['Bericht.md', 'new', 'taken', true],
      ['Notiz.md', 'new', 'open', false],
      ['Plan.md', 'change', 'taken', true],
    ]);
    const takeBack = async (id: string, cookie: string) =>
      (
        await ctx.request(`/api/cloud/agents/${agentId}/files/${id}`, {
          method: 'PATCH',
          json: { aside: true },
          cookie,
        })
      ).status;
    expect([
      await takeBack('desk-change', ben.cookie),
      await takeBack('desk-change', anna.cookie),
      await takeBack('desk-change', anna.cookie),
      await takeBack('desk-new', anna.cookie),
    ]).toEqual([403, 200, 400, 200]);
    expect(await (await content(plan.node.id, { cookie: anna.cookie })).text()).toBe('alt');
    expect((await post(`/cloud/agents/${agentId}/take`, {}, ben.cookie)).status).toBe(403);
    expect(await (await post(`/cloud/agents/${agentId}/take`, {}, anna.cookie)).json()).toEqual({
      taken: 1,
      failed: [],
    });
    const hers = names(await list({}, anna.cookie));
    expect(hers).toEqual(expect.arrayContaining(['Plan.md', 'Notiz.md']));
    expect(hers).not.toContain('Bericht.md');

    // Kept to Anna again: what others told it goes – their chats, the first chat they wrote in –,
    // what she cannot open on the desk and what they put into its memory.
    await openAgentChat(
      ctx.deps.db,
      { id: agentId, workspaceId: ctx.workspaceId },
      { id: 'bens-chat', userId: ben.user.id, at },
    );
    expect((await place({ shared: false }, anna.cookie)).status).toBe(204);
    const kept = await agentOf(agentId, anna.cookie);
    expect(kept.chats.map((each) => each.id)).toEqual([agentId, order.chatId]);
    expect(said(kept)).not.toContain('Bens Frage');
    expect(kept.files.map((each) => each.id)).not.toContain('desk-bens');
    expect(kept.memories.map((each) => each.path)).toEqual(['/memories/anna.md']);

    // Given to conversations: an own one by who sees it. Written to there by name (`@`), it is
    // only named – nothing answers, none is made by it.
    const direct = async (userId: string, cookie: string) =>
      (await (
        await post(`/workspaces/${ctx.workspaceId}/chat/direct`, { userId }, cookie)
      ).json()) as ChatChannel;
    const annaVera = await direct(vera.user.id, anna.cookie);
    const benAnna = await direct(anna.user.id, ben.cookie);
    const addAgent = (id: string, json: unknown, cookie: string) =>
      ctx.request(`/api/chat/channels/${id}/agents`, { method: 'POST', json, cookie });
    const added = async (id: string, json: unknown, cookie: string) =>
      ((await (await addAgent(id, json, cookie)).json()) as ChatChannel).agents;
    expect((await addAgent(benAnna.id, { agentId }, ben.cookie)).status).toBe(404);
    expect(await added(annaVera.id, { agentId }, anna.cookie)).toMatchObject([
      { id: agentId, userId: anna.user.id, shared: false },
    ]);
    const say = (id: string, text: string, cookie: string) =>
      post(`/chat/channels/${id}/messages`, { text }, cookie);
    const talk = async (id: string, cookie: string) =>
      (await (
        await ctx.request(`/api/chat/channels/${id}/messages`, { cookie })
      ).json()) as ChatMessagePage;
    const before = (await listed(anna.cookie)).length;
    await say(benAnna.id, '@Agent, hallo', anna.cookie);
    await say(annaVera.id, '@Ablage ordnen und @Agent, seid ihr da?', anna.cookie);
    await ctx.deps.background?.idle();
    expect((await talk(annaVera.id, vera.cookie)).messages.map((each) => each.text)).toEqual([
      '@Ablage ordnen und @Agent, seid ihr da?',
    ]);
    expect((await talk(benAnna.id, ben.cookie)).channel.agents).toEqual([]);
    expect(await listed(anna.cookie)).toHaveLength(before);
    // „Agent hinzufügen“ without one: the conversation's own, shared with its people – then a new
    // one, the caller's own there, named apart.
    expect((await added(annaVera.id, {}, anna.cookie))[0]).toMatchObject({
      title: 'Agent',
      own: true,
      shared: true,
      conversationId: annaVera.id,
    });
    expect(
      (await added(annaVera.id, {}, anna.cookie)).map((each) => [each.title, each.shared]).sort(),
    ).toEqual([
      ['Ablage ordnen', false],
      [expect.stringMatching(/^Agent \d$/), false],
      ['Agent', true],
    ]);
    // Anyone there takes an added one out again – it stays.
    const out = (await (
      await ctx.request(`/api/chat/channels/${annaVera.id}/agents/${agentId}`, {
        method: 'DELETE',
        cookie: vera.cookie,
      })
    ).json()) as ChatChannel;
    expect(out.agents.map((each) => each.id)).not.toContain(agentId);
    expect(await statusOf(agentId, anna.cookie)).toBe(200);

    // An area's own agent, made when first wanted there: it stays the area's. Its maker taken out
    // of a members' area no longer reads it.
    const round = await area('Runde', { visibility: 'members' }, anna.cookie);
    const roundMembers = (ids: string[]) =>
      ctx.request(`/api/cloud/areas/${round.id}/members`, {
        method: 'PUT',
        json: { members: ids.map((id) => ({ userId: id, title: null })) },
        cookie: anna.cookie,
      });
    expect((await roundMembers([anna.user.id, ben.user.id])).status).toBe(200);
    const roundChannel = (
      (await (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/chat`, { cookie: ben.cookie })
      ).json()) as ChatHome
    ).areas.find((each) => each.id === round.id)!.channels[0]!.id;
    const [roundAgent] = await added(roundChannel, {}, ben.cookie);
    expect(roundAgent).toMatchObject({ own: true, userId: ben.user.id, shared: true });
    expect([
      (await place({ shared: true }, ben.cookie, roundAgent?.id)).status,
      (await place({ shared: false, areaId: round.id }, ben.cookie, roundAgent?.id)).status,
    ]).toEqual([400, 400]);
    expect((await roundMembers([anna.user.id])).status).toBe(200);
    expect(await statusOf(roundAgent!.id, ben.cookie)).toBe(404);
    expect((await listed(ben.cookie)).map((each) => each.id)).not.toContain(roundAgent?.id);
    expect(await statusOf(roundAgent!.id, anna.cookie)).toBe(200);
    // The area gone: its owner no longer saw it, so it goes – nothing of it is theirs to read.
    await ctx.request(`/api/cloud/areas/${round.id}`, { method: 'DELETE', cookie: anna.cookie });
    expect(
      await ctx.deps.db.select().from(cloudAgents).where(eq(cloudAgents.id, roundAgent!.id)),
    ).toEqual([]);

    // A group's own: its people's, one chat for all of them – there for nobody else, not even an
    // admin. Out of the group, out of its agent; the last one out takes it along.
    const groupOf = async (name: string) =>
      (await (
        await post(
          `/workspaces/${ctx.workspaceId}/chat/groups`,
          { name, userIds: [ben.user.id] },
          anna.cookie,
        )
      ).json()) as ChatChannel;
    const launch = await groupOf('Start');
    const launchAgent = (await added(launch.id, {}, anna.cookie))[0]!.id;
    expect([
      await statusOf(launchAgent, anna.cookie),
      await statusOf(launchAgent, ben.cookie),
      await statusOf(launchAgent, vera.cookie),
      await statusOf(launchAgent),
      (await post(`/cloud/agents/${launchAgent}/messages`, { text: 'Und?' })).status,
      (await place({ shared: true }, anna.cookie, launchAgent)).status,
    ]).toEqual([200, 200, 404, 404, 404, 400]);
    expect((await listed(ben.cookie)).find((each) => each.id === launchAgent)).toMatchObject({
      standing: 'conversation',
      shared: true,
      mine: false,
      canWrite: true,
      conversation: { id: launch.id, kind: 'group', name: 'Start' },
      others: { people: [{ name: 'Anna' }], count: 1 },
    });
    expect((await listed()).map((each) => each.id)).not.toContain(launchAgent);
    await post(`/cloud/agents/${launchAgent}/messages`, { text: 'Startgeheimnis' }, ben.cookie);
    const leave = (cookie: string) =>
      ctx.request(`/api/chat/channels/${launch.id}/members/me`, { method: 'DELETE', cookie });
    expect((await leave(anna.cookie)).status).toBeLessThan(300);
    expect([
      await statusOf(launchAgent, anna.cookie),
      await statusOf(launchAgent, ben.cookie),
      // Nor by the chat's own address, nor by a search for what was said there.
      (await ctx.request(`/api/chat/channels/${launchAgent}/messages`, { cookie: anna.cookie }))
        .status,
    ]).toEqual([404, 200, 404]);
    expect(
      await (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/chat/search?q=Startgeheimnis`, {
          cookie: anna.cookie,
        })
      ).text(),
    ).not.toContain('Startgeheimnis');
    expect((await leave(ben.cookie)).status).toBeLessThan(300);
    expect(await statusOf(launchAgent, ben.cookie)).toBe(404);
    // The group deleted while its owner is in it: theirs alone, without what others told it.
    const short = await groupOf('Kurz');
    const shortAgent = (await added(short.id, {}, anna.cookie))[0]!.id;
    await post(`/cloud/agents/${shortAgent}/messages`, { text: 'Bens Geheimnis' }, ben.cookie);
    await ctx.request(`/api/chat/channels/${short.id}`, { method: 'DELETE', cookie: anna.cookie });
    expect(await statusOf(shortAgent, ben.cookie)).toBe(404);
    const back = await agentOf(shortAgent, anna.cookie);
    expect(back).toMatchObject({ shared: false, conversation: null, others: { count: 0 } });
    expect(said(back)).not.toContain('Bens Geheimnis');
    // What is unread where one reads (the side bars' count): only conversations one reads.
    const unread = async (cookie: string) =>
      (
        (await (
          await ctx.request(`/api/workspaces/${ctx.workspaceId}/chat/unread`, { cookie })
        ).json()) as ChatUnread
      ).items;
    await say(benAnna.id, 'Angebot bis Freitag?', ben.cookie);
    expect((await unread(vera.cookie)).map((each) => each.id)).not.toContain(benAnna.id);
    expect((await unread(anna.cookie)).find((each) => each.id === benAnna.id)).toMatchObject({
      unread: 1,
      last: { who: 'Ben', text: 'Angebot bis Freitag?' },
    });

    // Outsiders see none.
    const outsider = await signedInUser(ctx, { name: 'Fremd', email: 'fremd@anders.de' });
    expect(await statusOf(agentId, outsider.cookie)).toBe(404);
    expect((await ctx.request(`/api${agentsUrl}`, { cookie: outsider.cookie })).status).toBe(404);
  }, 60_000);

  it('keeps deleted things 30 days with where they were, brings them back, and clears what is due', async () => {
    const sales = await area('Vertrieb');
    const offers = await folder('Angebote', { areaId: sales.id });
    const old = await uploaded('Alt.pdf', '%PDF-alt', { parentId: offers.id });
    const keep = await uploaded('Bleibt.txt', 'bleibt', { areaId: sales.id });
    // A presentation made in Slider stays bound to its file: it goes to „Gelöscht“ and back with
    // it, and only its owner and the admins take it out of its place.
    const deck = await createReadyDeck(ctx, { title: 'Alt' });
    await ctx.deps.db
      .update(decks)
      .set({ cloudNodeId: old.node.id })
      .where(eq(decks.id, deck.deckId));
    const deckDeleted = async () =>
      (await ctx.deps.db.select().from(decks).where(eq(decks.id, deck.deckId)))[0]?.deletedAt ??
      null;
    const [version] = await ctx.deps.db
      .select()
      .from(cloudVersions)
      .where(eq(cloudVersions.nodeId, old.node.id));

    // A computer keeping a copy starts with everything it sees, page by page …
    const mine = await uploaded('Privat.txt', 'privat');
    const vera = await member('Vera', 'viewer');
    // Files older than a cursor may get, more than one answer holds: the first walk still ends.
    await ctx.deps.db
      .update(cloudNodes)
      .set({ changedAt: sql`now() - interval '90 days'` })
      .where(eq(cloudNodes.workspaceId, ctx.workspaceId));
    const start = await changes();
    expect(start.roots).toEqual(['Mein Bereich', 'Ohne Bereich', 'Mein Workspace', 'Vertrieb']);
    expect([...start.nodes.values()].map((node) => node.name).sort()).toEqual([
      'Alt.pdf',
      'Angebote',
      'Bleibt.txt',
      'Privat.txt',
    ]);
    expect(start.nodes.get(old.node.id)).toMatchObject({ versionId: version?.id, canEdit: true });
    expect(start.removed.size).toBe(0);
    // … others only what is theirs to see, to read where they may only read.
    const theirs = await changes(undefined, vera.cookie);
    expect(theirs.nodes.has(mine.node.id)).toBe(false);
    expect(theirs.nodes.get(keep.node.id)).toMatchObject({ canEdit: false });
    expect((await changes('nonsense')).reset).toBe(true);
    // Its change goes up only onto the version it was made on – else both are kept there.
    const stale = await upload('Bleibt.txt', 'vom Rechner', {
      nodeId: keep.node.id,
      ifVersion: 'an-earlier-one',
    });
    expect([
      stale.status,
      ((await stale.json()) as { error: { code: string } }).error.code,
    ]).toEqual([409, 'cloud_conflict']);
    expect(
      (await upload('Bleibt.txt', 'neu?', { areaId: sales.id, ifVersion: 'none' })).status,
    ).toBe(409);
    expect(
      (
        await upload('Bleibt.txt', 'bleibt', {
          nodeId: keep.node.id,
          ifVersion: start.nodes.get(keep.node.id)?.versionId ?? '',
        })
      ).status,
    ).toBe(200);
    // Sent again after its answer was lost – the same bytes onto an earlier version: no conflict.
    expect(
      (await upload('Bleibt.txt', 'bleibt', { nodeId: keep.node.id, ifVersion: 'an-earlier-one' }))
        .status,
    ).toBe(200);

    const ben = await member('Ben', 'member');
    const refused = (await (
      await post('/cloud/nodes/trash', { ids: [offers.id] }, ben.cookie)
    ).json()) as CloudBatchResult;
    expect(refused.skipped[0]?.reason).toContain('Präsentation');
    // Deleting the folder takes what is in it along – as one thing in „Gelöscht“.
    const trashed = (await (
      await post('/cloud/nodes/trash', { ids: [offers.id, old.node.id] })
    ).json()) as CloudBatchResult;
    expect(trashed.nodes).toMatchObject([
      { name: 'Angebote', deleted: { daysLeft: CLOUD_TRASH_DAYS } },
    ]);
    expect(await deckDeleted()).not.toBeNull();
    expect(names(await list({ area: sales.id }))).toEqual(['Bleibt.txt']);
    expect((await content(old.node.id)).status).toBe(404);
    // Deleted is gone from the copy, with what was in it.
    const afterTrash = await changes(start.cursor);
    expect([offers.id, old.node.id].every((id) => afterTrash.removed.has(id))).toBe(true);
    expect(afterTrash.nodes.has(old.node.id)).toBe(false);
    const trash = await list({ scope: 'trash' });
    expect(trash.nodes).toMatchObject([
      {
        name: 'Angebote',
        fileCount: 1,
        location: { areaName: 'Vertrieb' },
        deleted: { by: { name: 'Robert Hofmann' } },
      },
    ]);
    // Deleted things don't count as taken names, and don't show in the search.
    await folder('Angebote', { areaId: sales.id });
    expect((await searchWith('q=alt')).nodes).toEqual([]);

    // Back: its name is taken meanwhile, so it comes back beside it, with everything in it.
    const restored = (await (
      await post('/cloud/nodes/restore', { ids: [offers.id] })
    ).json()) as CloudBatchResult;
    expect(restored.nodes).toMatchObject([{ name: 'Angebote 2', deleted: null, fileCount: 1 }]);
    // Asked for again, the answer lost: back it is, nothing to say.
    expect(await (await post('/cloud/nodes/restore', { ids: [offers.id] })).json()).toMatchObject({
      nodes: [{ name: 'Angebote 2', deleted: null }],
      skipped: [],
    });
    expect((await content(old.node.id)).status).toBe(200);
    expect(await deckDeleted()).toBeNull();

    // A file put on a comment on it goes when it does for good – in „Gelöscht“ it stays.
    const onComment = { id: crypto.randomUUID(), name: 'Notiz.txt', type: 'text/plain', size: 5 };
    const commentKey = `workspaces/${ctx.workspaceId}/attachments/${onComment.id}`;
    await ctx.deps.storage.put(commentKey, new TextEncoder().encode('notiz'));
    await ctx.deps.db.insert(attachments).values({
      ...onComment,
      workspaceId: ctx.workspaceId,
      key: commentKey,
      takenAt: new Date(),
    });
    await ctx.deps.db.insert(documentComments).values({
      id: crypto.randomUUID(),
      documentId: old.node.id,
      body: 'Siehe Notiz',
      attachments: [onComment],
    });
    await post('/cloud/nodes/trash', { ids: [old.node.id] });
    await post('/cloud/nodes/trash', { ids: [offers.id] });
    expect(await ctx.deps.storage.size(commentKey)).toBe(5);
    const gone = (await (await post('/cloud/nodes/purge', { ids: [offers.id] })).json()) as {
      purged: string[];
    };
    expect(gone.purged).toEqual([offers.id]);
    expect(await (await post('/cloud/nodes/purge', { ids: [offers.id] })).json()).toEqual({
      nodes: [],
      purged: [offers.id],
      skipped: [],
    });
    // Gone for good is still told to a computer that was away meanwhile.
    expect((await changes(afterTrash.cursor)).removed.has(offers.id)).toBe(true);
    await ctx.deps.db.delete(cloudNodes).where(eq(cloudNodes.id, mine.node.id));
    expect((await changes(afterTrash.cursor)).removed.has(mine.node.id)).toBe(true);
    // … which took the file along: purging a folder purges what was deleted before in it too.
    expect(await ctx.deps.storage.size(version?.storageKey ?? '')).toBeNull();
    expect(await ctx.deps.storage.size(commentKey)).toBeNull();
    expect(
      await ctx.deps.db.select().from(attachments).where(eq(attachments.id, onComment.id)),
    ).toEqual([]);
    expect((await list({ scope: 'trash' })).nodes).toEqual([]);

    // After 30 days the sweep clears „Gelöscht“; earlier versions without a name go after 180.
    await uploaded('Bleibt.txt', 'zweite', { areaId: sales.id });
    await uploaded('Bleibt.txt', 'dritte', { areaId: sales.id });
    const versions = (await detail(keep.node.id)).versions;
    await ctx.request(`/api/cloud/versions/${versions[2]?.id}`, {
      method: 'PATCH',
      json: { label: 'An den Vorstand' },
    });
    const temp = await uploaded('Weg.txt', 'weg', { areaId: sales.id });
    await post('/cloud/nodes/trash', { ids: [temp.node.id] });
    ctx.clock.advance((CLOUD_TRASH_DAYS - 1) * DAY_MS);
    await sweepCloud(ctx.deps);
    expect((await list({ scope: 'trash' })).nodes).toMatchObject([
      { name: 'Weg.txt', deleted: { daysLeft: 1 } },
    ]);
    ctx.clock.advance(2 * DAY_MS);
    await sweepCloud(ctx.deps);
    expect((await list({ scope: 'trash' })).nodes).toEqual([]);
    expect(
      await ctx.deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, temp.node.id)),
    ).toEqual([]);
    ctx.clock.advance(CLOUD_VERSION_DAYS * DAY_MS);
    await sweepCloud(ctx.deps);
    const left = (await detail(keep.node.id)).versions;
    expect(left.map((each) => [each.number, each.label, each.current])).toEqual([
      [3, null, true],
      [1, 'An den Vorstand', false],
    ]);
    expect(await (await content(keep.node.id, {}, `?v=${left[1]?.id}`)).text()).toBe('bleibt');
    // „Papierkorb leeren“ clears what one may delete for good – of what one saw lie there.
    await post('/cloud/nodes/trash', { ids: [keep.node.id] });
    expect(
      await (await post(`/workspaces/${ctx.workspaceId}/cloud/trash/empty`, { ids: [] })).json(),
    ).toEqual({ purged: 0, skipped: [] });
    expect(
      await (await post(`/workspaces/${ctx.workspaceId}/cloud/trash/empty`, {})).json(),
    ).toEqual({ purged: 1, skipped: [] });
  });

  it('brings versions back without copying bytes, and shows a link’s file or folder to anyone – and nothing else', async () => {
    const file = await uploaded('Vertrag.txt', 'Fassung eins');
    await uploaded('Vertrag.txt', 'Fassung zwei');
    const before = (await detail(file.node.id)).versions;
    await post(`/cloud/versions/${before[1]?.id}/restore`, {});
    // Asked for again, the answer lost: brought back once.
    const back = await post(`/cloud/versions/${before[1]?.id}/restore`, {});
    expect((await back.json()) as CloudNode).toMatchObject({ versionCount: 3, sizeBytes: 12 });
    expect(await (await content(file.node.id)).text()).toBe('Fassung eins');
    const after = (await detail(file.node.id)).versions;
    expect(after[0]).toMatchObject({ number: 3, restoredFrom: 1, current: true });
    // Two versions, one file on disk: the storage counts the bytes once.
    const usage = await workspaceStorageUsage(ctx.deps.db, ctx.workspaceId);
    expect(usage.files).toBe(24);
    // The first can go while the third still points at its bytes.
    expect(
      (await ctx.request(`/api/cloud/versions/${after[0]?.id}`, { method: 'DELETE' })).status,
    ).toBe(400);
    expect(
      (await ctx.request(`/api/cloud/versions/${after[2]?.id}`, { method: 'DELETE' })).status,
    ).toBe(204);
    expect(await (await content(file.node.id)).text()).toBe('Fassung eins');

    // A link to a folder: anyone holding it walks through it and loads from it.
    const shared = await folder('Für Kunden');
    const inner = await folder('Bilder', { parentId: shared.id });
    const doc = await uploaded('Angebot.txt', 'acht Prozent', { parentId: shared.id });
    const photo = await uploaded('Stand.txt', 'Messe', { parentId: inner.id });
    const made = await post(`/cloud/nodes/${shared.id}/shares`, { link: true });
    const link = (await made.json()) as CloudShare;
    const token = link.url?.split('/s/')[1] ?? '';
    expect(link).toMatchObject({ kind: 'link', role: 'view', opens: 0 });
    expect(token.length).toBeGreaterThan(30);
    // A second ask gives the same link.
    expect(
      (
        (await (
          await post(`/cloud/nodes/${shared.id}/shares`, { link: true })
        ).json()) as CloudShare
      ).url,
    ).toBe(link.url);

    const anonymous = { cookie: 'none=1' };
    const view = cloudPublicSchema.parse(
      await (await ctx.request(`/api/cloud/public/${token}`, anonymous)).json(),
    );
    expect(view).toMatchObject({ sharedBy: 'Robert Hofmann', root: { name: 'Für Kunden' } });
    expect(view.children.map((child) => child.name)).toEqual(['Bilder', 'Angebot.txt']);
    // A link stands for whom it made: left with looking only (or gone from the workspace), theirs
    // opens nothing – until someone who may share it asks for it again and stands for it.
    const lena = await member('Lena', 'member');
    const rootAreaId = (await homeOf()).areas.find((each) => each.root)?.id;
    const flyer = await uploaded('Flyer.txt', 'f', { areaId: rootAreaId ?? '' }, lena.cookie);
    const lenas = (await (
      await post(`/cloud/nodes/${flyer.node.id}/shares`, { link: true }, lena.cookie)
    ).json()) as CloudShare;
    const lenaOpens = async () =>
      (await ctx.request(`/api/cloud/public/${lenas.url?.split('/s/')[1]}`, anonymous)).status;
    expect(await lenaOpens()).toBe(200);
    await ctx.deps.db
      .update(workspaceMembers)
      .set({ role: 'viewer' })
      .where(eq(workspaceMembers.userId, lena.user.id));
    // Who made it is asked again after a few seconds – not with every thumbnail of a folder.
    expect(await lenaOpens()).toBe(200);
    ctx.clock.advance(6000);
    expect(await lenaOpens()).toBe(410);
    await post(`/cloud/nodes/${flyer.node.id}/shares`, { link: true });
    expect(await lenaOpens()).toBe(200);
    const deeper = cloudPublicSchema.parse(
      await (await ctx.request(`/api/cloud/public/${token}?node=${inner.id}`, anonymous)).json(),
    );
    expect(deeper.path.map((each) => each.name)).toEqual(['Für Kunden']);
    expect(deeper.children.map((child) => child.name)).toEqual(['Stand.txt']);
    const loaded = await ctx.request(
      `/api/cloud/public/${token}/content?node=${photo.node.id}`,
      anonymous,
    );
    expect(await loaded.text()).toBe('Messe');
    // Nothing outside the folder, whatever id is asked for.
    expect(
      (await ctx.request(`/api/cloud/public/${token}/content?node=${file.node.id}`, anonymous))
        .status,
    ).toBe(410);
    expect((await ctx.request(`/api/cloud/public/${'x'.repeat(43)}`, anonymous)).status).toBe(410);
    // The folder as one ZIP, folders and all.
    const zip = await JSZip.loadAsync(
      await (await ctx.request(`/api/cloud/public/${token}/archive`, anonymous)).arrayBuffer(),
    );
    expect(Object.keys(zip.files).sort()).toEqual([
      'Für Kunden/',
      'Für Kunden/Angebot.txt',
      'Für Kunden/Bilder/',
      'Für Kunden/Bilder/Stand.txt',
    ]);
    expect(await zip.file('Für Kunden/Angebot.txt')?.async('string')).toBe('acht Prozent');
    const own = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/cloud/archive?ids=${doc.node.id},${inner.id}`,
    );
    expect(Object.keys((await JSZip.loadAsync(await own.arrayBuffer())).files).sort()).toEqual([
      'Angebot.txt',
      'Bilder/',
      'Bilder/Stand.txt',
    ]);

    // Expired or taken back: the link opens nothing.
    const opened = await detail(shared.id);
    expect(opened.shares[0]).toMatchObject({ kind: 'link', opens: 1 });
    expect(opened.node.shared).toEqual({ people: 0, link: true });
    await ctx.request(`/api/cloud/shares/${link.id}`, {
      method: 'PATCH',
      json: { expiresAt: new Date(ctx.clock.now().getTime() + DAY_MS).toISOString() },
    });
    ctx.clock.advance(2 * DAY_MS);
    const expired = await ctx.request(`/api/cloud/public/${token}`, anonymous);
    expect(expired.status).toBe(410);
    expect(((await expired.json()) as { error: { code: string } }).error.code).toBe('link_expired');
    await ctx.request(`/api/cloud/shares/${link.id}`, { method: 'DELETE' });
    expect((await ctx.request(`/api/cloud/public/${token}`, anonymous)).status).toBe(410);
  });

  it('refuses files over the size, takes large ones in parts, and gives admins the overview', async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), 'slider-cloud-'));
    await ctx.cleanup();
    ctx = await createTestContext({
      config: {
        dataDir,
        cloud: { maxFileBytes: 64 },
      },
    });
    try {
      const anna = await member('Anna', 'member');
      const sales = await area('Vertrieb');
      await uploaded('A.txt', 'a'.repeat(40), { areaId: sales.id });
      const annasFilm = await uploaded('Mein.mp4', 'm'.repeat(30), {}, anna.cookie);
      // Larger than one upload may be.
      expect((await upload('Riesig.bin', 'x'.repeat(65))).status).toBe(413);
      expect(names(await list())).toEqual([]);

      // In parts over tus: created, sent in two parts, finished – and resumable in between.
      const tus = { 'Tus-Resumable': '1.0.0' };
      const meta = (values: Record<string, string>) =>
        Object.entries(values)
          .map(([key, value]) => `${key} ${Buffer.from(value).toString('base64')}`)
          .join(',');
      const created = await ctx.request(`/api${CLOUD_TUS_PATH}`, {
        method: 'POST',
        headers: {
          ...tus,
          'Upload-Length': '20',
          'Upload-Metadata': meta({
            workspaceId: ctx.workspaceId,
            name: 'Teile.txt',
            areaId: sales.id,
            filetype: 'text/plain',
          }),
        },
      });
      expect(created.status).toBe(201);
      // An upload in parts begins only where the caller may put the file: not by who only
      // looks, not into someone else's own folder.
      const veit = await member('Veit', 'viewer');
      const privat = await folder('Privat');
      const reserve = (target: Record<string, string>, cookie: string) =>
        ctx.request(`/api${CLOUD_TUS_PATH}`, {
          method: 'POST',
          headers: {
            ...tus,
            'Upload-Length': '1',
            'Upload-Metadata': meta({ workspaceId: ctx.workspaceId, name: 'X.txt', ...target }),
          },
          cookie,
        });
      expect([
        (await reserve({ areaId: sales.id }, veit.cookie)).status,
        (await reserve({ parentId: privat.id }, anna.cookie)).status,
      ]).toEqual([403, 404]);
      const location = created.headers.get('Location') ?? '';
      const part = (offset: number, text: string) =>
        ctx.request(location, {
          method: 'PATCH',
          headers: {
            ...tus,
            'Upload-Offset': String(offset),
            'Content-Type': 'application/offset+octet-stream',
          },
          body: bytes(text),
        });
      expect((await part(0, '0123456789')).headers.get('Upload-Offset')).toBe('10');
      expect(
        (await ctx.request(`${location}/finish`, { method: 'POST', headers: tus })).status,
      ).toBe(409);
      expect((await part(5, 'falsch')).status).toBe(409);
      expect((await ctx.request(location, { headers: tus })).headers.get('Upload-Offset')).toBe(
        '10',
      );
      expect((await part(10, 'abcdefghij')).status).toBe(204);
      expect((await ctx.request(location, { headers: tus, cookie: anna.cookie })).status).toBe(404);
      const finished = await ctx.request(`${location}/finish`, { method: 'POST', headers: tus });
      expect(finished.status).toBe(201);
      const stored = (await finished.json()) as CloudUploadResult;
      expect(stored.node).toMatchObject({
        name: 'Teile.txt',
        sizeBytes: 20,
        mimeType: 'text/plain',
      });
      expect(await (await content(stored.node.id)).text()).toBe('0123456789abcdefghij');
      // The answer lost on the way: asked again, the same one – no second file.
      expect(
        (await ctx.request(`${location}/finish`, { method: 'POST', headers: tus })).status,
      ).toBe(201);
      expect(names(await list({ area: sales.id }))).toEqual(['A.txt', 'Teile.txt']);
      expect((await readdir(path.join(dataDir, 'tmp', 'cloud-uploads'))).length).toBe(0);

      // What every page shows: the storage bar counts everything, split as cloud storage is –
      // no presentations of its own.
      const home = await homeOf();
      expect(home.storage).toEqual({
        usedBytes: 90,
        fileBytes: 90,
        trashBytes: 0,
        mailBytes: 0,
        attachmentBytes: 0,
      });
      expect(home).toMatchObject({ canCreateAreas: true, maxFileBytes: 64 });
      expect(home.areas[1]).toMatchObject({ name: 'Vertrieb', fileCount: 2, sizeBytes: 60 });
      expect(home.areas[1]?.peek).toHaveLength(2);
      expect(home.areas[0]?.peek).toEqual([]);

      // The admins' overview: where it goes – of people's own files only a size.
      expect(
        (
          await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/overview`, {
            cookie: anna.cookie,
          })
        ).status,
      ).toBe(403);
      // Unless the instance turns them on there are no links for people outside and nothing is
      // shared by hand: who sees what follows from role and area.
      expect([
        (await post(`/cloud/nodes/${stored.node.id}/shares`, { link: true })).status,
        (await post(`/cloud/nodes/${stored.node.id}/shares`, { userId: anna.user.id })).status,
      ]).toEqual([400, 400]);
      await post('/cloud/nodes/trash', { ids: [stored.node.id] });
      const overview = cloudOverviewSchema.parse(
        await (await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/overview`)).json(),
      );
      // What lies in „Papierkorb“ is a part of its own; the parts still add up to what is used.
      expect(overview.storage).toEqual({
        usedBytes: 90,
        fileBytes: 70,
        trashBytes: 20,
        mailBytes: 0,
        attachmentBytes: 0,
      });
      expect(overview.totals).toEqual({ links: 0, shares: 0 });
      expect(overview.byArea.filter((each) => each.files > 0)).toMatchObject([
        { name: 'Vertrieb', files: 1, bytes: 40 },
        { areaId: null, files: 1, bytes: 30 },
      ]);
      expect(JSON.stringify(overview)).not.toContain('Mein.mp4');
      // An area someone made under their own is theirs alone: its size only, not even its name.
      const [annas] = await ctx.deps.db
        .select()
        .from(cloudAreas)
        .where(and(eq(cloudAreas.ownerId, anna.user.id), eq(cloudAreas.personal, true)));
      const [secret] = await ctx.deps.db
        .insert(cloudAreas)
        .values({
          id: crypto.randomUUID(),
          workspaceId: ctx.workspaceId,
          name: 'Geheimplan',
          color: 'red',
          visibility: 'parent',
          parentId: annas!.id,
          position: 99,
          createdBy: anna.user.id,
          createdAt: ctx.deps.clock.now(),
        })
        .returning();
      await ctx.deps.db
        .update(cloudNodes)
        .set({ areaId: secret!.id, ownerId: null })
        .where(eq(cloudNodes.id, annasFilm.node.id));
      const hidden = cloudOverviewSchema.parse(
        await (await ctx.request(`/api/workspaces/${ctx.workspaceId}/cloud/overview`)).json(),
      );
      expect(hidden.byArea.at(-1)).toMatchObject({ areaId: null, files: 1, bytes: 30 });
      expect(JSON.stringify(hidden)).not.toMatch(/Geheimplan|Mein\.mp4/);

      // Behind the cell's malware scanner every file goes past it before it is kept, with its
      // name and person: a find is refused in plain words and leaves nothing – no file, no
      // version, no bytes; what was not checked is not taken either, and may come again.
      const scanner = await startFakeScanner();
      try {
        await ctx.cleanup();
        ctx = await createTestContext({ config: { dataDir, malwareScanUrl: scanner.url } });
        const sales = await area('Vertrieb');
        await uploaded('A.txt', 'a', { areaId: sales.id });
        await ctx.deps.background?.idle();
        const blobs = async () => (await ctx.deps.storage.list('workspaces/')).sort();
        const before = await blobs();
        const refusal = async (res: Response) => [
          res.status,
          ((await res.json()) as { error: { message: string } }).error.message,
        ];
        const infected = [422, expect.stringContaining('Schadsoftware')];
        expect(await refusal(await upload('Köder & Co.txt', EICAR, { areaId: sales.id }))).toEqual(
          infected,
        );
        expect(scanner.seen.at(-1)).toEqual({
          path: 'Köder & Co.txt',
          person: 'robert@example.org',
          body: EICAR,
        });
        // As the next version of a file, in parts, on a message.
        expect((await upload('A.txt', EICAR, { areaId: sales.id })).status).toBe(422);
        const bad = await ctx.request(`/api${CLOUD_TUS_PATH}`, {
          method: 'POST',
          headers: {
            ...tus,
            'Upload-Length': String(EICAR.length),
            'Upload-Metadata': meta({ workspaceId: ctx.workspaceId, name: 'Groß.zip' }),
          },
        });
        const badAt = bad.headers.get('Location') ?? '';
        await ctx.request(badAt, {
          method: 'PATCH',
          headers: {
            ...tus,
            'Upload-Offset': '0',
            'Content-Type': 'application/offset+octet-stream',
          },
          body: bytes(EICAR),
        });
        expect(
          await refusal(await ctx.request(`${badAt}/finish`, { method: 'POST', headers: tus })),
        ).toEqual(infected);
        expect((await readdir(path.join(dataDir, 'tmp', 'cloud-uploads'))).length).toBe(0);
        const put = (text: string) => {
          const form = new FormData();
          form.append('file', new File([text], 'Anhang.txt', { type: 'text/plain' }));
          return ctx.request(`/api/workspaces/${ctx.workspaceId}/attachments`, {
            method: 'POST',
            body: form,
          });
        };
        expect(await refusal(await put(EICAR))).toEqual(infected);
        expect(await blobs()).toEqual(before);
        expect(names(await list({ area: sales.id }))).toEqual(['A.txt']);

        const clean = await uploaded('Sauber.txt', 'sauber '.repeat(20_000), { areaId: sales.id });
        expect(await (await content(clean.node.id)).text()).toBe('sauber '.repeat(20_000));
        expect(scanner.seen.at(-1)?.body.length).toBe(140_000);
        expect((await put('Hallo')).status).toBe(201);

        scanner.state.broken = true;
        const kept = await blobs();
        expect((await upload('Offen.txt', 'offen', { areaId: sales.id })).status).toBe(503);
        await scanner.close();
        expect((await upload('Offen.txt', 'offen', { areaId: sales.id })).status).toBe(503);
        expect((await put('offen')).status).toBe(503);
        expect(await blobs()).toEqual(kept);
      } finally {
        await scanner.close();
      }
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });
});
