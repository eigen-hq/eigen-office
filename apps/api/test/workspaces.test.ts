import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  workspaceMemberSchema,
  workspacePersonSchema,
  workspaceSchema,
  workspaceUsageDetailsSchema,
  type MeResponse,
  type WorkspaceRole,
} from '@slider/shared';
import {
  blobDeletions,
  cloudAreaMembers,
  cloudAreas,
  cloudConnections,
  decks,
  workspaceMembers,
} from '../src/db/schema';
import { createReadyDeck, createTestContext, signedInUser, type TestContext } from './helpers';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestContext();
});
afterEach(() => ctx.cleanup());

const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

/** A signed-in person with `role` in the dev owner's workspace. */
async function member(name: string, role: WorkspaceRole) {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person;
}

describe('workspaces', () => {
  it('the dev owner has "Mein Workspace", the installation\'s one; none is founded here', async () => {
    const me = (await (await ctx.request('/api/me')).json()) as MeResponse;
    expect(me.workspaces).toEqual([
      expect.objectContaining({ id: ctx.workspaceId, name: 'Mein Workspace', role: 'admin' }),
    ]);
    // An installation is one organisation with one workspace (the user, 2026-12-15): the
    // platform's company workspace – none noted yet here.
    expect(me.limits).toEqual({ companyWorkspace: null });
    expect(
      (await ctx.request('/api/workspaces', { method: 'POST', json: { name: 'Privat' } })).status,
    ).toBe(404);
    // „Nutzung“: plain numbers, no plan, no limit.
    const usageUrl = `/api/workspaces/${ctx.workspaceId}/usage`;
    const usage = await (await ctx.request(usageUrl)).json();
    expect(workspaceUsageDetailsSchema.strict().parse(usage)).toEqual({
      workspaceId: ctx.workspaceId,
      usage: { members: 1, decks: 0, storageBytes: 0 },
      storage: { images: 0, videos: 0, audio: 0, originals: 0, slideImages: 0, other: 0, files: 0 },
    });
    expect(Object.keys((usage as { usage: object }).usage)).toEqual([
      'members',
      'decks',
      'storageBytes',
    ]);
    const ben = await signedInUser(ctx, { name: 'Ben', email: 'ben@firma.de' });
    expect((await ctx.request(usageUrl, { cookie: ben.cookie })).status).toBe(404);
  });

  it('admins rename, set the logo and delete (with decks and files); others may not, outsiders see nothing', async () => {
    const admin = await member('Ada', 'admin');
    const reviewer = await member('Rita', 'reviewer');
    const outsider = await signedInUser(ctx, { name: 'Otto', email: 'otto@example.com' });
    const path = `/api/workspaces/${ctx.workspaceId}`;

    expect((await ctx.request(path, { cookie: outsider.cookie })).status).toBe(404);
    expect(
      (await ctx.request(path, { method: 'PATCH', json: { name: 'X' }, cookie: reviewer.cookie }))
        .status,
    ).toBe(403);
    const renamed = await ctx.request(path, {
      method: 'PATCH',
      json: { name: 'Marketing' },
      cookie: admin.cookie,
    });
    expect(workspaceSchema.parse(await renamed.json())).toMatchObject({
      name: 'Marketing',
      role: 'admin',
      memberCount: 3,
      agentAvatars: 'flowers',
    });

    // How the agents look: admins only, one of the styles offered; everyone sees the choice.
    const looks = `${path}/agent-avatars`;
    const setLooks = (style: string, cookie: string) =>
      ctx.request(looks, { method: 'PUT', json: { style }, cookie });
    const mia = await member('Mia', 'member');
    expect((await setLooks('cameo', mia.cookie)).status).toBe(403);
    expect((await setLooks('cameo', reviewer.cookie)).status).toBe(403);
    expect((await setLooks('cameo', outsider.cookie)).status).toBe(404);
    expect((await setLooks('pixel-art', admin.cookie)).status).toBe(400);
    const cameo = await setLooks('cameo', admin.cookie);
    expect(workspaceSchema.parse(await cameo.json()).agentAvatars).toBe('cameo');
    expect(
      workspaceSchema.parse(await (await ctx.request(path, { cookie: mia.cookie })).json())
        .agentAvatars,
    ).toBe('cameo');

    const logoPath = `/api/workspaces/${ctx.workspaceId}/logo`;
    const put = (bytes: number[], cookie?: string) => {
      const form = new FormData();
      form.append('file', new File([new Uint8Array(bytes)], 'logo.png'));
      return ctx.request(logoPath, { method: 'PUT', body: form, cookie });
    };
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const keyOf = (url: string | null) => url?.replace(/^\/files\/|\?.*$/g, '') ?? '';

    expect((await put(png, reviewer.cookie)).status).toBe(403);
    expect((await put([0x3c, 0x73, 0x76, 0x67], admin.cookie)).status).toBe(400);

    const first = workspaceSchema.parse(await (await put(png, admin.cookie)).json());
    expect(first.logoUrl).toMatch(/^\/files\/workspaces\/.+\/logo-.+\.png\?exp=\d+&sig=/);
    expect(await ctx.deps.storage.get(keyOf(first.logoUrl))).not.toBeNull();

    const second = workspaceSchema.parse(await (await put(png, admin.cookie)).json());
    expect(second.logoUrl).not.toBe(first.logoUrl);
    expect(await ctx.deps.storage.get(keyOf(first.logoUrl))).toBeNull();

    expect(
      (await ctx.request(logoPath, { method: 'DELETE', cookie: reviewer.cookie })).status,
    ).toBe(403);
    const removed = await ctx.request(logoPath, { method: 'DELETE', cookie: admin.cookie });
    expect(workspaceSchema.parse(await removed.json()).logoUrl).toBeNull();
    expect(await ctx.deps.storage.get(keyOf(second.logoUrl))).toBeNull();

    // The store failing to delete the old file doesn't fail the switch: it is retried later.
    const third = workspaceSchema.parse(await (await put(png, admin.cookie)).json());
    const storage = ctx.deps.storage;
    const remove = storage.delete.bind(storage);
    storage.delete = () => Promise.reject(new Error('storage down'));
    const fourth = await put(png, admin.cookie);
    storage.delete = remove;
    expect(fourth.status).toBe(200);
    expect(await ctx.deps.db.select().from(blobDeletions)).toEqual([
      expect.objectContaining({ store: 'storage', key: keyOf(third.logoUrl), prefix: false }),
    ]);

    const { deckId, imageKeys } = await createReadyDeck(ctx);
    // A connection in Cloud signed in there: its sign-in is handed back to the service.
    await ctx.deps.db.insert(cloudConnections).values({
      id: crypto.randomUUID(),
      workspaceId: ctx.workspaceId,
      userId: reviewer.user.id,
      name: 'Linear',
      url: 'https://mcp.linear.app/mcp',
      auth: {
        client: { client_id: 'slider-client' },
        tokens: { access_token: 'at-rita' },
        discovery: {
          authorizationServerUrl: 'https://mcp.linear.app',
          authorizationServerMetadata: { revocation_endpoint: 'https://mcp.linear.app/revoke' },
        },
      },
      state: 'connected',
      tools: [],
    });
    const revoked: string[] = [];
    ctx.deps.ssoNetwork!.fetch = async (url, init) => {
      revoked.push(`${String(url)} ${String(init?.body)}`);
      return new Response(null, { status: 200 });
    };
    expect((await ctx.request(path, { method: 'DELETE', cookie: reviewer.cookie })).status).toBe(
      403,
    );
    // Any admin may delete it, not only its creator.
    expect((await ctx.request(path, { method: 'DELETE', cookie: admin.cookie })).status).toBe(204);
    expect(await ctx.deps.db.select().from(decks).where(eq(decks.id, deckId))).toEqual([]);
    expect(revoked).toEqual([
      'https://mcp.linear.app/revoke token=at-rita&token_type_hint=access_token&client_id=slider-client',
    ]);
    expect(
      await ctx.deps.db
        .select()
        .from(cloudConnections)
        .where(eq(cloudConnections.workspaceId, ctx.workspaceId)),
    ).toEqual([]);
    expect(await ctx.deps.storage.get(imageKeys[0] ?? '')).toBeNull();
    expect((await ctx.request(path)).status).toBe(404);
  });
});

describe('members', () => {
  it('lists members with the creator; admins change every role', async () => {
    const admin = await member('Ada', 'admin');
    const memberA = await member('Mia', 'member');
    const base = `/api/workspaces/${ctx.workspaceId}/members`;
    const setRole = (userId: string, role: WorkspaceRole, cookie?: string) =>
      ctx.request(`${base}/${userId}`, { method: 'PATCH', json: { role }, cookie });

    const list = workspaceMemberSchema
      .array()
      .parse(await (await ctx.request(base, { cookie: memberA.cookie })).json());
    expect(list.map((m) => [m.name, m.role, m.isCreator])).toEqual([
      ['Robert Hofmann', 'admin', true],
      ['Ada', 'admin', false],
      ['Mia', 'member', false],
    ]);

    expect((await setRole(memberA.user.id, 'reviewer', memberA.cookie)).status).toBe(403);
    expect((await setRole(memberA.user.id, 'admin', admin.cookie)).status).toBe(200);
    // Admins may demote other admins, the creator too.
    expect((await setRole(ctx.ownerId, 'member', admin.cookie)).status).toBe(200);
    expect((await setRole(memberA.user.id, 'member', admin.cookie)).status).toBe(200);
    // The last admin cannot step down …
    const last = await setRole(admin.user.id, 'member', admin.cookie);
    expect(last.status).toBe(400);
    expect(await json(last)).toMatchObject({ error: { code: 'bad_request' } });
    // … until there is another one.
    expect((await setRole(memberA.user.id, 'admin', admin.cookie)).status).toBe(200);
    expect((await setRole(admin.user.id, 'member', admin.cookie)).status).toBe(200);

    // A direct chat's „Profil“: one gives phone and birthday in Konto › Profil …
    const me = (json: Record<string, unknown>, cookie: string) =>
      ctx.request('/api/me', { method: 'PATCH', json, cookie });
    expect((await me({ phone: 'abc' }, memberA.cookie)).status).toBe(400);
    expect((await me({ birthday: '2999-01-01' }, memberA.cookie)).status).toBe(400);
    const saved = (await (
      await me({ phone: ' +49 30 1234567 ', birthday: '1990-03-12' }, memberA.cookie)
    ).json()) as MeResponse;
    expect(saved.user).toMatchObject({ phone: '+49 30 1234567', birthday: '1990-03-12' });
    // … and is in the areas they are in that the caller sees (a closed one only to its people
    // and the admins), with what they do there; not the workspace's own.
    await ctx.deps.db.insert(cloudAreas).values([
      { id: 'area-open', workspaceId: ctx.workspaceId, name: 'Vertrieb', color: 'blue' },
      {
        id: 'area-closed',
        workspaceId: ctx.workspaceId,
        name: 'Geheim',
        color: 'red',
        visibility: 'members',
        position: 1,
      },
    ]);
    await ctx.deps.db.insert(cloudAreaMembers).values([
      { areaId: 'area-open', userId: memberA.user.id, title: 'Leitung Vertrieb' },
      { areaId: 'area-closed', userId: memberA.user.id },
    ]);
    // Ada leads no more (above): a colleague; a fresh admin sees every area.
    const colleague = admin;
    const boss = await member('Bea', 'admin');
    const guest = await member('Gast', 'viewer');
    const profile = async (cookie: string, of = memberA.user.id) => {
      const res = await ctx.request(`/api/workspaces/${ctx.workspaceId}/people/${of}`, { cookie });
      return res.ok ? workspacePersonSchema.parse(await res.json()) : res.status;
    };
    expect(await profile(boss.cookie)).toMatchObject({
      name: 'Mia',
      email: 'mia@firma.de',
      role: 'admin',
      phone: '+49 30 1234567',
      birthday: '1990-03-12',
      areas: [
        { id: 'area-open', name: 'Vertrieb', title: 'Leitung Vertrieb' },
        { id: 'area-closed', name: 'Geheim', title: null },
      ],
    });
    expect(await profile(colleague.cookie)).toMatchObject({
      email: 'mia@firma.de',
      areas: [{ id: 'area-open' }],
    });
    // A guest sees the masked address as in the members' list, nothing else to reach them by.
    const seenByGuest = await profile(guest.cookie);
    expect(seenByGuest).toMatchObject({ phone: null, birthday: null });
    expect(typeof seenByGuest === 'object' && seenByGuest.email).not.toBe('mia@firma.de');
    // The whole list („Kontakte“): the same as one by one, by name.
    const everyone = async (cookie: string) => {
      const res = await ctx.request(`/api/workspaces/${ctx.workspaceId}/people`, { cookie });
      return res.ok ? workspacePersonSchema.array().parse(await res.json()) : res.status;
    };
    const listed = await everyone(boss.cookie);
    expect(Array.isArray(listed) && listed.find((each) => each.userId === memberA.user.id)).toEqual(
      await profile(boss.cookie),
    );
    expect(Array.isArray(listed) && listed.map((each) => each.name)).toEqual(
      Array.isArray(listed) &&
        listed.map((each) => each.name).sort((a, b) => a.localeCompare(b, 'de')),
    );
    const listedForGuest = await everyone(guest.cookie);
    expect(
      Array.isArray(listedForGuest) &&
        listedForGuest.find((each) => each.userId === memberA.user.id),
    ).toEqual(seenByGuest);
    // Nobody outside the workspace, and only its people.
    const outsider = await signedInUser(ctx, { name: 'Olaf', email: 'olaf@extern.de' });
    expect(await everyone(outsider.cookie)).toBe(404);
    expect(await profile(outsider.cookie)).toBe(404);
    expect(await profile(boss.cookie, outsider.user.id)).toBe(404);
    // Empty clears.
    const cleared = (await (
      await me({ phone: '', birthday: null }, memberA.cookie)
    ).json()) as MeResponse;
    expect(cleared.user).toMatchObject({ phone: null, birthday: null });
  });

  it('admins remove members; everyone may leave, the last admin only by handing over to a successor', async () => {
    const reviewer = await member('Rita', 'reviewer');
    const memberA = await member('Mia', 'member');
    const vera = await member('Vera', 'viewer');
    const base = `/api/workspaces/${ctx.workspaceId}/members`;
    const remove = (userId: string, cookie?: string) =>
      ctx.request(`${base}/${userId}`, { method: 'DELETE', cookie });
    const leave = (successor: string, cookie?: string, who = ctx.ownerId) =>
      ctx.request(`${base}/${who}?successor=${successor}`, { method: 'DELETE', cookie });
    const roles = async () =>
      (
        await ctx.deps.db
          .select()
          .from(workspaceMembers)
          .where(eq(workspaceMembers.workspaceId, ctx.workspaceId))
      )
        .map((row) => [row.userId, row.role])
        .sort();

    expect((await remove(reviewer.user.id, memberA.cookie)).status).toBe(403);
    expect((await remove(ctx.ownerId)).status).toBe(400);

    expect((await leave('nobody')).status).toBe(404);
    expect((await leave(ctx.ownerId)).status).toBe(400);
    // Only admins appoint admins, and only for themselves.
    expect((await leave(reviewer.user.id, memberA.cookie, memberA.user.id)).status).toBe(403);
    expect((await leave(memberA.user.id, undefined, reviewer.user.id)).status).toBe(400);
    // A viewer only when nobody else is left.
    const refused = await leave(vera.user.id);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toContain(
      'nur, wenn sonst niemand',
    );

    expect((await remove(reviewer.user.id)).status).toBe(204);
    expect((await remove(memberA.user.id, memberA.cookie)).status).toBe(204);
    expect(
      (await ctx.request(`/api/workspaces/${ctx.workspaceId}`, { cookie: memberA.cookie })).status,
    ).toBe(404);
    expect((await leave(vera.user.id)).status).toBe(204);
    expect(await roles()).toEqual([[vera.user.id, 'admin']]);

    // A member successor becomes admin; the others keep their role.
    const mia = await member('Mia2', 'member');
    const rita = await member('Rita2', 'reviewer');
    expect((await leave(mia.user.id, vera.cookie, vera.user.id)).status).toBe(204);
    expect(await roles()).toEqual(
      [
        [mia.user.id, 'admin'],
        [rita.user.id, 'reviewer'],
      ].sort(),
    );
  });

  it('two admins demoting each other or leaving at once leave one admin', async () => {
    const admins = async () =>
      (
        await ctx.deps.db
          .select()
          .from(workspaceMembers)
          .where(eq(workspaceMembers.workspaceId, ctx.workspaceId))
      ).filter((row) => row.role === 'admin');
    const base = `/api/workspaces/${ctx.workspaceId}/members`;
    const olga = await member('Olga', 'admin');
    const demoted = await Promise.all([
      ctx.request(`${base}/${olga.user.id}`, { method: 'PATCH', json: { role: 'member' } }),
      ctx.request(`${base}/${ctx.ownerId}`, {
        method: 'PATCH',
        json: { role: 'member' },
        cookie: olga.cookie,
      }),
    ]);
    expect(demoted.map((res) => res.status).sort()).toEqual([200, 403]); // the loser is no admin any more
    expect(await admins()).toHaveLength(1);

    const [remaining] = await admins();
    const cookie = remaining?.userId === olga.user.id ? olga.cookie : undefined;
    const second = await member('Paula', 'admin');
    const left = await Promise.all([
      ctx.request(`${base}/${remaining?.userId}`, { method: 'DELETE', cookie }),
      ctx.request(`${base}/${second.user.id}`, { method: 'DELETE', cookie: second.cookie }),
    ]);
    expect(left.map((res) => res.status).sort()).toEqual([204, 400]);
    expect(await admins()).toHaveLength(1);
  });
});

describe('no deck sharing', () => {
  it('has no share endpoint', async () => {
    const { deckId } = await createReadyDeck(ctx);
    const res = await ctx.request(`/api/decks/${deckId}/share`, { method: 'POST', json: {} });
    expect(res.status).toBe(404);
    expect((await ctx.request(`/api/decks/${deckId}/share`)).status).toBe(404);
  });
});
