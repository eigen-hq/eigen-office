import { AsyncLocalStorage } from 'node:async_hooks';
import { and, eq, gt, inArray, isNull, like, or, sql } from 'drizzle-orm';
import {
  strongerCloudAccess,
  cloudAccessAtLeast,
  OWN_AREA_NAME,
  TOP_PLACE_NAME,
  randomCoverBanner,
  type Author,
  type CloudAccess,
  type WorkspaceRole,
} from '@slider/shared';
import type { Executor } from '../../db/client';
import {
  cloudAreaMembers,
  cloudAreas,
  cloudNodes,
  cloudShares,
  headCovers,
  users,
  workspaceMembers,
  workspaces,
  type CloudAreaRow,
  type CloudNodeRow,
} from '../../db/schema';
import type { AppDeps } from '../../deps';
import { forbidden, notFound } from '../../http/errors';
import { ownerAuthor } from '../../authors';
import { atLeast, requireRole } from '../workspaces/roles';

/**
 * Cloud – who may do what with a workspace's files.
 *
 * An area gives everyone it is open to a right by their workspace role – a private one its people
 * alone, admins only know it is there ({@link AreaEntry.known}): admins manage, members
 * edit (and manage the areas they founded), reviewers and viewers read. One's own files
 * („Mein Bereich“, no area) are one's own alone – not even the workspace's admins see them.
 * A share adds to that, for the shared file or folder and everything in it. Nothing takes a
 * right away, so the strongest of them counts.
 */

export type CloudDeps = Pick<AppDeps, 'db' | 'storage' | 'clock' | 'log' | 'config'> &
  Partial<Pick<AppDeps, 'background'>>;

/** The largest file one upload may bring, unless the instance says otherwise. */
const DEFAULT_CLOUD_MAX_FILE_BYTES = 5 * 1024 ** 3;
export const cloudMaxFileBytes = (config: AppDeps['config']) =>
  config.cloud?.maxFileBytes ?? DEFAULT_CLOUD_MAX_FILE_BYTES;
/**
 * Links for people outside the workspace: off unless the instance turns them on. Cloud is the
 * workspace's – who sees what follows from the workspace's roles, areas and shares by name.
 */
export const cloudPublicLinks = (config: AppDeps['config']) => config.cloud?.publicLinks === true;
/**
 * Sharing a file or folder with a person by hand: off unless the instance turns it on
 * (`CLOUD_SHARING=true`). Who sees what follows from the workspace's roles and areas. The shares
 * themselves stay, as what a presentation's access is mirrored in (`deck-places`).
 */
export const cloudSharing = (config: AppDeps['config']) => config.cloud?.sharing === true;
/**
 * `viewer` and `reviewer` look: everywhere they reach they see and load, nothing more – whatever
 * a share says – and they have no files of their own.
 */
export const looksOnly = (role: WorkspaceRole) => !atLeast(role, 'member');
export const noOwnFiles = () =>
  forbidden('Eigene Dateien haben Mitglieder und Admins des Workspace.');

export interface AreaEntry {
  row: CloudAreaRow;
  /** What the caller may do in it; `null`: it is not theirs to see. */
  access: CloudAccess | null;
  /**
   * A private area an admin is not in (the user, 2026-12-31: „sehen, dass die existieren, aber nicht
   * drin sein“): they know of it and may say who is in it, put it away or delete it (`loadArea`) –
   * so none is left without anyone to look after it. Nothing in it is theirs: `access` is `null`.
   */
  known: boolean;
}

/** The caller in one workspace: their role and every area with their right in it. */
export interface CloudCtx {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  areas: Map<string, AreaEntry>;
  /** Only what all these people see is open ({@link amongAll}); `null`: what the caller sees. */
  among: Among | null;
}

/** People who all must see a thing for it to be open, and what each may do in an area. */
interface Among {
  people: readonly string[];
  access: (userId: string, areaId: string) => CloudAccess | null;
}

/**
 * A shared agent at work: what it reads stands in a chat all these people read, and their words
 * stand among what it is told. So whatever runs inside reaches only what every one of them sees –
 * not what the one it works for sees alone (the user, 2026-12-22: „darf nicht missbraucht werden
 * können“). It holds for every tool, as all of them ask here (`cloudContext`, `accessOf`).
 * `null`: no such limit – an own agent set to work from inside a shared one's run.
 */
const audience = new AsyncLocalStorage<ReadonlySet<string> | null>();
export const amongAll = <T>(
  people: ReadonlySet<string> | null,
  work: () => Promise<T>,
): Promise<T> => audience.run(people, work);

export const nodeNotFound = () => notFound('Diese Datei gibt es nicht (mehr).');
export const areaNotFound = () => notFound('Diesen Bereich gibt es nicht (mehr).');
export const noEditRight = () => forbidden('Hier darfst du nur ansehen, nichts ändern.');

type AreaShape = Pick<
  CloudAreaRow,
  'id' | 'parentId' | 'visibility' | 'createdBy' | 'personal' | 'ownerId'
>;

/**
 * Whether a person sees an area: open to the workspace, named for it, or – „wie darüber“
 * (`parent`) – seeing the area it lies under (the user, 2026-12-21: a new Unterbereich is seen by
 * who sees its area; its own people see it besides, more than above may).
 */
export function seesArea(
  rows: ReadonlyMap<string, AreaShape>,
  row: AreaShape,
  userId: string,
  isMember: (areaId: string) => boolean,
  depth = 0,
): boolean {
  // One's own: its owner alone.
  if (row.personal) return row.ownerId === userId;
  if (row.visibility === 'workspace' || isMember(row.id)) return true;
  if (row.visibility !== 'parent' || !row.parentId || depth > 8) return false;
  const parent = rows.get(row.parentId);
  return parent ? seesArea(rows, parent, userId, isMember, depth + 1) : false;
}

/** Whether it is someone's own area or lies under one: there admins are as anyone. */
export function inOwnArea(rows: ReadonlyMap<string, AreaShape>, row: AreaShape): boolean {
  for (let at: AreaShape | undefined = row, depth = 0; at && depth < 10; depth += 1) {
    if (at.personal) return true;
    at = at.parentId ? rows.get(at.parentId) : undefined;
  }
  return false;
}

/** Whether it is in „Archiv“: put there itself, or an area above it is. */
export function inArchive(
  rows: ReadonlyMap<string, Pick<CloudAreaRow, 'parentId' | 'archivedAt'>>,
  row: Pick<CloudAreaRow, 'parentId' | 'archivedAt'>,
): boolean {
  for (let at: typeof row | undefined = row, depth = 0; at && depth < 10; depth += 1) {
    if (at.archivedAt) return true;
    at = at.parentId ? rows.get(at.parentId) : undefined;
  }
  return false;
}

/** Whether everyone in the workspace sees it: open to it, or as an area above that is. */
export function openToWorkspace(rows: ReadonlyMap<string, AreaShape>, row: AreaShape): boolean {
  for (let at: AreaShape | undefined = row, depth = 0; at && depth < 10; depth += 1) {
    if (at.visibility !== 'parent') return at.visibility === 'workspace';
    at = at.parentId ? rows.get(at.parentId) : undefined;
  }
  return false;
}

/** What a person may do in an area, among the workspace's areas (`rows`); `null`: not theirs. */
export function areaAccessIn(
  rows: ReadonlyMap<string, AreaShape>,
  areaId: string,
  role: WorkspaceRole,
  userId: string,
  isMember: (areaId: string) => boolean,
): CloudAccess | null {
  const area = rows.get(areaId);
  if (!area) return null;
  // One's own: its owner's alone, a member's or admin's – who only looks has none.
  if (area.personal) return area.ownerId === userId && !looksOnly(role) ? 'manage' : null;
  // A private one is its people's, whatever one's role (the user, 2026-12-31).
  if (!seesArea(rows, area, userId, isMember)) return null;
  // Admins manage every area they see – not one's own and what lies under it (the user, 2026-12-21).
  if (role === 'admin' && !inOwnArea(rows, area)) return 'manage';
  if (role === 'member' || role === 'admin') return area.createdBy === userId ? 'manage' : 'edit';
  return 'view';
}

/** A workspace's areas and who is named for each – to ask `areaAccessIn` for many people. */
export async function areasWithPeople(db: Executor, workspaceId: string) {
  const [rows, named] = await Promise.all([
    db.select().from(cloudAreas).where(eq(cloudAreas.workspaceId, workspaceId)),
    db
      .select({ areaId: cloudAreaMembers.areaId, userId: cloudAreaMembers.userId })
      .from(cloudAreaMembers)
      .innerJoin(cloudAreas, eq(cloudAreas.id, cloudAreaMembers.areaId))
      .where(eq(cloudAreas.workspaceId, workspaceId)),
  ]);
  const people = new Map<string, Set<string>>();
  for (const each of named) {
    const set = people.get(each.areaId) ?? new Set<string>();
    set.add(each.userId);
    people.set(each.areaId, set);
  }
  return {
    rows: new Map(rows.map((row) => [row.id, row])),
    isMember: (userId: string) => (areaId: string) => people.get(areaId)?.has(userId) ?? false,
  };
}

/** An area's picture's row in `head_covers`: `area:<id>`, no `userId` – one for all who see it. */
export const AREA_HEAD = 'area:';

/** The picture an area is made with: `preset`, else a random banner (the user, 2026-12-22). */
export async function giveFirstCover(
  db: Executor,
  area: { id: string; workspaceId: string },
  preset?: string,
): Promise<void> {
  const worn = preset
    ? []
    : await db
        .select({ preset: sql<string | null>`${headCovers.cover}->>'preset'` })
        .from(headCovers)
        .where(
          and(
            eq(headCovers.workspaceId, area.workspaceId),
            isNull(headCovers.userId),
            like(headCovers.head, `${AREA_HEAD}%`),
          ),
        );
  await db
    .insert(headCovers)
    .values({
      workspaceId: area.workspaceId,
      userId: null,
      head: `${AREA_HEAD}${area.id}`,
      cover: { preset: preset ?? randomCoverBanner(worn.map((each) => each.preset)) },
    })
    .onConflictDoNothing();
}

/**
 * The workspace itself as an area, made the first time its files are looked at: every workspace
 * has one. Two asking at once make one – the second finds the first's.
 * Its name is the workspace's – read with the areas, so a renamed workspace needs nothing here.
 */
async function makeRootArea(db: Executor, workspaceId: string): Promise<CloudAreaRow> {
  const [workspace] = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  const [made] = await db
    .insert(cloudAreas)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      name: workspace?.name ?? 'Workspace',
      color: 'violet',
      visibility: 'workspace',
      // Before every area people made: they are listed under it.
      position: -2,
      root: true,
    })
    .onConflictDoNothing()
    .returning({ id: cloudAreas.id });
  if (made) await giveFirstCover(db, { id: made.id, workspaceId });
  const [row] = await db
    .select()
    .from(cloudAreas)
    .where(and(eq(cloudAreas.workspaceId, workspaceId), eq(cloudAreas.root, true)));
  if (!row) throw new Error('The workspace has no area of its own');
  return row;
}

/**
 * The workspace's place for files in no area, made the first time its files are looked at: every
 * workspace has one. Two asking at once make one – the second finds the first's.
 */
async function makeTopPlace(db: Executor, workspaceId: string): Promise<CloudAreaRow> {
  await db
    .insert(cloudAreas)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      name: TOP_PLACE_NAME,
      color: 'violet',
      visibility: 'workspace',
      position: -3,
      top: true,
    })
    .onConflictDoNothing();
  const [row] = await db
    .select()
    .from(cloudAreas)
    .where(and(eq(cloudAreas.workspaceId, workspaceId), eq(cloudAreas.top, true)));
  if (!row) throw new Error('The workspace has no place for files in no area');
  return row;
}

/**
 * One's own area („Mein Bereich“), made the first time one's files are looked at: every member
 * and admin has one. Two asking at once make one – the second finds the first's.
 */
async function makeOwnArea(db: Executor, workspaceId: string, userId: string) {
  const [made] = await db
    .insert(cloudAreas)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      name: OWN_AREA_NAME,
      color: 'violet',
      // Closed: whatever asks only „open to all?“ reads it so.
      visibility: 'members',
      // After the workspace's own, before every area people made.
      position: -1,
      personal: true,
      ownerId: userId,
      createdBy: userId,
    })
    .onConflictDoNothing()
    .returning({ id: cloudAreas.id });
  if (made) await giveFirstCover(db, { id: made.id, workspaceId });
  const [row] = await db
    .select()
    .from(cloudAreas)
    .where(
      and(
        eq(cloudAreas.workspaceId, workspaceId),
        eq(cloudAreas.personal, true),
        eq(cloudAreas.ownerId, userId),
      ),
    );
  if (!row) throw new Error('No area of one’s own');
  return row;
}

/** Throws 404 for people outside the workspace (`requireRole`). */
export async function cloudContext(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<CloudCtx> {
  const role = await requireRole(db, workspaceId, userId);
  const [found, mine] = await Promise.all([
    db
      .select({ area: cloudAreas, workspace: workspaces.name })
      .from(cloudAreas)
      .innerJoin(workspaces, eq(workspaces.id, cloudAreas.workspaceId))
      .where(eq(cloudAreas.workspaceId, workspaceId)),
    db
      .select({ areaId: cloudAreaMembers.areaId })
      .from(cloudAreaMembers)
      .innerJoin(cloudAreas, eq(cloudAreas.id, cloudAreaMembers.areaId))
      .where(and(eq(cloudAreas.workspaceId, workspaceId), eq(cloudAreaMembers.userId, userId))),
  ]);
  // The workspace's own area is called as the workspace is now.
  const areaRows = found.map(({ area, workspace }) =>
    area.root ? { ...area, name: workspace } : area,
  );
  if (!areaRows.some((row) => row.root)) areaRows.push(await makeRootArea(db, workspaceId));
  if (!areaRows.some((row) => row.top)) areaRows.push(await makeTopPlace(db, workspaceId));
  if (!looksOnly(role) && !areaRows.some((row) => row.personal && row.ownerId === userId))
    areaRows.push(await makeOwnArea(db, workspaceId, userId));
  const memberOf = new Set(mine.map((row) => row.areaId));
  const rows = new Map(areaRows.map((row) => [row.id, row]));
  const isMember = (areaId: string) => memberOf.has(areaId);
  const among = await amongIn(db, workspaceId, rows);
  const areas = new Map<string, AreaEntry>();
  for (const row of areaRows) {
    const access = areaAccessIn(rows, row.id, role, userId, isMember);
    areas.set(row.id, {
      row,
      access: among?.people.some((each) => !among.access(each, row.id)) ? null : access,
      known: !access && !among && role === 'admin' && !row.top && !inOwnArea(rows, row),
    });
  }
  return { workspaceId, userId, role, areas, among };
}

/** The people of {@link amongAll} in this workspace; someone no longer in it sees nothing. */
async function amongIn(
  db: Executor,
  workspaceId: string,
  rows: ReadonlyMap<string, CloudAreaRow>,
): Promise<Among | null> {
  const people = audience.getStore();
  if (!people) return null;
  const ids = [...people];
  const [roles, named] = await Promise.all([
    db
      .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), inArray(workspaceMembers.userId, ids)),
      ),
    db
      .select({ userId: cloudAreaMembers.userId, areaId: cloudAreaMembers.areaId })
      .from(cloudAreaMembers)
      .innerJoin(cloudAreas, eq(cloudAreas.id, cloudAreaMembers.areaId))
      .where(and(eq(cloudAreas.workspaceId, workspaceId), inArray(cloudAreaMembers.userId, ids))),
  ]);
  const roleOf = new Map(roles.map((each) => [each.userId, each.role]));
  const memberIn = new Set(named.map((each) => `${each.userId}:${each.areaId}`));
  return {
    people: ids,
    access: (userId, areaId) => {
      const role = roleOf.get(userId);
      return role
        ? areaAccessIn(rows, areaId, role, userId, (id) => memberIn.has(`${userId}:${id}`))
        : null;
    },
  };
}

/** The caller's own area („Mein Bereich“ unless renamed); `null` for who only looks. */
export const ownAreaOf = (ctx: CloudCtx): AreaEntry | null =>
  [...ctx.areas.values()].find((each) => each.row.personal && each.row.ownerId === ctx.userId) ??
  null;

/**
 * How one's own files' place is called: one's own area's name – renamed, it is called so
 * everywhere at once (the user, 2026-12-21).
 */
export const ownPlaceName = (ctx: CloudCtx): string => ownAreaOf(ctx)?.row.name ?? OWN_AREA_NAME;

/** The workspace's files in no area (`cloud_areas.top`); `null`: not the caller's to see. */
export const topPlaceOf = (ctx: CloudCtx): AreaEntry | null =>
  [...ctx.areas.values()].find((each) => each.row.top && each.access) ?? null;

/**
 * The areas the caller sees where things lie by area (files, channels, calendars, computers'
 * copies) – not one's own, whose things are one's own files (no area), nor the workspace's files
 * in none (`topPlaceOf`).
 */
export const placeAreas = (ctx: CloudCtx): AreaEntry[] =>
  [...ctx.areas.values()].filter((each) => each.access && !each.row.personal && !each.row.top);

/** The private areas an admin knows of without being in them ({@link AreaEntry.known}). */
export const knownAreas = (ctx: CloudCtx): AreaEntry[] =>
  [...ctx.areas.values()].filter((each) => each.known);

/** What the places files lie in by id are called – the areas, and the workspace's files in none. */
export const placeNames = (ctx: CloudCtx): Map<string, string> =>
  new Map(
    [topPlaceOf(ctx) ?? [], placeAreas(ctx)].flat().map((each) => [each.row.id, each.row.name]),
  );

/**
 * Where files lie by its id, if the caller may at least `min` there: an area, or the workspace's
 * files in none. Not one's own area: nothing lies in it by its id (`resolveTarget` takes it as
 * one's own files).
 */
export function requirePlace(ctx: CloudCtx, areaId: string, min: CloudAccess = 'view'): AreaEntry {
  const entry = ctx.areas.get(areaId);
  if (!entry?.access || entry.row.personal) throw areaNotFound();
  if (!cloudAccessAtLeast(entry.access, min)) throw noEditRight();
  return entry;
}

/** The same for all an area has besides files (its chat, agents, people): an area alone. */
export function requireArea(ctx: CloudCtx, areaId: string, min: CloudAccess = 'view'): AreaEntry {
  if (ctx.areas.get(areaId)?.row.top) throw areaNotFound();
  return requirePlace(ctx, areaId, min);
}

/** The folders above `node`, nearest first, up to the top of its area or its owner's files. */
export async function ancestorsOf(
  db: Executor,
  node: Pick<CloudNodeRow, 'parentId'>,
): Promise<CloudNodeRow[]> {
  const chain: CloudNodeRow[] = [];
  let parentId = node.parentId;
  // A loop in the tree cannot be made (`moveNodes` refuses it); the bound is the second line.
  for (let depth = 0; parentId && depth < 64; depth++) {
    const [parent] = await db.select().from(cloudNodes).where(eq(cloudNodes.id, parentId));
    if (!parent) break;
    chain.push(parent);
    parentId = parent.parentId;
  }
  return chain;
}

/**
 * What where it lies gives the caller, shares aside. Among others ({@link amongAll}) only an area
 * all of them see: one's own files are open there as far as they are shared with everyone
 * (`accessOf`).
 */
export function baseAccess(
  ctx: CloudCtx,
  node: Pick<CloudNodeRow, 'areaId' | 'ownerId'>,
): CloudAccess | null {
  if (node.areaId) return ctx.areas.get(node.areaId)?.access ?? null;
  return ctx.among ? null : ownAccess(ctx, node);
}

const ownAccess = (ctx: CloudCtx, node: Pick<CloudNodeRow, 'ownerId'>): CloudAccess | null =>
  node.ownerId === ctx.userId && !looksOnly(ctx.role) ? 'manage' : null;

/** Whether the caller sees a to-do or a calendar, and may change it. */
export function accessTo(ctx: CloudCtx, row: { areaId: string | null; ownerId?: string | null }) {
  if (!row.areaId) return row.ownerId === ctx.userId ? 'edit' : null;
  const access = ctx.areas.get(row.areaId)?.access;
  if (!access) return null;
  return access === 'view' ? 'view' : 'edit';
}

/** Whether all of {@link amongAll} see a file: where it lies, or shared with them there or above. */
async function allSee(
  db: Executor,
  among: Among,
  node: CloudNodeRow,
  line: readonly CloudNodeRow[],
  now: Date,
): Promise<boolean> {
  const { areaId } = node;
  const left = among.people.filter((each) =>
    areaId ? !among.access(each, areaId) : node.ownerId !== each,
  );
  if (left.length === 0) return true;
  const shares = await db
    .select({ userId: cloudShares.userId })
    .from(cloudShares)
    .where(
      and(
        eq(cloudShares.kind, 'user'),
        inArray(cloudShares.userId, left),
        inArray(
          cloudShares.nodeId,
          line.map((each) => each.id),
        ),
        or(isNull(cloudShares.expiresAt), gt(cloudShares.expiresAt, now)),
      ),
    );
  const sharedWith = new Set(shares.map((each) => each.userId));
  return left.every((each) => sharedWith.has(each));
}

/** The caller's shares on these nodes, by node: what each gives. */
export async function sharedAccess(
  db: Executor,
  ctx: Pick<CloudCtx, 'userId' | 'role'>,
  nodeIds: readonly string[],
  now: Date,
): Promise<Map<string, CloudAccess>> {
  const result = new Map<string, CloudAccess>();
  if (nodeIds.length === 0) return result;
  const rows = await db
    .select({
      nodeId: cloudShares.nodeId,
      role: cloudShares.role,
      expiresAt: cloudShares.expiresAt,
    })
    .from(cloudShares)
    .where(
      and(
        eq(cloudShares.kind, 'user'),
        eq(cloudShares.userId, ctx.userId),
        inArray(cloudShares.nodeId, [...nodeIds]),
      ),
    );
  for (const row of rows) {
    if (row.expiresAt && row.expiresAt <= now) continue;
    const role = looksOnly(ctx.role) ? 'view' : row.role;
    const merged = strongerCloudAccess(result.get(row.nodeId) ?? null, role);
    if (merged) result.set(row.nodeId, merged);
  }
  return result;
}

interface NodeAccess {
  access: CloudAccess | null;
  /** The folders above it, nearest first. */
  chain: CloudNodeRow[];
  /**
   * Reached only through a share: the shared file or folder (itself or one above). The folders
   * above that one are not the caller's to see – not even their names.
   */
  sharedRoot: CloudNodeRow | null;
}

/** The caller's right on `node`: where it lies, and the shares on it and on the folders above. */
export async function accessOf(
  db: Executor,
  ctx: CloudCtx,
  node: CloudNodeRow,
  now: Date,
): Promise<NodeAccess> {
  const chain = await ancestorsOf(db, node);
  const line = [node, ...chain];
  if (ctx.among && !(await allSee(db, ctx.among, node, line, now)))
    return { access: null, chain, sharedRoot: null };
  // Seen by all: what the caller themselves may do there.
  const base = !ctx.among
    ? baseAccess(ctx, node)
    : node.areaId
      ? ctx.among.access(ctx.userId, node.areaId)
      : ownAccess(ctx, node);
  if (base === 'manage') return { access: base, chain, sharedRoot: null };
  const shares = await sharedAccess(
    db,
    ctx,
    line.map((each) => each.id),
    now,
  );
  let shared: CloudAccess | null = null;
  let sharedRoot: CloudNodeRow | null = null;
  for (const each of line) {
    const role = shares.get(each.id);
    if (!role) continue;
    shared = strongerCloudAccess(shared, role);
    // The outermost shared one is where the caller's view begins.
    sharedRoot = each;
  }
  return {
    access: strongerCloudAccess(base, shared),
    chain,
    sharedRoot: base ? null : sharedRoot,
  };
}

export interface LoadedNode extends NodeAccess {
  node: CloudNodeRow;
  ctx: CloudCtx;
  access: CloudAccess;
}

/**
 * The file or folder with the caller's right on it, or throws: 404 when it is not theirs to
 * see (or deleted, unless `deleted` asks for those), 403 below `min`.
 */
export async function loadNode(
  deps: Pick<CloudDeps, 'db' | 'clock'>,
  userId: string,
  nodeId: string,
  min: CloudAccess = 'view',
  { deleted = false }: { deleted?: boolean } = {},
): Promise<LoadedNode> {
  const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, nodeId));
  if (!node) throw nodeNotFound();
  // 404 for people outside the workspace, as for a file that is not there.
  const ctx = await cloudContext(deps.db, node.workspaceId, userId).catch((error: unknown) => {
    if (error instanceof Error && 'status' in error && error.status === 404) throw nodeNotFound();
    throw error;
  });
  if (Boolean(node.deletedAt) !== deleted) throw nodeNotFound();
  const found = await accessOf(deps.db, ctx, node, deps.clock.now());
  if (!found.access) throw nodeNotFound();
  if (!cloudAccessAtLeast(found.access, min)) throw noEditRight();
  return { ...found, access: found.access, node, ctx };
}

// ── People ──────────────────────────────────────────────────────────────────

/** Whoever's account is gone: their files and versions stay, without a name. */
const GONE_AUTHOR: Author = {
  id: 'deleted',
  name: 'Gelöschtes Konto',
  type: 'deleted',
  color: 'deleted',
};

/** Authors by account id, for the ids given (`null`s and unknown ids are left out). */
export async function authorsOf(
  db: Executor,
  ids: Iterable<string | null | undefined>,
): Promise<Map<string, Author>> {
  const wanted = [...new Set([...ids].filter((id): id is string => Boolean(id)))];
  const result = new Map<string, Author>();
  for (let at = 0; at < wanted.length; at += 500) {
    const rows = await db
      .select()
      .from(users)
      .where(inArray(users.id, wanted.slice(at, at + 500)));
    for (const row of rows) result.set(row.id, ownerAuthor(row));
  }
  return result;
}

export const authorIn = (authors: ReadonlyMap<string, Author>, id: string | null): Author =>
  (id && authors.get(id)) || GONE_AUTHOR;
