import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { count, eq, sql } from 'drizzle-orm';
import JSZip from 'jszip';
import { createCanvas } from '@napi-rs/canvas';
import {
  MAX_KEPT_KEYS,
  type Author,
  type MailboxCover,
  type MailboxCovers,
  type MePicture,
  type MeResponse,
  type PeoplePictures,
  type WorkspaceRole,
} from '@slider/shared';
import {
  callRecords,
  cloudAreas,
  cloudConnections,
  cloudNodes,
  cloudStars,
  comments,
  decks,
  documentCommentReactions,
  documentComments,
  headCovers,
  mailAccounts,
  mailInsights,
  mailMessages,
  mailThreads,
  cloudAgentFiles,
  cloudAgents,
  media,
  pdfComments,
  pdfMarks,
  readerSignatures,
  revisions,
  showRuns,
  slides,
  slideVersions,
  todoMilestones,
  todoProjects,
  users,
  workspaceInvites,
  workspaceMembers,
  workspaces,
  userKept,
  attachments as attachmentRows,
  userWords,
  workspaceWords,
} from '../src/db/schema';
import { keepAgentMessage, openAgentChat } from '../src/services/agent-chats';
import { deleteDeck, restoreDeck, trashDeck } from '../src/services/decks';
import { blobKeys } from '../src/storage/blob-storage';
import { loadImage } from '../src/import/load-image';
import { aiLimits } from '../src/http/ai-limits';
import {
  createReadyDeck,
  createTestContext,
  pinComment,
  signedInUser,
  type TestContext,
} from './helpers';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext({ instanceAdmin: true });
});
afterEach(() => ctx.cleanup());

async function join(userId: string, workspaceId: string, role: WorkspaceRole) {
  await ctx.deps.db.insert(workspaceMembers).values({ workspaceId, userId, role });
}

async function anna() {
  const person = await signedInUser(ctx, { name: 'Anna Schmidt', email: 'anna@firma.de' });
  await join(person.user.id, ctx.workspaceId, 'member');
  return person;
}

/** A pin comment on the slide, written as the person signed in with `cookie` (else the owner). */
async function comment(deckId: string, slideId: string, body: string, cookie?: string) {
  const { viewer } = (await (await ctx.request('/api/me', { cookie })).json()) as {
    viewer: { author: Author };
  };
  const id = crypto.randomUUID();
  await ctx.deps.db.insert(comments).values({
    id,
    deckId,
    slideId,
    author: viewer.author,
    body,
    anchor: pinComment(slideId, body).anchor,
    source: 'app',
  });
  return id;
}

/** A 50-byte voice recording (or drawing) on `commentId`, recorded by `uploaderId`. */
async function recording(
  deckId: string,
  commentId: string,
  uploaderId: string,
  kind: 'audio' | 'image' = 'audio',
) {
  const id = crypto.randomUUID();
  const storageKey = blobKeys.media(deckId, id, kind === 'audio' ? 'webm' : 'png');
  await ctx.deps.media.put(storageKey, new Uint8Array(50));
  await ctx.deps.db.insert(media).values({
    id,
    deckId,
    commentId,
    ownerId: ctx.ownerId,
    uploaderId,
    kind,
    mimeType: kind === 'audio' ? 'audio/webm' : 'image/png',
    sizeBytes: 50,
    durationMs: kind === 'audio' ? 1000 : 0,
    storageKey,
    sha256: 'x',
  });
  return storageKey;
}

/** A rehearsal on `deckId` saved by `userId`, with a 4-byte recording. */
async function rehearsal(deckId: string, userId: string) {
  const id = crypto.randomUUID();
  const recordingKey = `decks/${deckId}/runs/${id}.webm`;
  await ctx.deps.storage.put(recordingKey, new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]));
  const at = new Date();
  await ctx.deps.db.insert(showRuns).values({
    id,
    deckId,
    at,
    summary: { at: at.toISOString(), total: 1000, rows: [] },
    recordingKey,
    recordedBy: userId,
  });
  return { id, recordingKey };
}

/**
 * A mailbox of `userId` in `workspaceId` with one mail and its attachment kept in storage;
 * `microsoft`: signed in through Microsoft, its refresh token kept (sealed) beside the password.
 */
async function mailbox(userId: string, workspaceId: string, signIn?: 'microsoft') {
  const id = crypto.randomUUID();
  await ctx.deps.db.insert(mailAccounts).values({
    id,
    workspaceId,
    userId,
    address: 'anna@firma.de',
    name: 'Anna Schmidt',
    imapHost: 'imap.firma.de',
    imapPort: 993,
    imapSecure: true,
    smtpHost: 'smtp.firma.de',
    smtpPort: 465,
    smtpSecure: true,
    username: 'anna-login',
    password: 'postfach-geheim',
    ...(signIn ? { auth: signIn, refreshToken: 'ms-refresh-geheim' } : {}),
    folders: [{ key: 'Kunden', path: 'Kunden', name: 'Kunden', role: null }],
  });
  const threadId = crypto.randomUUID();
  await ctx.deps.db.insert(mailThreads).values({
    id: threadId,
    accountId: id,
    subject: 'Angebot',
    lastAt: new Date(),
    context: {
      summary: 'Ein Kunde schickt ein Angebot.',
      kind: 'Angebot',
      verdict: 'ok',
      warning: null,
      todo: null,
      needsInfo: false,
      facts: [],
      links: [],
      documents: [],
      filing: [],
    },
  });
  const key = `mail/${id}/${crypto.randomUUID()}`;
  await ctx.deps.storage.put(key, new TextEncoder().encode('PDF'));
  const picture = `mail/${id}/${crypto.randomUUID()}`;
  await ctx.deps.storage.put(picture, new TextEncoder().encode('PNG'));
  await ctx.deps.db.insert(mailMessages).values({
    id: crypto.randomUUID(),
    accountId: id,
    threadId,
    folder: 'inbox',
    folders: ['inbox', 'Kunden'],
    uid: 1,
    messageId: `<${id}@firma.de>`,
    from: { name: 'Kunde', address: 'kunde@extern.de' },
    to: [{ name: 'Anna Schmidt', address: 'anna@firma.de' }],
    cc: [],
    subject: 'Angebot',
    text: 'Anbei das Angebot.',
    attachments: [{ id: 'a1', name: 'Angebot.pdf', type: 'application/pdf', size: 3, key }],
    html: '<p>Anbei das Angebot.</p><img src="cid:logo">',
    inlineImages: [{ id: 'i1', cid: 'logo', type: 'image/png', size: 3, key: picture }],
    sentAt: new Date(),
  });
  // The AI panel's bullets for it (kept 14 days): in the export with their conversation.
  await ctx.deps.db.insert(mailInsights).values({
    threadId,
    userId,
    version: '1:x',
    payload: { bullets: ['Angebot kommt'], organisations: [] },
  });
  return id;
}

const rowCount = async (query: Promise<{ count: number }[]>) => (await query)[0]?.count ?? 0;

describe('data export (BER-145)', () => {
  it('zips profile, own and taken-over decks with their files, own comments and recordings – no secrets; uploads passed on with a removal stay out', async () => {
    const person = await anna();
    let plannedFile: string;
    await ctx.deps.db.update(users).set({ callVoice: 'paul' }).where(eq(users.id, person.user.id));
    // „Dateiendungen zeigen“ is the account's: off until switched on, then on wherever one signs in.
    const meNow = async () =>
      ((await (await ctx.request('/api/me', { cookie: person.cookie })).json()) as MeResponse).user;
    expect((await meNow())?.showExtensions).toBe(false);
    expect(
      (
        await ctx.request('/api/me', {
          method: 'PATCH',
          json: { showExtensions: true },
          cookie: person.cookie,
        })
      ).status,
    ).toBe(200);
    expect((await meNow())?.showExtensions).toBe(true);
    // „Begleiter“: „Automatisch“ until changed, only its three ways.
    expect((await meNow())?.companion).toBe('auto');
    const companion = (mode: string) =>
      ctx.request('/api/me', { method: 'PATCH', json: { companion: mode }, cookie: person.cookie });
    expect((await companion('immer')).status).toBe(400);
    expect((await companion('ask')).status).toBe(200);
    expect((await meNow())?.companion).toBe('ask');
    // Kept the same on each device: only known keys, each its shape.
    const kept = (key: string, value?: unknown) =>
      ctx.request(`/api/me/kept/${key}`, {
        method: value === undefined ? 'GET' : 'PUT',
        ...(value === undefined ? {} : { json: { value } }),
        cookie: person.cookie,
      });
    expect(await (await kept('mail-agents')).json()).toEqual({ value: null });
    expect((await kept('mail-agents', { t1: 'a1' })).status).toBe(200);
    expect(await (await kept('mail-agents')).json()).toEqual({ value: { t1: 'a1' } });
    expect((await kept('mail-agents', ['a1'])).status).toBe(400);
    expect((await kept(`hidden-calendars:${ctx.workspaceId}`, ['c1', 'c2'])).status).toBe(200);
    // The side bar's places (right click › „Anpassen“), in order, on or off.
    const places = [
      { id: 'contacts', shown: true },
      { id: 'mail', shown: false },
    ];
    expect((await kept('side-bar-places:cloud', places)).status).toBe(200);
    expect(await (await kept('side-bar-places:cloud')).json()).toEqual({ value: places });
    expect((await kept('side-bar-places:cloud', [{ id: 'mail' }])).status).toBe(400);
    expect((await kept('side-bar-places:mail', places)).status).toBe(404);
    // Its profiles beside the first („Schnellwechsel“): two at most, each named.
    const profile = (id: string, name = 'Fokus') => ({ id, name, places });
    const profiles = { first: 'Alles', more: [profile('a'), profile('b')] };
    expect((await kept('side-bar-profiles:cloud', profiles)).status).toBe(200);
    expect(await (await kept('side-bar-profiles:cloud')).json()).toEqual({ value: profiles });
    for (const more of [[...profiles.more, profile('c')], [profile('a', ' ')]])
      expect((await kept('side-bar-profiles:cloud', { more })).status).toBe(400);
    // One's order of an area's views (`AreaViews`): view keys, the same in every area.
    expect((await kept('area-views', ['todos', 'home', 'chat'])).status).toBe(200);
    expect(await (await kept('area-views')).json()).toEqual({ value: ['todos', 'home', 'chat'] });
    expect((await kept('area-views', [{ id: 'todos' }])).status).toBe(400);
    expect((await kept('theme', 'dark')).status).toBe(404);
    // At most MAX_KEPT_KEYS keys an account: a new one past it is refused, a kept one still changes.
    const filler = Array.from({ length: MAX_KEPT_KEYS - 2 }, (_, i) => ({
      userId: person.user.id,
      key: `hidden-calendars:filler-${i}`,
      value: [],
    }));
    await ctx.deps.db.insert(userKept).values(filler);
    expect((await kept('hidden-calendars:one-more', ['c1'])).status).toBe(400);
    expect((await kept(`hidden-calendars:${ctx.workspaceId}`, ['c1', 'c2'])).status).toBe(200);
    await ctx.deps.db.delete(userKept).where(sql`${userKept.key} like 'hidden-calendars:filler-%'`);
    expect((await kept('theme')).status).toBe(404);
    // „Installationen“: other Eigen Offices by origin – https, or http on this machine only.
    const installations = ['https://office.firma.de', 'http://localhost:5173'];
    expect((await kept('installations', installations)).status).toBe(200);
    expect(await (await kept('installations')).json()).toEqual({ value: installations });
    expect((await kept('installations', ['http://office.firma.de'])).status).toBe(400);
    expect((await kept('installations', ['https://office.firma.de/pfad'])).status).toBe(400);
    expect((await kept('installations', ['javascript:alert(1)'])).status).toBe(400);
    const own = await createReadyDeck(ctx, { title: 'Annas Deck' });
    const fileKey = blobKeys.deckFile(own.deckId, own.revisionId, 'odp');
    await ctx.deps.storage.put(fileKey, new TextEncoder().encode('ODP'));
    await ctx.deps.db.update(revisions).set({ fileKey }).where(eq(revisions.id, own.revisionId));
    await ctx.deps.db
      .update(decks)
      .set({ ownerId: person.user.id })
      .where(eq(decks.id, own.deckId));
    // A linked deck taken over: the workspace decides, not the source.
    const inherited = await createReadyDeck(ctx, { title: 'Geerbt' });
    const inheritedKey = blobKeys.deckFile(inherited.deckId, inherited.revisionId, 'odp');
    await ctx.deps.storage.put(inheritedKey, new TextEncoder().encode('Geerbt'));
    await ctx.deps.db
      .update(revisions)
      .set({ fileKey: inheritedKey })
      .where(eq(revisions.id, inherited.revisionId));
    await ctx.deps.db
      .update(decks)
      .set({
        ownerId: person.user.id,
        linkedById: ctx.ownerId,
        source: 'sharepoint',
        sourceRef: `drives/b!lib/items/${inherited.deckId}`,
        // Linked before links with credentials were refused: they stay stored, never shown.
        sourceUrl: 'https://anna:geheim@firma.sharepoint.com/Geerbt',
      })
      .where(eq(decks.id, inherited.deckId));
    const other = await createReadyDeck(ctx, { title: 'Roberts Deck' });
    const commentId = await comment(
      other.deckId,
      other.slideIds[0] ?? '',
      'Folie 1 ist zu voll.',
      person.cookie,
    );
    await recording(other.deckId, commentId, person.user.id);
    await ctx.deps.db
      .update(media)
      .set({ transcript: 'Die Folie ist zu voll.', transcriptStatus: 'done' })
      .where(eq(media.commentId, commentId));
    await rehearsal(other.deckId, person.user.id);
    await rehearsal(other.deckId, ctx.ownerId);
    await comment(other.deckId, other.slideIds[0] ?? '', 'Von Robert');
    await ctx.deps.db.insert(workspaceInvites).values({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      email: 'Anna@Firma.de',
      role: 'member',
      tokenHash: crypto.randomUUID(),
      createdBy: ctx.ownerId,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const box = await mailbox(person.user.id, ctx.workspaceId, 'microsoft');
    // The chats: her message and Robert's answer in their direct conversation.
    const direct = (await (
      await ctx.request(`/api/workspaces/${ctx.workspaceId}/chat/direct`, {
        method: 'POST',
        json: { userId: person.user.id },
      })
    ).json()) as { id: string };
    for (const [text, cookie] of [
      ['Hast du die Folien?', person.cookie],
      ['Ja, gleich.', undefined],
    ] as const) {
      const sent = await ctx.request(`/api/chat/channels/${direct.id}/messages`, {
        method: 'POST',
        json: { text },
        cookie,
      });
      expect(sent.status).toBe(201);
    }
    // She pinned the conversation at the top of her chats; Robert's pin of it is his.
    for (const cookie of [person.cookie, undefined]) {
      const pinned = await ctx.request('/api/chat/pins', {
        method: 'POST',
        json: { kind: 'channel', id: direct.id, pinned: true },
        cookie,
      });
      expect(pinned.status).toBe(200);
    }
    // Her draft in the conversation and Robert's there: only hers goes along, as she wrote it.
    for (const [text, cookie] of [
      ['Und die Zahlen …', person.cookie],
      ['Roberts Entwurf', undefined],
    ] as const) {
      const kept = await ctx.request(`/api/workspaces/${ctx.workspaceId}/drafts/${direct.id}`, {
        method: 'PUT',
        json: {
          text,
          // Words with fonts and colours (a mail's) kept beside the plain ones, as written.
          html: cookie ? null : '<p style="color: #ff0000">Roberts Entwurf</p>',
          target: { kind: 'conversation' },
          at: new Date().toISOString(),
        },
        cookie,
      });
      expect(kept.status).toBe(200);
      expect(((await kept.json()) as { html: string | null }).html).toBe(
        cookie ? null : '<p style="color: #ff0000">Roberts Entwurf</p>',
      );
    }
    // Her message planned for later, with a file: in the archive; gone with her when she leaves.
    {
      const form = new FormData();
      form.append('file', new File(['Plan'], 'Plan.txt', { type: 'text/plain' }));
      const up = await ctx.request(`/api/workspaces/${ctx.workspaceId}/attachments`, {
        method: 'POST',
        body: form,
        cookie: person.cookie,
      });
      plannedFile = ((await up.json()) as { id: string }).id;
      const planned = await ctx.request(`/api/chat/channels/${direct.id}/scheduled`, {
        method: 'POST',
        json: {
          text: 'Morgen früh',
          attachments: [plannedFile],
          sendAt: new Date(ctx.deps.clock.now().getTime() + 86_400_000).toISOString(),
        },
        cookie: person.cookie,
      });
      expect(planned.status).toBe(201);
    }
    // Writer and Reader: her comments, a reaction, what she and Robert filled in, her signature.
    const [documentId, pdfId] = [crypto.randomUUID(), crypto.randomUUID()];
    await ctx.deps.db.insert(cloudNodes).values([
      { id: documentId, workspaceId: ctx.workspaceId, kind: 'file', name: 'Bericht.odt' },
      { id: pdfId, workspaceId: ctx.workspaceId, kind: 'file', name: 'Vertrag.pdf' },
    ]);
    const writerComment = crypto.randomUUID();
    await ctx.deps.db.insert(documentComments).values({
      id: writerComment,
      documentId,
      authorId: person.user.id,
      body: 'Absatz 2 kürzen.',
    });
    await ctx.deps.db.insert(documentCommentReactions).values({
      commentId: writerComment,
      userId: person.user.id,
      author: { id: person.user.id, name: 'Anna Schmidt', type: 'owner', color: 'blue' },
      kind: 'up',
    });
    await ctx.deps.db.insert(pdfComments).values({
      id: crypto.randomUUID(),
      pdfId,
      authorId: person.user.id,
      body: 'Seite 3 fehlt.',
    });
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    await ctx.deps.db.insert(pdfMarks).values([
      {
        pdfId,
        id: 'sig-1',
        authorId: person.user.id,
        body: { kind: 'signature', page: 0, rect: { x: 0, y: 0, w: 0.2, h: 0.1 }, image: png },
      },
      {
        pdfId,
        id: 'field:Ort',
        authorId: ctx.ownerId,
        body: { kind: 'field', page: 0, name: 'Ort', value: 'Berlin' },
      },
    ]);
    await ctx.deps.db.insert(cloudStars).values({ userId: person.user.id, nodeId: pdfId });
    await ctx.deps.db.insert(cloudConnections).values({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      userId: person.user.id,
      name: 'Linear',
      url: 'https://mcp.linear.app/mcp',
      auth: {
        token: 'geheim-token',
        tokens: { access_token: 'geheim-at' },
        discovery: {
          authorizationServerUrl: 'https://mcp.linear.app',
          authorizationServerMetadata: { revocation_endpoint: 'https://mcp.linear.app/revoke' },
        },
      },
      state: 'connected',
      tools: [],
    });
    // An API's key goes in a header of its own: its kind is exported, the key never.
    await ctx.deps.db.insert(cloudConnections).values({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      userId: person.user.id,
      name: 'Personio',
      url: 'https://api.personio.test/v1',
      kind: 'api',
      api: { auth: 'header', header: 'X-Api-Key', about: 'Urlaube' },
      auth: { token: 'api-geheim' },
      state: 'connected',
      tools: [],
    });
    await ctx.deps.db.insert(readerSignatures).values({
      id: crypto.randomUUID(),
      userId: person.user.id,
      image: png,
      width: 10,
      height: 5,
    });
    const agentId = crypto.randomUUID();
    await ctx.deps.db.insert(cloudAgents).values({
      id: agentId,
      workspaceId: ctx.workspaceId,
      userId: person.user.id,
      title: 'Schreib einen Bericht',
    });
    const chatOf = (agent: string, userId: string) =>
      openAgentChat(
        ctx.deps.db,
        { id: agent, workspaceId: ctx.workspaceId },
        { id: agent, userId, at: ctx.deps.clock.now() },
      );
    const tell = (
      chat: Awaited<ReturnType<typeof chatOf>>,
      userId: string | null,
      text: string,
      byAgent = false,
    ) => keepAgentMessage(ctx.deps.db, chat, ctx.deps.clock.now(), { userId, text, byAgent });
    // From before agents were shared, her own message had nobody: hers.
    const hersChat = await chatOf(agentId, person.user.id);
    await tell(hersChat, null, 'Schreib einen Bericht');
    // Robert wrote to her agent too; she wrote to his.
    await tell(hersChat, ctx.ownerId, 'Mit Zahlen bitte');
    const robertsAgent = crypto.randomUUID();
    await ctx.deps.db.insert(cloudAgents).values({
      id: robertsAgent,
      workspaceId: ctx.workspaceId,
      userId: ctx.ownerId,
      title: 'Roberts Agent',
    });
    const robertsChat = await chatOf(robertsAgent, ctx.ownerId);
    await tell(robertsChat, ctx.ownerId, 'Von Robert an seinen');
    await tell(robertsChat, person.user.id, 'Von Anna an Roberts');
    await ctx.deps.db.insert(cloudAgentFiles).values({
      id: crypto.randomUUID(),
      agentId,
      kind: 'new',
      name: 'Bericht.md',
      content: '# Bericht',
    });
    // Her agent of an area she no longer sees: only what she wrote to it.
    const board = crypto.randomUUID();
    await ctx.deps.db.insert(cloudAreas).values({
      id: board,
      workspaceId: ctx.workspaceId,
      name: 'Vorstand',
      color: 'violet',
      visibility: 'members',
      createdBy: ctx.ownerId,
    });
    const areaAgent = crypto.randomUUID();
    await ctx.deps.db.insert(cloudAgents).values({
      id: areaAgent,
      workspaceId: ctx.workspaceId,
      userId: person.user.id,
      areaId: board,
      shared: true,
      title: 'Agent',
    });
    const areaChat = await chatOf(areaAgent, person.user.id);
    await tell(areaChat, person.user.id, 'Meins im Bereich');
    await tell(areaChat, ctx.ownerId, 'Von Robert im Bereich');
    await tell(areaChat, null, 'Antwort im Bereich', true);
    // Her private one there stays hers in full.
    const privateThere = crypto.randomUUID();
    await ctx.deps.db.insert(cloudAgents).values({
      id: privateThere,
      workspaceId: ctx.workspaceId,
      userId: person.user.id,
      areaId: board,
      title: 'Privat',
    });
    const privateChat = await chatOf(privateThere, person.user.id);
    await tell(privateChat, person.user.id, 'Nur für mich');
    await tell(privateChat, null, 'Gern', true);
    await ctx.deps.db.insert(cloudAgentFiles).values({
      id: crypto.randomUUID(),
      agentId: areaAgent,
      kind: 'new',
      name: 'Vorstand.md',
      content: '# Vorstand',
    });
    // Own spelling words (from before): the account's go into the export, the workspace's stay there.
    await ctx.deps.db.insert(userWords).values({ userId: person.user.id, word: 'Slider-Deck' });
    await ctx.deps.db
      .insert(workspaceWords)
      .values({ workspaceId: ctx.workspaceId, word: 'Umsatzziel', addedById: person.user.id });

    // A call with Robert in their direct conversation, written down, with its notes.
    const turn = (userId: string, name: string, text: string) => ({
      userId,
      name,
      text,
      at: new Date().toISOString(),
    });
    await ctx.deps.db.insert(callRecords).values({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      channelId: direct.id,
      kind: 'direct',
      title: '',
      startedBy: person.user.id,
      personIds: [person.user.id, ctx.ownerId],
      people: [
        { id: person.user.id, name: 'Anna Schmidt', type: 'owner', color: 'blue' },
        { id: ctx.ownerId, name: 'Robert', type: 'owner', color: 'red' },
      ],
      lines: [
        turn(person.user.id, 'Anna Schmidt', 'Machen wir Freitag.'),
        turn(ctx.ownerId, 'Robert', 'Passt mir.'),
      ],
      orders: [],
      notes: { summary: 'Termin Freitag.', decisions: [], todos: [], open: [], links: [] },
      notesState: 'done',
      startedAt: new Date(),
      endedAt: new Date(),
    });

    const res = await ctx.request('/api/me/export', { cookie: person.cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toMatch(
      /attachment; filename="eigen-office-daten-/,
    );

    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const read = async (name: string) => JSON.parse((await zip.file(name)?.async('string')) ?? '');
    const account = await read('konto.json');
    // Their own files in Cloud are listed (none here); a second archive at once is refused.
    expect(await read('dateien.json')).toEqual([]);
    expect(
      (
        await Promise.all([
          ctx.request('/api/me/export', { cookie: person.cookie }),
          ctx.request('/api/me/export', { cookie: person.cookie }),
        ])
      )
        .map((each) => each.status)
        .sort(),
    ).toEqual([200, 429]);
    expect(await read('gemerkt.json')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'mail-agents', value: { t1: 'a1' } }),
        expect.objectContaining({
          key: `hidden-calendars:${ctx.workspaceId}`,
          value: ['c1', 'c2'],
        }),
      ]),
    );
    expect(await read('woerterbuch.json')).toEqual([
      { word: 'Slider-Deck', createdAt: expect.any(String) },
    ]);
    expect(account.profile).toMatchObject({
      name: 'Anna Schmidt',
      email: 'anna@firma.de',
      callVoice: 'paul',
      showExtensions: true,
      companion: 'ask',
    });
    expect(account.workspaces).toEqual([
      expect.objectContaining({ id: ctx.workspaceId, role: 'member' }),
    ]);
    expect(account.sessions).toHaveLength(1);
    expect(account.profile.lastActiveAt).toEqual(expect.any(String));
    // Both made in the same moment: in either order.
    expect(account.cloudConnections).toHaveLength(2);
    expect(account.cloudConnections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Linear',
          kind: 'mcp',
          url: 'https://mcp.linear.app/mcp',
          state: 'connected',
        }),
        expect.objectContaining({
          name: 'Personio',
          kind: 'api',
          api: { auth: 'header', header: 'X-Api-Key', spec: null, about: 'Urlaube' },
        }),
      ]),
    );
    expect(account.cloudStarred).toEqual([
      expect.objectContaining({ id: pdfId, name: 'Vertrag.pdf' }),
    ]);
    expect(account.chatConversations).toEqual([
      expect.objectContaining({ id: direct.id, kind: 'direct' }),
    ]);
    expect(account.chatPinned).toEqual([
      { conversationId: direct.id, agentId: null, mailThreadId: null, at: expect.any(String) },
    ]);
    expect(account.workspaceWords).toEqual([expect.objectContaining({ word: 'Umsatzziel' })]);
    // Material went (2026-11-30): no files of it in the export.
    for (const gone of ['fragen.json', 'material.json', 'ki-chats.json'])
      expect(zip.file(gone)).toBeNull();
    expect(await read('agenten.json')).toEqual([
      expect.objectContaining({
        title: 'Schreib einen Bericht',
        messages: [
          expect.objectContaining({ role: 'du', text: 'Schreib einen Bericht' }),
          expect.objectContaining({ role: 'andere Person', text: 'Mit Zahlen bitte' }),
        ],
        files: [expect.objectContaining({ name: 'Bericht.md', kind: 'new', content: '# Bericht' })],
      }),
      expect.objectContaining({
        id: areaAgent,
        areaLeft: true,
        messages: [expect.objectContaining({ role: 'du', text: 'Meins im Bereich' })],
        files: [],
      }),
      expect.objectContaining({
        id: privateThere,
        messages: [
          expect.objectContaining({ role: 'du', text: 'Nur für mich' }),
          expect.objectContaining({ role: 'KI', text: 'Gern' }),
        ],
      }),
      expect.objectContaining({
        title: 'Roberts Agent',
        messages: [expect.objectContaining({ role: 'du', text: 'Von Anna an Roberts' })],
      }),
    ]);
    const deckList = (await read('praesentationen.json')) as {
      title: string;
      file: string;
      sourceUrl?: string;
    }[];
    expect(deckList.map((deck) => deck.title).sort()).toEqual(['Annas Deck', 'Geerbt']);
    const ownEntry = deckList.find((deck) => deck.title === 'Annas Deck')!;
    expect(await zip.file(ownEntry.file)?.async('string')).toBe('ODP');
    const inheritedEntry = deckList.find((deck) => deck.title === 'Geerbt')!;
    expect(inheritedEntry.sourceUrl).toBe('https://firma.sharepoint.com/Geerbt');
    expect(await zip.file(inheritedEntry.file)?.async('string')).toBe('Geerbt');
    const written = await read('kommentare.json');
    expect(written.map((c: { body: string }) => c.body)).toEqual(['Folie 1 ist zu voll.']);
    const recordings = await read('aufnahmen.json');
    // Her comment's recording and her rehearsal – not Robert's.
    expect(recordings.map((r: { kind: string }) => r.kind)).toEqual(['audio', 'rehearsal']);
    expect(recordings[0].transcript).toBe('Die Folie ist zu voll.');
    for (const each of recordings) expect(zip.file(each.file)).not.toBeNull();
    expect(await read('nachrichten.json')).toEqual([
      expect.objectContaining({
        conversation: expect.objectContaining({ id: direct.id, kind: 'direct' }),
        text: 'Hast du die Folien?',
      }),
    ]);
    expect(await read('entwuerfe.json')).toEqual([
      expect.objectContaining({
        workspaceId: ctx.workspaceId,
        key: direct.id,
        kind: 'conversation',
        text: 'Und die Zahlen …',
      }),
    ]);
    expect(await read('geplant.json')).toEqual([
      expect.objectContaining({
        conversationId: direct.id,
        text: 'Morgen früh',
        attachments: ['Plan.txt'],
        state: 'waiting',
      }),
    ]);
    // Her calls: her words, not Robert's, and the notes.
    expect(await read('anrufe.json')).toEqual([
      expect.objectContaining({
        said: [expect.objectContaining({ text: 'Machen wir Freitag.' })],
        notes: expect.objectContaining({ summary: 'Termin Freitag.' }),
      }),
    ]);
    const documents = await read('dokumente.json');
    expect(documents.comments.map((c: { body: string }) => c.body)).toEqual([
      'Absatz 2 kürzen.',
      'Seite 3 fehlt.',
    ]);
    expect(documents.reactions).toEqual([expect.objectContaining({ commentId: writerComment })]);
    // Her entry on the PDF, not Robert's; the signature's picture as a file.
    expect(documents.filledIn).toEqual([
      expect.objectContaining({ id: 'sig-1', file: { id: pdfId, name: 'Vertrag.pdf' } }),
    ]);
    for (const file of [documents.filledIn[0].image, documents.signatures[0].file]) {
      expect((await zip.file(file)?.async('uint8array'))?.slice(1, 4)).toEqual(
        new TextEncoder().encode('PNG'),
      );
    }
    // Her mailbox: where she reads and what – never its sign-in (checked with all below).
    const mail = await read('mail.json');
    expect(mail).toEqual([
      expect.objectContaining({
        address: 'anna@firma.de',
        imapServer: 'imap.firma.de',
        signIn: 'microsoft',
        folders: ['Posteingang', 'Später', 'Gesendet', 'Spam', 'Kunden'],
        conversations: [
          expect.objectContaining({
            subject: 'Angebot',
            aiContext: expect.objectContaining({ summary: 'Ein Kunde schickt ein Angebot.' }),
            aiSummary: expect.objectContaining({ bullets: ['Angebot kommt'] }),
            messages: [
              expect.objectContaining({
                text: 'Anbei das Angebot.',
                seen: false,
                // Where it lies, by the names its folders show under.
                folders: ['Posteingang', 'Kunden'],
                attachments: [expect.objectContaining({ name: 'Angebot.pdf' })],
              }),
            ],
          }),
        ],
      }),
    ]);
    const attachment = mail[0].conversations[0].messages[0].attachments[0].file;
    expect(await zip.file(attachment)?.async('string')).toBe('PDF');
    // Its HTML and the pictures it brings itself (`cid:`) come along too.
    const [inline] = mail[0].conversations[0].messages[0].inlineImages;
    expect(mail[0].conversations[0].messages[0].html).toContain('cid:logo');
    expect(inline).toMatchObject({ cid: 'logo', type: 'image/png' });
    expect(await zip.file(inline.file)?.async('string')).toBe('PNG');
    expect(await read('einladungen.json')).toEqual([
      expect.objectContaining({ email: 'Anna@Firma.de', role: 'member' }),
    ]);

    const everything = await Promise.all(
      Object.values(zip.files).map((file) => file.async('string')),
    );
    expect(everything.join('\n')).not.toMatch(
      /token_hash|refreshToken|publicKey|geheim|anna-login/,
    );

    // Removed from the workspace: the upload is the workspace's now (BER-165); her mailbox
    // there stops syncing and goes, attachments and all – the one elsewhere stays. Her
    // connection there goes too, its sign-in handed back to the service.
    const revoked: string[] = [];
    ctx.deps.ssoNetwork!.fetch = async (url, init) => {
      revoked.push(`${String(url)} ${String(init?.body)}`);
      return new Response(null, { status: 200 });
    };
    const elsewhereId = crypto.randomUUID();
    await ctx.deps.db
      .insert(workspaces)
      .values({ id: elsewhereId, name: 'Privat', slug: 'privat' });
    await join(person.user.id, elsewhereId, 'admin');
    const keptBox = await mailbox(person.user.id, elsewhereId);
    // Her own projects and milestones here go with her own to-dos – back again, none show.
    for (const kind of ['todo-projects', 'todo-milestones'])
      expect(
        (
          await ctx.request(`/api/workspaces/${ctx.workspaceId}/${kind}`, {
            method: 'POST',
            json: { name: 'Privatplan' },
            cookie: person.cookie,
          })
        ).status,
      ).toBe(201);
    const removed = await ctx.request(
      `/api/workspaces/${ctx.workspaceId}/members/${person.user.id}`,
      { method: 'DELETE' },
    );
    expect(removed.status).toBe(204);
    expect(
      (
        await ctx.deps.db
          .select({ id: mailAccounts.id })
          .from(mailAccounts)
          .where(eq(mailAccounts.userId, person.user.id))
      ).map((row) => row.id),
    ).toEqual([keptBox]);
    expect(await ctx.deps.storage.list(`mail/${box}/`)).toEqual([]);
    for (const table of [todoProjects, todoMilestones])
      expect(
        await ctx.deps.db.select().from(table).where(eq(table.ownerId, person.user.id)),
      ).toEqual([]);
    expect(await ctx.deps.storage.list(`mail/${keptBox}/`)).toHaveLength(2);
    await ctx.deps.background?.idle();
    expect(revoked).toEqual([
      'https://mcp.linear.app/revoke token=geheim-at&token_type_hint=access_token',
    ]);
    expect(
      await ctx.deps.db
        .select()
        .from(cloudConnections)
        .where(eq(cloudConnections.userId, person.user.id)),
    ).toEqual([]);
    const after = await JSZip.loadAsync(
      await (await ctx.request('/api/me/export', { cookie: person.cookie })).arrayBuffer(),
    );
    const afterList = JSON.parse(
      (await after.file('praesentationen.json')?.async('string')) ?? '',
    ) as { title: string }[];
    expect(afterList.map((deck) => deck.title)).not.toContain('Annas Deck');
    expect(after.file(ownEntry.file)).toBeNull();
    // Her drafts and pins there go with her: nobody could see or delete them any more.
    expect(JSON.parse((await after.file('entwuerfe.json')?.async('string')) ?? '')).toEqual([]);
    expect(JSON.parse((await after.file('geplant.json')?.async('string')) ?? '')).toEqual([]);
    expect(
      await ctx.deps.db.select().from(attachmentRows).where(eq(attachmentRows.id, plannedFile)),
    ).toEqual([]);
    expect(JSON.parse((await after.file('konto.json')?.async('string')) ?? '').chatPinned).toEqual(
      [],
    );
  });
});

describe('own account settings', () => {
  it('renaming renames the comments, an empty name is refused; an own picture is drawn anew and seen by colleagues', async () => {
    const here = await anna();
    // Correcting the own name (BER-145).
    const deck = await createReadyDeck(ctx);
    const commentId = await comment(deck.deckId, deck.slideIds[0] ?? '', 'Hallo', here.cookie);
    const rename = (name: string) =>
      ctx.request('/api/me', { method: 'PATCH', json: { name }, cookie: here.cookie });
    expect((await rename('   ')).status).toBe(400);
    const renamed = await rename('  Anna Becker ');
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as { user: { name: string } }).user.name).toBe('Anna Becker');
    const [row] = await ctx.deps.db.select().from(comments).where(eq(comments.id, commentId));
    expect((row?.author as Author).name).toBe('Anna Becker');

    // An own picture (Konto › Profil): drawn by us as a square JPEG, seen by colleagues only.
    const wide = new Uint8Array(await createCanvas(30, 20).encode('png'));
    const sent = (bytes: Uint8Array, name: string) => {
      const body = new FormData();
      body.append('file', new File([bytes.slice()], name));
      return body;
    };
    const putPicture = (bytes: Uint8Array, name = 'ich.png') =>
      ctx.request('/api/me/picture', {
        method: 'PUT',
        body: sent(bytes, name),
        cookie: here.cookie,
      });
    expect((await putPicture(new TextEncoder().encode('kein Bild'), 'notiz.txt')).status).toBe(400);
    const put = await putPicture(wide);
    expect(put.status).toBe(200);
    const mine = (await put.json()) as MePicture;
    expect(mine).toEqual({ url: expect.stringMatching(/^\/files\/users\/.+\.jpg\?/), ai: false });
    const pictureKey = async () =>
      (
        await ctx.deps.db
          .select({ picture: users.picture })
          .from(users)
          .where(eq(users.id, here.user.id))
      )[0]?.picture ?? null;
    const first = (await pictureKey())!;
    const served = await ctx.request(mine.url!, { cookie: here.cookie });
    expect(served.headers.get('content-type')).toBe('image/jpeg');
    const drawn = await loadImage(new Uint8Array(await served.arrayBuffer()));
    expect([drawn.width, drawn.height]).toEqual([512, 512]);
    const peopleOf = async (cookie?: string) =>
      (await (await ctx.request('/api/people/pictures', { cookie })).json()) as PeoplePictures;
    expect((await peopleOf())[here.user.id]).toBe(mine.url);
    const outsider = await signedInUser(ctx, { name: 'Olaf Berg', email: 'olaf@woanders.de' });
    expect(await peopleOf(outsider.cookie)).toEqual({});
    const exported = await JSZip.loadAsync(
      await (await ctx.request('/api/me/export', { cookie: here.cookie })).arrayBuffer(),
    );
    expect(exported.file('profilbild.jpg')).not.toBeNull();
    // Without an image model that goes after a photo: no „Profibild mit KI“, said so.
    const professional = await ctx.request('/api/me/picture/professional', {
      method: 'POST',
      body: sent(wide, 'foto.png'),
      cookie: here.cookie,
    });
    expect(professional.status).toBe(400);
    expect(JSON.stringify(await professional.json())).toContain('Bildgenerierung');
    // A new picture's file replaces the old one's; deleting goes back to the name's.
    expect((await putPicture(wide)).status).toBe(200);
    expect(await pictureKey()).not.toBe(first);
    expect(await ctx.deps.storage.get(first)).toBeNull();
    const second = (await pictureKey())!;
    expect(
      (await ctx.request('/api/me/picture', { method: 'DELETE', cookie: here.cookie })).status,
    ).toBe(204);
    expect(await (await ctx.request('/api/me/picture', { cookie: here.cookie })).json()).toEqual({
      url: null,
      ai: false,
    });
    expect(await ctx.deps.storage.get(second)).toBeNull();
    expect(await peopleOf()).not.toHaveProperty(here.user.id);
    // A small file claiming more pixels than any phone's photo is not decoded.
    const huge = wide.slice();
    new DataView(huge.buffer).setUint32(16, 8000);
    new DataView(huge.buffer).setUint32(20, 6000);
    const tooBig = await putPicture(huge);
    expect(tooBig.status).toBe(400);
    expect(JSON.stringify(await tooBig.json())).toContain('Megapixel');
    // Each upload or photo for the AI is decoded whole: six a minute per person together (five
    // sent above, the photo among them), then both refused.
    expect((await putPicture(wide)).status).toBe(200);
    expect((await putPicture(wide)).status).toBe(429);
    const photoAgain = await ctx.request('/api/me/picture/professional', {
      method: 'POST',
      body: sent(wide, 'foto.png'),
      cookie: here.cookie,
    });
    expect(photoAgain.status).toBe(429);
    // …without using up the AI's budget, which every other AI feature shares (one photo above).
    const aiLeft = Array.from(
      { length: 19 },
      () => aiLimits(ctx.deps).aiRequests.hit(here.user.id).allowed,
    );
    expect(aiLeft.every(Boolean)).toBe(true);
    // A mailbox's picture over its page's head: drawn by us, at most 1.5 times as tall as wide,
    // its owner's alone; a new one replaces the old one's file, deleting drops it. Another
    // person's: the budget above is Anna's.
    const ben = await signedInUser(ctx, { name: 'Ben Kraus', email: 'ben@firma.de' });
    await join(ben.user.id, ctx.workspaceId, 'member');
    const boxId = await mailbox(ben.user.id, ctx.workspaceId);
    const putCover = async (cookie: string) =>
      ctx.request(`/api/mail/accounts/${boxId}/cover`, {
        method: 'PUT',
        body: sent(new Uint8Array(await createCanvas(40, 400).encode('png')), 'see.png'),
        cookie,
      });
    expect((await putCover(outsider.cookie)).status).toBe(404);
    const cover = (await (await putCover(ben.cookie)).json()) as MailboxCover;
    const coverOf = async () =>
      (await (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/mail/covers`, { cookie: ben.cookie })
      ).json()) as MailboxCovers;
    // An empty canvas is black: the head's words over it light.
    expect(cover.dark).toBe(true);
    expect(await coverOf()).toEqual({ [boxId]: cover });
    // One kept before its tone was measured is measured once on the next list, and kept.
    await ctx.deps.db.update(headCovers).set({
      cover: {
        key: ((await ctx.deps.db.select().from(headCovers))[0]!.cover as { key: string }).key,
      },
    });
    expect(await coverOf()).toEqual({ [boxId]: cover });
    expect((await ctx.deps.db.select().from(headCovers))[0]!.cover).toMatchObject({ dark: true });
    const coverPic = await loadImage(
      new Uint8Array(await (await ctx.request(cover.url, { cookie: ben.cookie })).arrayBuffer()),
    );
    expect([coverPic.width, coverPic.height]).toEqual([40, 60]);
    const again = (await (await putCover(ben.cookie)).json()) as { url: string };
    expect((await ctx.request(cover.url, { cookie: ben.cookie })).status).toBe(404);
    expect(
      (
        await ctx.request(`/api/mail/accounts/${boxId}/cover`, {
          method: 'DELETE',
          cookie: ben.cookie,
        })
      ).status,
    ).toBe(204);
    expect(await coverOf()).toEqual({});
    expect((await ctx.request(again.url, { cookie: ben.cookie })).status).toBe(404);
    // Taken out of the workspace: the picture's row and its file go with the mailbox.
    await putCover(ben.cookie);
    const { key: coverKey } = (await ctx.deps.db.select().from(headCovers))[0]!.cover as {
      key: string;
    };
    expect(await ctx.deps.storage.get(coverKey)).not.toBeNull();
    expect(
      (
        await ctx.request(`/api/workspaces/${ctx.workspaceId}/members/${ben.user.id}`, {
          method: 'DELETE',
        })
      ).status,
    ).toBeLessThan(300);
    expect(await ctx.deps.db.select().from(headCovers)).toEqual([]);
    expect(await ctx.deps.storage.get(coverKey)).toBeNull();
  });
});

describe('deleting a deck (BER-143)', () => {
  it('leaves no rows and no files of it behind', async () => {
    const deck = await createReadyDeck(ctx);
    const fileKey = blobKeys.deckFile(deck.deckId, deck.revisionId, 'odp');
    await ctx.deps.storage.put(fileKey, new TextEncoder().encode('ODP'));
    await ctx.deps.db.update(revisions).set({ fileKey }).where(eq(revisions.id, deck.revisionId));
    const commentId = await comment(deck.deckId, deck.slideIds[0] ?? '', 'Weg damit');
    await comment(deck.deckId, deck.slideIds[1] ?? '', 'Und damit');
    await recording(deck.deckId, commentId, ctx.ownerId);

    // „Löschen“ puts it into the trash, yet whole – and back as it was when restored. Only out of
    // the trash it is gone.
    const deletedAt = async () =>
      (
        await ctx.deps.db
          .select({ at: decks.deletedAt })
          .from(decks)
          .where(eq(decks.id, deck.deckId))
      )[0]?.at ?? null;
    await trashDeck(ctx.deps, deck.deckId, ctx.ownerId);
    expect(await deletedAt()).not.toBeNull();
    await restoreDeck(ctx.deps, deck.deckId);
    expect(await deletedAt()).toBeNull();
    await trashDeck(ctx.deps, deck.deckId, ctx.ownerId);
    expect(await deleteDeck(ctx.deps, deck.deckId)).toBe(true);

    const { db } = ctx.deps;
    for (const [name, rows] of [
      ['decks', db.select({ count: count() }).from(decks).where(eq(decks.id, deck.deckId))],
      [
        'revisions',
        db.select({ count: count() }).from(revisions).where(eq(revisions.deckId, deck.deckId)),
      ],
      ['slides', db.select({ count: count() }).from(slides).where(eq(slides.deckId, deck.deckId))],
      [
        'slide_versions',
        db
          .select({ count: count() })
          .from(slideVersions)
          .where(eq(slideVersions.revisionId, deck.revisionId)),
      ],
      [
        'comments',
        db.select({ count: count() }).from(comments).where(eq(comments.deckId, deck.deckId)),
      ],
      ['media', db.select({ count: count() }).from(media).where(eq(media.deckId, deck.deckId))],
    ] as const) {
      expect([name, await rowCount(rows)]).toEqual([name, 0]);
    }
    expect(await ctx.deps.storage.list(blobKeys.deckPrefix(deck.deckId))).toEqual([]);
    expect(await ctx.deps.media.list(blobKeys.deckPrefix(deck.deckId))).toEqual([]);
  });
});
