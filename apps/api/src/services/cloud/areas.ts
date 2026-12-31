import { and, asc, desc, eq, inArray, isNull, lte, max, or, sql } from 'drizzle-orm';
import {
  CLOUD_AREA_MAX_DEPTH,
  type CloudArea,
  type CloudAreaMember,
  type CloudAreaVisibility,
  type CloudPeek,
  type CoverBanner,
  type MailboxCover,
} from '@slider/shared';
import {
  calendars,
  cloudAreaMembers,
  cloudAreas,
  cloudNodes,
  chatChannels,
  todos,
  users,
  workspaceMembers,
  type CloudAreaRow,
} from '../../db/schema';
import { ApiError, badRequest, forbidden } from '../../http/errors';
import { ownerAuthor } from '../../authors';
import { fileBlobs } from './blobs';
import { deleteBlobs } from '../blob-deletions';
import type { Executor } from '../../db/client';
import { RANK, atLeast, lockWorkspaceRow, stillMembers } from '../workspaces/roles';
import {
  AREA_HEAD,
  areaNotFound,
  areasWithPeople,
  cloudContext,
  giveFirstCover,
  inArchive,
  inOwnArea,
  knownAreas,
  ownAreaOf,
  placeAreas,
  requireArea,
  seesArea,
  topPlaceOf,
  type AreaEntry,
  type CloudCtx,
  type CloudDeps,
} from './context';
import { recordEvent } from './events';
import { asFile, live, PEEK, toPeek } from './tree';
import { dropPageCovers } from './page-covers';
import { dropCover, drawCover, listCovers, presetCover, type CoverHead } from '../mailbox-covers';
import { audienceShrank } from '../call-audience';
import type { AppDeps } from '../../deps';

/**
 * Areas („Bereiche“): a team's place in the workspace's files – a name, a colour, its people.
 * Members and admins found them; whoever founded one manages it, admins all they see – of a private
 * one they are not in they only say who is in it, put it away or delete it.
 */

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('de-DE') === b.trim().toLocaleLowerCase('de-DE');

/**
 * The newest files lying directly in each area, `PEEK` at most – as a folder's (`peekInto`). Only
 * where the caller may look: an area is described to who has one shared file of it, too.
 */
async function peekIntoAreas(
  db: CloudDeps['db'],
  ctx: CloudCtx,
  rows: readonly CloudAreaRow[],
): Promise<Map<string, CloudPeek[]>> {
  const found = new Map<string, CloudPeek[]>();
  const seen = rows.filter((row) => ctx.areas.get(row.id)?.access);
  // What lies in one's own area has no area: one's own files.
  const own = seen.find((row) => row.personal && row.ownerId === ctx.userId);
  const ids = seen.filter((row) => !row.personal).map((row) => row.id);
  if (!own && ids.length === 0) return found;
  const newest = db
    .select({
      id: cloudNodes.id,
      at: sql<number>`row_number() over (partition by ${cloudNodes.areaId} order by ${cloudNodes.updatedAt} desc)`.as(
        'at',
      ),
    })
    .from(cloudNodes)
    .where(
      and(
        eq(cloudNodes.workspaceId, ctx.workspaceId),
        or(
          ids.length > 0 ? inArray(cloudNodes.areaId, ids) : undefined,
          own ? and(isNull(cloudNodes.areaId), eq(cloudNodes.ownerId, ctx.userId)) : undefined,
        ),
        isNull(cloudNodes.parentId),
        eq(cloudNodes.kind, 'file'),
        live,
        asFile,
      ),
    )
    .as('newest');
  const files = await db
    .select({ file: cloudNodes })
    .from(cloudNodes)
    .innerJoin(newest, eq(newest.id, cloudNodes.id))
    .where(lte(newest.at, PEEK))
    .orderBy(desc(cloudNodes.updatedAt));
  for (const { file } of files) {
    const at = file.areaId ?? own?.id ?? '';
    found.set(at, [...(found.get(at) ?? []), toPeek(file)]);
  }
  return found;
}

export async function toAreaDtos(
  deps: Pick<CloudDeps, 'db' | 'storage'>,
  ctx: CloudCtx,
  rows: readonly CloudAreaRow[],
): Promise<CloudArea[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const fileSums = {
    // Its files – pages and what is drawn on them are not (`cloud_nodes.app`); their bytes count.
    files: sql<number>`count(*) filter (where ${cloudNodes.kind} = 'file' and ${cloudNodes.app} is null)::int`,
    bytes: sql<string | number | null>`sum(${cloudNodes.sizeBytes})`,
    activeAt: max(cloudNodes.updatedAt),
  };
  const [people, everyone, sizes, me, covers, mine, peeks] = await Promise.all([
    deps.db
      .select({ member: cloudAreaMembers, user: users, role: workspaceMembers.role })
      .from(cloudAreaMembers)
      .innerJoin(users, eq(users.id, cloudAreaMembers.userId))
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.userId, cloudAreaMembers.userId),
          eq(workspaceMembers.workspaceId, ctx.workspaceId),
        ),
      )
      .where(inArray(cloudAreaMembers.areaId, ids))
      .orderBy(asc(cloudAreaMembers.createdAt)),
    // The workspace's own area: its people are the workspace's, nobody is named for it.
    rows.some((row) => row.root || row.top)
      ? deps.db
          .select({ user: users, role: workspaceMembers.role })
          .from(workspaceMembers)
          .innerJoin(users, eq(users.id, workspaceMembers.userId))
          .where(eq(workspaceMembers.workspaceId, ctx.workspaceId))
          .orderBy(asc(users.name))
      : [],
    deps.db
      .select({
        areaId: cloudNodes.areaId,
        ...fileSums,
      })
      .from(cloudNodes)
      .where(and(inArray(cloudNodes.areaId, ids), isNull(cloudNodes.deletedAt)))
      .groupBy(cloudNodes.areaId),
    // One's own area: its owner its one person.
    rows.some((row) => row.personal)
      ? deps.db
          .select({ user: users, role: workspaceMembers.role })
          .from(workspaceMembers)
          .innerJoin(users, eq(users.id, workspaceMembers.userId))
          .where(
            and(
              eq(workspaceMembers.workspaceId, ctx.workspaceId),
              eq(workspaceMembers.userId, ctx.userId),
            ),
          )
      : [],
    // Their pictures, one each for all who see it.
    listCovers(deps, ctx.workspaceId, null, AREA_HEAD),
    // What lies in one's own area has no area: one's own files.
    rows.some((row) => row.personal)
      ? deps.db
          .select(fileSums)
          .from(cloudNodes)
          .where(
            and(
              eq(cloudNodes.workspaceId, ctx.workspaceId),
              isNull(cloudNodes.areaId),
              eq(cloudNodes.ownerId, ctx.userId),
              isNull(cloudNodes.deletedAt),
            ),
          )
      : [],
    peekIntoAreas(deps.db, ctx, rows),
  ]);
  const owner = me[0] && { ...ownerAuthor(me[0].user), title: null, role: me[0].role };
  const members = new Map<string, CloudAreaMember[]>();
  for (const row of people) {
    const list = members.get(row.member.areaId) ?? [];
    list.push({ ...ownerAuthor(row.user), title: row.member.title, role: row.role });
    members.set(row.member.areaId, list);
  }
  for (const row of rows) {
    if (!row.root && !row.top) continue;
    members.set(
      row.id,
      everyone.map((each) => ({ ...ownerAuthor(each.user), title: null, role: each.role })),
    );
  }
  // One's own: its owner alone.
  for (const row of rows) {
    if (row.personal && row.ownerId === ctx.userId && owner) members.set(row.id, [owner]);
  }
  const size = new Map(sizes.map((row) => [row.areaId, row]));
  const all = new Map([...ctx.areas.values()].map((each) => [each.row.id, each.row]));
  return rows.map((row) => {
    const above = row.parentId ? ctx.areas.get(row.parentId) : undefined;
    const closed = ctx.areas.get(row.id)?.known ?? false;
    const used = row.personal && row.ownerId === ctx.userId ? mine[0] : size.get(row.id);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      // Under an area the caller does not see it stands at the top; one only known of may stand under
      // another such (`CloudHome.closedAreas`).
      parentId: above?.access || (closed && above?.known) ? row.parentId : null,
      // The workspace's own is called as the workspace is (`cloudContext` reads that).
      name: (row.root && ctx.areas.get(row.id)?.row.name) || row.name,
      // The words of its people, who may say in them what it is about.
      description: closed ? '' : row.description,
      color: row.color,
      visibility: row.visibility,
      root: row.root,
      top: row.top,
      personal: row.personal,
      inOwn: inOwnArea(all, row),
      closed,
      archived: inArchive(all, row),
      archivedItself: row.archivedAt !== null,
      cover: covers[row.id] ?? null,
      // Whoever leads comes first, as on an organisation chart.
      members: (members.get(row.id) ?? []).sort((a, b) => RANK[b.role] - RANK[a.role]),
      fileCount: Number(used?.files ?? 0),
      sizeBytes: Number(used?.bytes ?? 0),
      activeAt: used?.activeAt && !closed ? new Date(used.activeAt).toISOString() : null,
      peek: closed ? [] : (peeks.get(row.id) ?? []),
      createdAt: row.createdAt.toISOString(),
      access: ctx.areas.get(row.id)?.access ?? 'view',
    };
  });
}

/** The caller's own area („Mein Bereich“); `null` for who only looks. */
export async function ownArea(deps: Pick<CloudDeps, 'db' | 'storage'>, ctx: CloudCtx) {
  const own = ownAreaOf(ctx);
  return own ? ((await toAreaDtos(deps, ctx, [own.row]))[0] ?? null) : null;
}

/** The workspace's files in no area (`CloudHome.top`). */
export async function topPlace(deps: Pick<CloudDeps, 'db' | 'storage'>, ctx: CloudCtx) {
  const top = topPlaceOf(ctx);
  return top ? ((await toAreaDtos(deps, ctx, [top.row]))[0] ?? null) : null;
}

/** The areas open to the caller, in the side bar's order – one's own aside (`ownArea`). */
export async function listAreas(
  deps: Pick<CloudDeps, 'db' | 'storage'>,
  ctx: CloudCtx,
): Promise<CloudArea[]> {
  return toAreaDtos(deps, ctx, inOrder(placeAreas(ctx)));
}

/** The private areas an admin is not in: that they are there (`CloudHome.closedAreas`). */
export const listClosedAreas = (deps: Pick<CloudDeps, 'db' | 'storage'>, ctx: CloudCtx) =>
  toAreaDtos(deps, ctx, inOrder(knownAreas(ctx)));

const inOrder = (areas: readonly AreaEntry[]) =>
  areas
    .map((area) => area.row)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'de'));

const noAreaAbove = () => badRequest('„Wie der Bereich darüber“ gibt es nur für Unterbereiche.');

export const canCreateAreas = (ctx: CloudCtx) => atLeast(ctx.role, 'member');

function assertFreeName(ctx: CloudCtx, name: string, exceptId?: string): void {
  for (const area of ctx.areas.values()) {
    if (area.row.top) continue;
    // Only among the areas one knows: the answer must not tell that a hidden one has the name.
    if ((area.access || area.known) && area.row.id !== exceptId && sameName(area.row.name, name)) {
      throw new ApiError(409, 'bad_request', `Den Bereich „${area.row.name}“ gibt es schon.`);
    }
  }
}

export async function createArea(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
  given: Pick<CloudAreaRow, 'name' | 'description' | 'color' | 'parentId'> & {
    /** Its own, where the app gave it one: there already, it is that one. */
    id?: string | undefined;
    visibility?: CloudAreaVisibility | undefined;
    cover?: CoverBanner | undefined;
  },
): Promise<CloudArea> {
  const { cover, id = crypto.randomUUID(), ...said } = given;
  if (given.id) {
    const [known] = await deps.db.select().from(cloudAreas).where(eq(cloudAreas.id, given.id));
    if (known && (known.workspaceId !== workspaceId || known.createdBy !== userId))
      throw areaNotFound();
    if (known) return areaNow(deps, userId, known);
  }
  // A new area is seen by the whole workspace, a new Unterbereich by who sees its area (the user,
  // 2026-12-21); its people may be more.
  const input = {
    ...said,
    visibility: said.visibility ?? (said.parentId ? 'parent' : 'workspace'),
  };
  if (input.visibility === 'parent' && !input.parentId) throw noAreaAbove();
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  if (!canCreateAreas(ctx)) throw forbidden('Bereiche legen Mitglieder und Admins an.');
  assertFreeName(ctx, input.name);
  if (input.parentId) {
    // What lies under an area is its manager's to say, as its name and its people – under the
    // workspace's own, everyone's, anyone's who founds areas.
    // One's own too: its owner manages it.
    const parent = ctx.areas.get(input.parentId);
    if (!parent?.access || parent.row.top) throw areaNotFound();
    if (!parent.row.root && parent.access !== 'manage') {
      throw forbidden('Unterbereiche legt an, wer den Bereich angelegt hat, oder ein Admin.');
    }
    if (inArchive(new Map([...ctx.areas].map(([id, each]) => [id, each.row])), parent.row)) {
      throw badRequest(`„${parent.row.name}“ liegt im Archiv.`);
    }
    let depth = 1;
    for (let at: CloudAreaRow | undefined = parent.row; at; depth += 1) {
      at = at.parentId ? ctx.areas.get(at.parentId)?.row : undefined;
    }
    if (depth > CLOUD_AREA_MAX_DEPTH) {
      throw badRequest('Ein Unterbereich hat keine Unterbereiche.');
    }
  }
  const now = deps.clock.now();
  const position = Math.max(-1, ...[...ctx.areas.values()].map((area) => area.row.position)) + 1;
  const [row] = await deps.db
    .insert(cloudAreas)
    .values({
      id,
      workspaceId,
      ...input,
      position,
      createdBy: userId,
      createdAt: now,
    })
    .returning();
  if (!row) throw new Error('Area insert returned nothing');
  // An Unterbereich follows its area's picture (the user, 2026-12-21) unless one was said.
  if (cover || !row.parentId) await giveFirstCover(deps.db, row, cover);
  // Whoever founds it is its first person.
  await deps.db.insert(cloudAreaMembers).values({ areaId: row.id, userId, createdAt: now });
  await recordEvent(
    deps.db,
    {
      kind: 'area_created',
      actorId: userId,
      node: null,
      workspaceId,
      areaId: row.id,
      name: row.name,
    },
    now,
  );
  return areaNow(deps, userId, row);
}

/** The area as `userId` sees it after a change, their rights read anew. */
async function areaNow(deps: CloudDeps, userId: string, row: CloudAreaRow): Promise<CloudArea> {
  const fresh = await cloudContext(deps.db, row.workspaceId, userId);
  const [dto] = await toAreaDtos(deps, fresh, [row]);
  if (!dto) throw new Error('An area has no DTO');
  return dto;
}

/** An area's picture's row: one for all who see the area. */
const areaHead = (row: { id: string; workspaceId: string }): CoverHead => ({
  workspaceId: row.workspaceId,
  userId: null,
  head: `${AREA_HEAD}${row.id}`,
});

/**
 * The area whose picture `userId` may change: who manages it – one's own area too, where nothing
 * else of it changes; who does not see it is told it is not there.
 */
async function coveredArea(deps: CloudDeps, userId: string, areaId: string) {
  const [row] = await deps.db.select().from(cloudAreas).where(eq(cloudAreas.id, areaId));
  if (!row) throw areaNotFound();
  const ctx = await cloudContext(deps.db, row.workspaceId, userId);
  const access = ctx.areas.get(areaId)?.access;
  if (!access || row.top) throw areaNotFound();
  if (access !== 'manage') throw forbidden('Das Bild des Bereichs ändert, wer ihn verwaltet.');
  return row;
}

/** `PUT /cloud/areas/:id/cover`: an upload of one's own or one of the app's banners. */
export async function setAreaCover(
  deps: AppDeps,
  userId: string,
  areaId: string,
  input: { bytes: Uint8Array } | { preset: string },
): Promise<MailboxCover> {
  const row = await coveredArea(deps, userId, areaId);
  return 'preset' in input
    ? presetCover(deps, areaHead(row), input.preset)
    : drawCover(
        deps,
        areaHead(row),
        input.bytes,
        `areas/${row.id}/cover-${crypto.randomUUID()}.jpg`,
      );
}

/** `DELETE /cloud/areas/:id/cover`: the app's default again. */
export async function deleteAreaCover(deps: AppDeps, userId: string, areaId: string) {
  await dropCover(deps, areaHead(await coveredArea(deps, userId, areaId)));
}

/** `own`: one's own area may be loaded too – its name, words and colour are one's own to change. */
async function loadArea(deps: CloudDeps, userId: string, areaId: string, own = false) {
  const [row] = await deps.db.select().from(cloudAreas).where(eq(cloudAreas.id, areaId));
  if (!row) throw areaNotFound();
  const ctx = await cloudContext(deps.db, row.workspaceId, userId);
  if (own && row.personal && row.ownerId === userId) return { row, ctx };
  if (ctx.areas.get(areaId)?.access && row.personal) {
    throw badRequest(
      `„${row.name}“ bleibt deins allein – mach darin einen Unterbereich für andere.`,
    );
  }
  // Known, not seen: who is in it, putting it away and deleting it are an admin's.
  if (ctx.areas.get(areaId)?.known) return { row, ctx };
  const area = requireArea(ctx, areaId);
  if (area.access !== 'manage') {
    throw forbidden('Den Bereich ändert, wer ihn angelegt hat, oder ein Admin.');
  }
  return { row, ctx };
}

export async function updateArea(
  deps: CloudDeps,
  userId: string,
  areaId: string,
  {
    archived,
    ...asked
  }: Partial<Pick<CloudAreaRow, 'name' | 'description' | 'color' | 'visibility'>> & {
    archived?: boolean | undefined;
  },
): Promise<CloudArea> {
  const { row, ctx } = await loadArea(deps, userId, areaId, true);
  // There from the start, always listed.
  if (archived && (row.root || row.personal)) {
    throw badRequest(`„${row.name}“ lässt sich nicht archivieren.`);
  }
  // One's own: called as one likes (the user, 2026-12-21), but one's own alone – who sees it stays.
  const input = {
    ...asked,
    ...(row.personal && { visibility: undefined }),
    // Archived again, it stays there since when it was.
    ...(archived !== undefined && {
      archivedAt: archived ? (row.archivedAt ?? deps.clock.now()) : null,
    }),
  };
  // The workspace's own: its colour and words can change, not what it is.
  if (
    row.root &&
    ((input.name !== undefined && input.name !== ctx.areas.get(areaId)?.row.name) ||
      (input.visibility !== undefined && input.visibility !== row.visibility))
  ) {
    throw badRequest('Der Bereich des Workspace heißt wie der Workspace und ist für alle darin.');
  }
  // Not in it: put away and brought back only. Opened to all, everyone would read what its people
  // keep to themselves – who does so is one of them.
  if (ctx.areas.get(areaId)?.known && Object.values(asked).some((value) => value !== undefined)) {
    throw forbidden('Einen privaten Bereich ändert nur, wer dazugehört.');
  }
  if (input.visibility === 'parent' && !row.parentId) throw noAreaAbove();
  if (input.name !== undefined) assertFreeName(ctx, input.name, areaId);
  const [updated] = Object.values(input).some((value) => value !== undefined)
    ? await deps.db.update(cloudAreas).set(input).where(eq(cloudAreas.id, areaId)).returning()
    : [row];
  if (!updated) throw new Error('Area update returned nothing');
  // For its people only: who no longer sees it is out of its channels' calls.
  if (input.visibility !== undefined && input.visibility !== row.visibility)
    audienceShrank(row.workspaceId);
  if (input.name !== undefined && !row.root && !row.personal && input.name !== row.name) {
    await recordEvent(
      deps.db,
      {
        kind: 'area_changed',
        actorId: userId,
        node: null,
        workspaceId: row.workspaceId,
        areaId,
        name: updated.name,
        detail: row.name,
      },
      deps.clock.now(),
    );
  }
  return areaNow(deps, userId, updated);
}

/** The area and every file in it, for good – the dialog says so and asks for its name. */
export async function deleteArea(deps: AppDeps, userId: string, areaId: string): Promise<void> {
  const { row } = await loadArea(deps, userId, areaId);
  if (row.root) throw badRequest('Der Bereich des Workspace lässt sich nicht löschen.');
  // Its files go for good – those of the areas under it are not asked about in the dialog.
  const [under] = await deps.db
    .select({ id: cloudAreas.id })
    .from(cloudAreas)
    .where(eq(cloudAreas.parentId, areaId))
    .limit(1);
  if (under) throw badRequest('Lösche zuerst die Unterbereiche dieses Bereichs.');
  const files = await deps.db
    .select({ id: cloudNodes.id })
    .from(cloudNodes)
    .where(and(eq(cloudNodes.areaId, areaId), eq(cloudNodes.kind, 'file')));
  const blobs = await fileBlobs(
    deps.db,
    row.workspaceId,
    files.map((file) => file.id),
  );
  // Loaded here: the agents' module reaches the files' (this one) as it loads.
  const { releaseAreaAgents } = await import('../cloud-agents');
  const { attachmentsOf } = await import('../purge-attachments');
  const { deleteAttachments } = await import('../attachments');
  await releaseAreaAgents(deps, row);
  // The files put on what goes with it (comments and AI chats of its files, its channels'
  // messages, its to-dos, its calendars' events): the rows go by cascade, the files would stay.
  const [channels, areaTodos, areaCalendars] = await Promise.all([
    deps.db
      .select({ id: chatChannels.id })
      .from(chatChannels)
      .where(eq(chatChannels.areaId, areaId)),
    deps.db.select({ id: todos.id }).from(todos).where(eq(todos.areaId, areaId)),
    deps.db.select({ id: calendars.id }).from(calendars).where(eq(calendars.areaId, areaId)),
  ]);
  const subCalendars = areaCalendars.length
    ? await deps.db
        .select({ id: calendars.id })
        .from(calendars)
        .where(
          inArray(
            calendars.parentId,
            areaCalendars.map((each) => each.id),
          ),
        )
    : [];
  const attached = await attachmentsOf(deps.db, {
    nodeIds: files.map((file) => file.id),
    channelIds: channels.map((each) => each.id),
    todoIds: areaTodos.map((each) => each.id),
    calendarIds: [...areaCalendars, ...subCalendars].map((each) => each.id),
  });
  await dropCover(deps, areaHead(row));
  await dropPageCovers(
    deps,
    row.workspaceId,
    files.map((file) => file.id),
  );
  await deps.db.delete(cloudAreas).where(eq(cloudAreas.id, areaId));
  await deleteBlobs(deps, blobs);
  await deleteAttachments(deps, attached);
}

/**
 * What an admin may not say of a private area they are not in (the user, 2026-12-31): name themself
 * for it while anyone is in it – or in one under it that opens with it –, nor take out all who are
 * in it now, which would be the way round that (others in their place too).
 */
async function assertStaysTheirs(
  tx: Executor,
  userId: string,
  row: CloudAreaRow,
  wanted: ReadonlyMap<string, unknown>,
): Promise<void> {
  const [{ rows, isMember }, members] = await Promise.all([
    areasWithPeople(tx, row.workspaceId),
    tx
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, row.workspaceId)),
  ]);
  const others = members.map((each) => each.userId).filter((each) => each !== userId);
  const someoneIn = (area: CloudAreaRow) =>
    others.some((each) => seesArea(rows, area, each, isMember(each)));
  if (wanted.has(userId)) {
    const opened = [...rows.values()].filter(
      (each) => each.id === row.id || (each.parentId === row.id && each.visibility === 'parent'),
    );
    if (opened.some(someoneIn)) {
      throw forbidden('Dich selbst trägst du nur ein, solange niemand im Bereich ist.');
    }
    return;
  }
  const stays = others.some(
    (each) =>
      seesArea(rows, row, each, isMember(each)) &&
      seesArea(rows, row, each, (id) => (id === row.id ? wanted.has(each) : isMember(each)(id))),
  );
  if (!stays && someoneIn(row)) {
    throw badRequest('Mindestens eine Person von jetzt muss im Bereich bleiben.');
  }
}

/** The area's people, all of them at once; only members of the workspace can be named. */
export async function setAreaMembers(
  deps: CloudDeps,
  userId: string,
  areaId: string,
  members: readonly { userId: string; title: string | null }[],
): Promise<CloudArea> {
  const { row, ctx } = await loadArea(deps, userId, areaId);
  if (row.root) throw badRequest('Zum Bereich des Workspace gehören alle im Workspace.');
  const wanted = new Map(members.map((member) => [member.userId, member.title || null]));
  const inWorkspace = await stillMembers(deps.db, row.workspaceId, [...wanted.keys()]);
  if (inWorkspace.size !== wanted.size) {
    throw badRequest('In einen Bereich kommen nur Personen aus dem Workspace.');
  }
  const now = deps.clock.now();
  const gone = await deps.db.transaction(async (tx) => {
    // One at a time, as who is in the workspace: nobody comes in between the question and the change.
    await lockWorkspaceRow(tx, row.workspaceId);
    if (ctx.areas.get(areaId)?.known) await assertStaysTheirs(tx, userId, row, wanted);
    const current = await tx
      .select()
      .from(cloudAreaMembers)
      .where(eq(cloudAreaMembers.areaId, areaId));
    const gone = current.filter((each) => !wanted.has(each.userId)).map((each) => each.userId);
    if (gone.length) {
      await tx
        .delete(cloudAreaMembers)
        .where(and(eq(cloudAreaMembers.areaId, areaId), inArray(cloudAreaMembers.userId, gone)));
    }
    for (const [memberId, title] of wanted) {
      await tx
        .insert(cloudAreaMembers)
        .values({ areaId, userId: memberId, title, createdAt: now })
        .onConflictDoUpdate({
          target: [cloudAreaMembers.areaId, cloudAreaMembers.userId],
          set: { title },
        });
    }
    // Who came and who went, by name – told in the activity, and to agents that watch it.
    const had = new Set(current.map((each) => each.userId));
    const added = [...wanted.keys()].filter((each) => !had.has(each));
    if (added.length + gone.length > 0) {
      const names = await tx
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, [...added, ...gone]));
      const called = (ids: readonly string[]) =>
        ids.map((id) => names.find((each) => each.id === id)?.name ?? 'Jemand').join(', ');
      await recordEvent(
        tx,
        {
          kind: 'area_people',
          actorId: userId,
          node: null,
          workspaceId: row.workspaceId,
          areaId,
          name: row.name,
          detail: [
            added.length ? `dazu: ${called(added)}` : '',
            gone.length ? `nicht mehr: ${called(gone)}` : '',
          ]
            .filter(Boolean)
            .join('; '),
          groupKey: null,
        },
        now,
      );
    }
    return gone;
  });
  // Who went is out of its channels' calls too.
  if (gone.length > 0) audienceShrank(row.workspaceId);
  return areaNow(deps, userId, row);
}
