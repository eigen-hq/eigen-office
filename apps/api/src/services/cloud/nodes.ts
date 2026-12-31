import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  CLOUD_MAX_DEPTH,
  CLOUD_NOTES_FOLDER,
  CLOUD_TRASH_DAYS,
  cloudAccessAtLeast,
  cloudExtension,
  canBeSlideTemplate,
  cloudExtensionsOf,
  CLOUD_SLIDE_TEMPLATES,
  cloudFileType,
  cloudFreeName,
  cloudNameKey,
  cloudNameSchema,
  isWriterMarkdown,
  strongerCloudAccess,
  type CloudAccess,
  type CloudApp,
  type CloudBatchResult,
  type CloudListing,
  type CloudLocation,
  type CloudAreaColor,
  type CloudNode,
  type CloudSearchQuery,
  type CloudSearchResult,
  type CloudPin,
  type CloudScope,
} from '@slider/shared';
import { withoutInlineTags } from '@slider/shared/page';
import { advisoryXactLock, type Executor } from '../../db/client';
import { deleteAttachments } from '../attachments';
import { attachmentsOf } from '../purge-attachments';
import {
  cloudNodes,
  cloudRecents,
  cloudShares,
  cloudPins,
  cloudStars,
  cloudVersions,
  decks,
  todoProjects,
  type CloudNodeRow,
} from '../../db/schema';
import { blobKeys } from '../../storage/blob-storage';
import { ApiError, badRequest, forbidden } from '../../http/errors';
import { deckBlobs, deleteBlobs } from '../blob-deletions';
import { DAY_MS } from '../retention-rules';
import { deckPermissions } from '../workspaces/roles';
import { toAreaDtos } from './areas';
import { fileBlobs } from './blobs';
import {
  accessOf,
  ancestorsOf,
  authorIn,
  authorsOf,
  baseAccess,
  cloudContext,
  loadNode,
  sharedAccess,
  type CloudCtx,
  type CloudDeps,
  looksOnly,
} from './context';
import { recordEvent } from './events';
import { dropPageCovers, pageCovers } from './page-covers';
import { healThumbnails, searchText } from './pictures';
import {
  asFile,
  assertDepth,
  descendantsOf,
  findByName,
  folderStats,
  isFileRow,
  live,
  nameKeys,
  nameTaken,
  PEEK,
  placeOf,
  resolveTarget,
  siblingsIn,
  targetName,
  toPeek,
  type Place,
  type Target,
} from './tree';

/**
 * Files and folders: listing them, and everything done to them short of their bytes – a new
 * folder, a new name, another place, the trash and the way back out of it.
 */

/** How many files „Zuletzt“ lists. */
const RECENT_LIMIT = 60;

// ── What a file looks like to the browser ───────────────────────────────────

interface DtoOptions {
  /** The caller's right on each row. */
  access: (row: CloudNodeRow) => CloudAccess;
  /** Where each lies – for lists across folders. */
  location?: boolean;
  /** The rows are in „Gelöscht“: folders count what was deleted with them. */
  trashed?: boolean;
}

/** The newest files lying directly in each folder, `PEEK` at most. */
async function peekInto(
  db: CloudDeps['db'],
  folderIds: readonly string[],
): Promise<Map<string, CloudNodeRow[]>> {
  const found = new Map<string, CloudNodeRow[]>();
  for (let at = 0; at < folderIds.length; at += 500) {
    const rows = await db
      .select()
      .from(cloudNodes)
      .where(
        and(
          inArray(cloudNodes.parentId, folderIds.slice(at, at + 500)),
          eq(cloudNodes.kind, 'file'),
          live,
          asFile,
        ),
      )
      .orderBy(desc(cloudNodes.updatedAt));
    for (const row of rows) {
      const list = found.get(row.parentId ?? '') ?? [];
      if (list.length < PEEK) found.set(row.parentId ?? '', [...list, row]);
    }
  }
  return found;
}

export async function toNodeDtos(
  deps: Pick<CloudDeps, 'db' | 'clock'>,
  ctx: CloudCtx,
  rows: readonly CloudNodeRow[],
  options: DtoOptions,
): Promise<CloudNode[]> {
  if (rows.length === 0) return [];
  const { db } = deps;
  const now = deps.clock.now();
  const ids = rows.map((row) => row.id);
  const folderIds = rows.filter((row) => row.kind === 'folder').map((row) => row.id);
  const [authors, pinned, starred, shares, stats] = await Promise.all([
    authorsOf(
      db,
      rows.flatMap((row) => [row.ownerId, row.updatedBy, row.deletedBy]),
    ),
    pinnedOf(db, ctx.userId, ids),
    starredOf(db, ctx.userId, ids),
    sharesOf(db, ids, now),
    folderStats(db, folderIds, { deleted: options.trashed }),
  ]);
  const locations = options.location ? await locationsOf(db, ctx, rows) : null;
  const peeks = options.trashed ? new Map<string, CloudNodeRow[]>() : await peekInto(db, folderIds);
  return rows.map((row) => {
    const folder = stats.get(row.id);
    const shared = shares.get(row.id);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      areaId: row.areaId,
      parentId: row.parentId,
      kind: row.kind,
      name: row.name,
      fileType: row.kind === 'file' ? cloudFileType(row.name, row.mimeType) : null,
      mimeType: row.mimeType,
      sizeBytes: folder ? folder.bytes : row.sizeBytes,
      fileCount: folder ? folder.files : null,
      color: row.color,
      app: row.app,
      ...(folder && !options.trashed
        ? {
            peek: (peeks.get(row.id) ?? []).map(toPeek),
          }
        : {}),
      versionId: row.currentVersionId,
      versionCount: row.versionCount,
      thumbnail: row.thumbnail === 'ready',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      updatedBy: authorIn(authors, row.updatedBy ?? row.ownerId),
      owner: authorIn(authors, row.ownerId),
      pinned: pinned.has(row.id),
      starred: starred.has(row.id),
      template: row.template,
      // Not settled yet (`note-names-backfill.ts`): its name stays.
      namedByHand: row.namedByHand ?? true,
      shared: { people: shared?.people ?? 0, link: shared?.link ?? false },
      deleted: row.deletedAt
        ? {
            at: row.deletedAt.toISOString(),
            by: authorIn(authors, row.deletedBy),
            daysLeft: Math.max(
              0,
              CLOUD_TRASH_DAYS - Math.floor((now.getTime() - row.deletedAt.getTime()) / DAY_MS),
            ),
          }
        : null,
      access: options.access(row),
      ...(locations ? { location: locations.get(row.id) } : {}),
    };
  });
}

async function pinnedOf(db: Executor, userId: string, ids: string[]): Promise<Set<string>> {
  const rows = await db
    .select({ nodeId: cloudPins.nodeId })
    .from(cloudPins)
    .where(and(eq(cloudPins.userId, userId), inArray(cloudPins.nodeId, ids)));
  return new Set(rows.map((row) => row.nodeId));
}

async function starredOf(db: Executor, userId: string, ids: string[]): Promise<Set<string>> {
  const rows = await db
    .select({ nodeId: cloudStars.nodeId })
    .from(cloudStars)
    .where(and(eq(cloudStars.userId, userId), inArray(cloudStars.nodeId, ids)));
  return new Set(rows.map((row) => row.nodeId));
}

/** The folders a person pinned to the side bar, in the order pinned – those they still see. */
export async function listPins(deps: CloudDeps, ctx: CloudCtx): Promise<CloudPin[]> {
  const rows = await deps.db
    .select({ node: cloudNodes })
    .from(cloudPins)
    .innerJoin(cloudNodes, eq(cloudNodes.id, cloudPins.nodeId))
    .where(and(eq(cloudPins.userId, ctx.userId), eq(cloudNodes.workspaceId, ctx.workspaceId), live))
    .orderBy(asc(cloudPins.createdAt));
  const nodes = rows.map((row) => row.node);
  const seen = await withAccess(deps, ctx, nodes);
  const visible = new Set(seen.rows.map((row) => row.id));
  return nodes
    .filter((node) => visible.has(node.id))
    .map((node) => {
      // Without a colour of its own a folder takes its area's – not the workspace's own.
      const area = node.areaId ? ctx.areas.get(node.areaId)?.row : undefined;
      const color = node.color ?? (area && !area.root && !area.top ? area.color : null);
      return { id: node.id, name: node.name, color: color as CloudPin['color'] };
    });
}

async function sharesOf(db: Executor, ids: string[], now: Date) {
  const rows = await db
    .select({
      nodeId: cloudShares.nodeId,
      kind: cloudShares.kind,
      expiresAt: cloudShares.expiresAt,
    })
    .from(cloudShares)
    .where(inArray(cloudShares.nodeId, ids));
  const result = new Map<string, { people: number; link: boolean }>();
  for (const row of rows) {
    if (row.expiresAt && row.expiresAt <= now) continue;
    const entry = result.get(row.nodeId) ?? { people: 0, link: false };
    if (row.kind === 'link') entry.link = true;
    else entry.people += 1;
    result.set(row.nodeId, entry);
  }
  return result;
}

/** Area and folders of each row. Rows the caller only reaches through a share say nothing. */
async function locationsOf(
  db: Executor,
  ctx: CloudCtx,
  rows: readonly CloudNodeRow[],
): Promise<Map<string, CloudLocation>> {
  const chains = new Map<string | null, { id: string; name: string }[]>([[null, []]]);
  const result = new Map<string, CloudLocation>();
  for (const row of rows) {
    const area = row.areaId ? ctx.areas.get(row.areaId) : undefined;
    if (!baseAccess(ctx, row)) {
      result.set(row.id, { areaId: null, areaName: null, areaColor: null, folders: [] });
      continue;
    }
    let folders = chains.get(row.parentId);
    if (!folders) {
      const chain = await ancestorsOf(db, row);
      folders = chain.reverse().map((each) => ({ id: each.id, name: each.name }));
      chains.set(row.parentId, folders);
    }
    result.set(row.id, {
      areaId: row.areaId,
      areaName: area?.row.name ?? null,
      areaColor: area?.row.color ?? null,
      folders,
    });
  }
  return result;
}

/** One row as the browser sees it, the caller's right worked out. */
export async function nodeDto(
  deps: Pick<CloudDeps, 'db' | 'clock'>,
  ctx: CloudCtx,
  row: CloudNodeRow,
  access?: CloudAccess,
): Promise<CloudNode> {
  const right = access ?? (await accessOf(deps.db, ctx, row, deps.clock.now())).access ?? 'view';
  const [dto] = await toNodeDtos(deps, ctx, [row], {
    access: () => right,
    trashed: Boolean(row.deletedAt),
  });
  if (!dto) throw new Error('A node has no DTO');
  return dto;
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
/** Folders first, then by name as people read them („Datei 2“ before „Datei 10“). */
export const byName = (a: Pick<CloudNode, 'kind' | 'name'>, b: Pick<CloudNode, 'kind' | 'name'>) =>
  a.kind === b.kind ? collator.compare(a.name, b.name) : a.kind === 'folder' ? -1 : 1;

// ── Lists ───────────────────────────────────────────────────────────────────

export async function listNodes(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
  query: { scope: CloudScope; folder?: string; area?: string; app?: CloudApp },
): Promise<CloudListing> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  if (query.scope === 'folder') return listFolder(deps, ctx, query);
  const across = {
    scope: query.scope,
    area: null,
    folder: null,
    path: [],
    sharedBy: null,
    access: 'view' as CloudAccess,
  };
  if (query.scope === 'trash') return { ...across, nodes: await listTrash(deps, ctx) };
  if (query.scope === 'recent')
    return { ...across, nodes: await listRecent(deps, ctx, query.area) };
  if (query.scope === 'starred') return { ...across, nodes: await listStarred(deps, ctx) };
  if (query.scope === 'fonts')
    return {
      ...across,
      nodes: await listOfKind(
        deps,
        ctx,
        inArray(cloudNodes.extension, cloudExtensionsOf('font')),
        (node) => node.fileType === 'font',
      ),
    };
  if (query.scope === 'slideTemplates')
    return {
      ...across,
      nodes: await listOfKind(
        deps,
        ctx,
        or(
          inArray(cloudNodes.extension, [...CLOUD_SLIDE_TEMPLATES]),
          // Marked – and still a presentation: a name typed anew may have made it something else.
          and(
            cloudNodes.template,
            inArray(cloudNodes.extension, cloudExtensionsOf('presentation')),
          ),
        ),
        (node) =>
          CLOUD_SLIDE_TEMPLATES.includes(cloudExtension(node.name)) ||
          (!!node.template && canBeSlideTemplate(node.name)),
      ),
    };
  if (query.scope === 'notes') return { ...across, nodes: await listNotes(deps, ctx, query.area) };
  if (query.scope === 'pages') return { ...across, nodes: await listPages(deps, ctx) };
  if (query.scope === 'shared') return { ...across, nodes: await listSharedWithMe(deps, ctx) };
  return { ...across, nodes: await listSharedByMe(deps, ctx) };
}

/**
 * A folder's (an area's, one's own top's) files – or, with `app`, what of that app lies there (a
 * place's pages): never both in one list.
 */
async function listFolder(
  deps: CloudDeps,
  ctx: CloudCtx,
  query: { folder?: string; area?: string; app?: CloudApp },
): Promise<CloudListing> {
  const target = await resolveTarget(deps, ctx, { parentId: query.folder, areaId: query.area });
  const lying = (await siblingsIn(deps.db, target.place))
    .filter((row) => (query.app ? row.app === query.app : isFileRow(row)))
    .sort(byName);
  // Among others (`amongAll`) of one's own top only what all of them see; inside a folder or an
  // area they see, that is everything.
  const ownTop = !target.folder && !target.area;
  const rows = ctx.among && ownTop ? (await withAccess(deps, ctx, lying)).rows : lying;
  healThumbnails(deps, rows);
  // A share on a single thing in here can only add to the folder's right.
  const own =
    target.access === 'manage'
      ? new Map<string, CloudAccess>()
      : await sharedAccess(
          deps.db,
          ctx,
          rows.map((row) => row.id),
          deps.clock.now(),
        );
  const dtos = await toNodeDtos(deps, ctx, rows, {
    access: (row) => strongerCloudAccess(target.access, own.get(row.id) ?? null) ?? target.access,
  });
  // A place's pages with the start of their words – the notes' rows and tiles show it.
  const nodes = query.app === 'pages' ? await withPageLooks(deps, rows, dtos) : dtos;
  // Above the shared folder nothing is the caller's to see – the path starts there.
  const above = target.folder ? [...target.chain].reverse().concat(target.folder) : [];
  const line = ctx.among ? (await withAccess(deps, ctx, above)).rows : above;
  const from = target.sharedRoot ? line.findIndex((each) => each.id === target.sharedRoot?.id) : 0;
  const path = line.slice(Math.max(0, from)).map((each) => ({ id: each.id, name: each.name }));
  const [area] = target.area ? await toAreaDtos(deps, ctx, [target.area.row]) : [];
  const sharedBy = target.sharedRoot
    ? authorIn(await authorsOf(deps.db, [target.sharedRoot.ownerId]), target.sharedRoot.ownerId)
    : null;
  if (target.folder) await touchRecent(deps.db, ctx.userId, target.folder.id, deps.clock.now());
  return {
    scope: 'folder',
    area: target.sharedRoot ? null : (area ?? null),
    folder: target.folder ? await nodeDto(deps, ctx, target.folder, target.access) : null,
    path,
    sharedBy,
    nodes,
    access: target.access,
  };
}

/** How much of a page's words a list shows of it: two full lines across a wide row. */
const EXCERPT_CHARS = 600;

/** A page's Markdown as words: links by their names, no marks of headings, lists, emphasis. */
const plainExcerpt = (text: string) =>
  withoutInlineTags(text)
    // Diagrams, code: no words to read (```mermaid, …); a drawing by what its handwriting says
    // (its `text` line, the last, `features/pages/lib/ink.ts`) – all on one line here (`searchText`).
    .replace(
      /```(\w*)[\s\S]*?```/g,
      (block, kind: string) =>
        ` ${(kind === 'ink' && /\stext \S+ (.*?)\s*`+$/.exec(block)?.[1]?.replaceAll(' / ', ' ')) || ''} `,
    )
    // What only says how something is shown (a widget's size, columns).
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // A page linked is named as it reads – without its `.md`.
    .replace(/\[\[[^\]|]*\|([^\]]*?)(?:\.md)?\]\]/g, '$1')
    .replace(/!?\[([^\]]*?)(?:\.md)?\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)(#{1,6}|>|[-*+]|\d+\.|- \[[ x]\])\s+/g, '$1')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EXCERPT_CHARS);

/** The pages among `nodes` with the start of their words (`searchText`, kept per version) and their own picture. */
async function withPageLooks(
  deps: CloudDeps,
  rows: readonly CloudNodeRow[],
  nodes: CloudNode[],
): Promise<CloudNode[]> {
  const pages = rows.filter(
    (row) => row.kind === 'file' && row.currentVersionId && isWriterMarkdown(row.name),
  );
  const versionIds = pages.flatMap((row) => (row.currentVersionId ? [row.currentVersionId] : []));
  const [first] = pages;
  if (!first) return nodes;
  const covers = await pageCovers(deps, first.workspaceId);
  const versions = new Map(
    (await deps.db.select().from(cloudVersions).where(inArray(cloudVersions.id, versionIds))).map(
      (version) => [version.id, version],
    ),
  );
  const excerpts = new Map<string, string>();
  await Promise.all(
    pages.map(async (row) => {
      const version = versions.get(row.currentVersionId ?? '');
      const text = version ? await searchText(deps, row, version, true) : undefined;
      if (text) excerpts.set(row.id, plainExcerpt(text));
    }),
  );
  return nodes.map((node) =>
    excerpts.has(node.id) || covers[node.id]
      ? { ...node, excerpt: excerpts.get(node.id), cover: covers[node.id] }
      : node,
  );
}

/** The rows the caller may see, each with their right; the others dropped. */
async function withAccess(
  deps: CloudDeps,
  ctx: CloudCtx,
  rows: readonly CloudNodeRow[],
): Promise<{ rows: CloudNodeRow[]; access: Map<string, CloudAccess> }> {
  const access = new Map<string, CloudAccess>();
  const kept: CloudNodeRow[] = [];
  const now = deps.clock.now();
  for (const row of rows) {
    const base = baseAccess(ctx, row);
    const right = base === 'manage' ? base : (await accessOf(deps.db, ctx, row, now)).access;
    if (!right) continue;
    access.set(row.id, right);
    kept.push(row);
  }
  return { rows: kept, access };
}

/**
 * Conditions for the living files in the areas open to the caller and in their own files – an
 * app's (pages and what is drawn on them) left out: no list across folders shows them as files.
 */
function reachable(ctx: CloudCtx, { pages = false }: { pages?: boolean } = {}) {
  const open = [...ctx.areas.values()].filter((area) => area.access).map((area) => area.row.id);
  // Who only looks has no files of their own.
  const own = looksOnly(ctx.role)
    ? sql`false`
    : and(isNull(cloudNodes.areaId), eq(cloudNodes.ownerId, ctx.userId));
  return and(
    eq(cloudNodes.workspaceId, ctx.workspaceId),
    live,
    // With `pages`, what belongs to „Seiten“ too – its pages and what is drawn on them.
    pages ? or(asFile, eq(cloudNodes.app, 'pages')) : asFile,
    open.length ? or(inArray(cloudNodes.areaId, open), own) : own,
  );
}

/** What lies there alone: an area's id, or `own`. */
const lyingIn = (ctx: CloudCtx, area: string | undefined) =>
  area === undefined
    ? undefined
    : area === 'own'
      ? and(isNull(cloudNodes.areaId), eq(cloudNodes.ownerId, ctx.userId))
      : eq(cloudNodes.areaId, area);

/** The folders notes lie in: „Notizen“ at the top of one's own files and of each area. */
async function notesFolders(db: Executor, where: SQL | undefined): Promise<Set<string>> {
  const tops = await db
    .select()
    .from(cloudNodes)
    .where(and(where, eq(cloudNodes.kind, 'folder'), isNull(cloudNodes.parentId)));
  // Names are sealed: compared here, not by SQL.
  const key = cloudNameKey(CLOUD_NOTES_FOLDER);
  return new Set(tops.filter((row) => cloudNameKey(row.name) === key).map((row) => row.id));
}

/** The pages the caller reaches – a project's „Übersicht“ stands with its to-dos, not among them. */
async function pagesReached(deps: CloudDeps, ctx: CloudCtx, where?: SQL) {
  const rows = await deps.db
    .select()
    .from(cloudNodes)
    .where(
      and(
        reachable(ctx, { pages: true }),
        eq(cloudNodes.app, 'pages'),
        eq(cloudNodes.kind, 'file'),
        where,
        sql`not exists (select 1 from ${todoProjects} where ${todoProjects.pageId} = ${cloudNodes.id})`,
      ),
    )
    .orderBy(desc(cloudNodes.updatedAt));
  return withAccess(
    deps,
    ctx,
    rows.filter((row) => isWriterMarkdown(row.name)),
  );
}

/** „Notizen“: one's own and those of the areas (or of one place), the last changed first. */
async function listNotes(deps: CloudDeps, ctx: CloudCtx, area?: string): Promise<CloudNode[]> {
  const inPlace = lyingIn(ctx, area);
  const folders = await notesFolders(deps.db, and(reachable(ctx, { pages: true }), inPlace));
  if (folders.size === 0) return [];
  const seen = await pagesReached(deps, ctx, inArray(cloudNodes.parentId, [...folders]));
  const nodes = await toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
  });
  return withPageLooks(deps, seen.rows, nodes);
}

/** What a page may link: every note and every page of an area, the last changed first. */
async function listPages(deps: CloudDeps, ctx: CloudCtx): Promise<CloudNode[]> {
  const seen = await pagesReached(deps, ctx);
  return toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
    location: true,
  });
}

/**
 * „Zuletzt“: what the caller opened, and what changed where they work – the newest of both
 * first. Files only; folders are places, not work. With `area` (an area's id, or `own`) only what
 * lies there: the newest of that place, not what is left of the newest of all.
 */
async function listRecent(deps: CloudDeps, ctx: CloudCtx, area?: string): Promise<CloudNode[]> {
  const inPlace = lyingIn(ctx, area);
  const [opened, changed] = await Promise.all([
    deps.db
      .select({ node: cloudNodes, at: cloudRecents.at })
      .from(cloudRecents)
      .innerJoin(cloudNodes, eq(cloudNodes.id, cloudRecents.nodeId))
      .where(
        and(
          eq(cloudRecents.userId, ctx.userId),
          eq(cloudNodes.workspaceId, ctx.workspaceId),
          eq(cloudNodes.kind, 'file'),
          live,
          asFile,
          inPlace,
        ),
      )
      .orderBy(desc(cloudRecents.at))
      .limit(RECENT_LIMIT),
    deps.db
      .select()
      .from(cloudNodes)
      .where(and(reachable(ctx), eq(cloudNodes.kind, 'file'), inPlace))
      .orderBy(desc(cloudNodes.updatedAt))
      .limit(RECENT_LIMIT),
  ]);
  const at = new Map<string, number>();
  const rows = new Map<string, CloudNodeRow>();
  for (const row of changed) {
    rows.set(row.id, row);
    at.set(row.id, row.updatedAt.getTime());
  }
  for (const { node, at: openedAt } of opened) {
    rows.set(node.id, node);
    at.set(node.id, Math.max(at.get(node.id) ?? 0, openedAt.getTime()));
  }
  const sorted = [...rows.values()]
    .sort((a, b) => (at.get(b.id) ?? 0) - (at.get(a.id) ?? 0))
    .slice(0, RECENT_LIMIT);
  const seen = await withAccess(deps, ctx, sorted);
  healThumbnails(deps, seen.rows);
  const nodes = await toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
    location: true,
  });
  return nodes.map((node) => ({
    ...node,
    recentAt: new Date(at.get(node.id) ?? Date.parse(node.updatedAt)).toISOString(),
  }));
}

/** „Favoriten“: what the caller marked and still sees, the last marked first. */
async function listStarred(deps: CloudDeps, ctx: CloudCtx): Promise<CloudNode[]> {
  const rows = await deps.db
    .select({ node: cloudNodes })
    .from(cloudStars)
    .innerJoin(cloudNodes, eq(cloudNodes.id, cloudStars.nodeId))
    .where(
      and(
        eq(cloudStars.userId, ctx.userId),
        eq(cloudNodes.workspaceId, ctx.workspaceId),
        live,
        asFile,
      ),
    )
    .orderBy(desc(cloudStars.createdAt));
  const seen = await withAccess(
    deps,
    ctx,
    rows.map((row) => row.node),
  );
  healThumbnails(deps, seen.rows);
  return toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
    location: true,
  });
}

/**
 * „Bibliothek“: every file of one kind the caller reaches, whatever folder it lies in – their own,
 * the open areas' and those shared with them one by one (in a shared folder: found there). By name.
 */
async function listOfKind(
  deps: CloudDeps,
  ctx: CloudCtx,
  /** Which files, asked of the database – and of one shared by hand, already read. */
  where: SQL | undefined,
  isOne: (node: CloudNode) => boolean,
): Promise<CloudNode[]> {
  const rows = await deps.db
    .select()
    .from(cloudNodes)
    .where(and(reachable(ctx), eq(cloudNodes.kind, 'file'), where));
  const seen = await withAccess(deps, ctx, rows);
  healThumbnails(deps, seen.rows);
  const own = await toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
    location: true,
  });
  const have = new Set(own.map((node) => node.id));
  // Looked at among everything else: still new under „Geteilt“.
  const shared = (await listSharedWithMe(deps, ctx)).filter(
    (node) => node.kind === 'file' && isOne(node) && !have.has(node.id),
  );
  return [...own, ...shared].sort((a, b) => collator.compare(a.name, b.name));
}

/** What others shared with the caller. */
async function listSharedWithMe(deps: CloudDeps, ctx: CloudCtx): Promise<CloudNode[]> {
  const now = deps.clock.now();
  const rows = await deps.db
    .select({ node: cloudNodes, share: cloudShares })
    .from(cloudShares)
    .innerJoin(cloudNodes, eq(cloudNodes.id, cloudShares.nodeId))
    .where(
      and(
        eq(cloudShares.kind, 'user'),
        eq(cloudShares.userId, ctx.userId),
        eq(cloudShares.workspaceId, ctx.workspaceId),
        live,
      ),
    )
    .orderBy(desc(cloudShares.createdAt));
  const valid = rows.filter((row) => !row.share.expiresAt || row.share.expiresAt > now);
  const access = new Map<string, CloudAccess>();
  const nodes = new Map<string, CloudNodeRow>();
  for (const row of valid) {
    nodes.set(row.node.id, row.node);
    access.set(
      row.node.id,
      strongerCloudAccess(access.get(row.node.id) ?? null, row.share.role) ?? 'view',
    );
  }
  return toNodeDtos(deps, ctx, [...nodes.values()], {
    access: (row) => access.get(row.id) ?? 'view',
    location: true,
  });
}

/** What the caller shared: with people or by link. */
async function listSharedByMe(deps: CloudDeps, ctx: CloudCtx): Promise<CloudNode[]> {
  const rows = await deps.db
    .select({ node: cloudNodes })
    .from(cloudShares)
    .innerJoin(cloudNodes, eq(cloudNodes.id, cloudShares.nodeId))
    .where(
      and(
        eq(cloudShares.createdBy, ctx.userId),
        eq(cloudShares.workspaceId, ctx.workspaceId),
        live,
      ),
    )
    .orderBy(desc(cloudShares.createdAt));
  const unique = [...new Map(rows.map((row) => [row.node.id, row.node])).values()];
  const seen = await withAccess(deps, ctx, unique);
  return toNodeDtos(deps, ctx, seen.rows, {
    access: (row) => seen.access.get(row.id) ?? 'view',
    location: true,
  });
}

/** What the caller may do in „Gelöscht“ with each row they see there, by id: it is theirs to change. */
async function trashRights(
  db: Executor,
  ctx: CloudCtx,
  rows: readonly CloudNodeRow[],
  now: Date,
): Promise<Map<string, CloudAccess>> {
  const rights = new Map<string, CloudAccess>();
  for (const row of rows) {
    const base = baseAccess(ctx, row);
    if (base && cloudAccessAtLeast(base, 'edit')) {
      rights.set(row.id, base);
      continue;
    }
    // Deleted from someone else's files through a share: whoever deleted it gets it back – while
    // a share still lets them change it, not once it was taken back.
    if (row.deletedBy !== ctx.userId) continue;
    const { access } = await accessOf(db, ctx, row, now);
    if (cloudAccessAtLeast(access, 'edit')) rights.set(row.id, 'edit');
  }
  return rights;
}

/** What was deleted in the workspace – not what went along inside it. */
const trashedRoots = (db: Executor, workspaceId: string) =>
  db
    .select()
    .from(cloudNodes)
    .where(
      and(
        eq(cloudNodes.workspaceId, workspaceId),
        isNotNull(cloudNodes.deletedAt),
        eq(cloudNodes.deletedRootId, cloudNodes.id),
      ),
    );

/** „Gelöscht“, newest first. */
async function listTrash(deps: CloudDeps, ctx: CloudCtx): Promise<CloudNode[]> {
  const rows = await trashedRoots(deps.db, ctx.workspaceId).orderBy(desc(cloudNodes.deletedAt));
  const rights = await trashRights(deps.db, ctx, rows, deps.clock.now());
  const mine = rows.filter((row) => rights.has(row.id));
  return toNodeDtos(deps, ctx, mine, {
    access: (row) => rights.get(row.id) ?? 'view',
    location: true,
    trashed: true,
  });
}

// ── Opened last, pins ───────────────────────────────────────────────────────

export async function touchRecent(
  db: Executor,
  userId: string,
  nodeId: string,
  now: Date,
): Promise<void> {
  await db
    .insert(cloudRecents)
    .values({ userId, nodeId, at: now })
    .onConflictDoUpdate({ target: [cloudRecents.userId, cloudRecents.nodeId], set: { at: now } });
}

/** „Anpinnen“ / „Lösen“: a folder in the side bar, each person's own. */
export async function setPin(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
  pinned: boolean,
): Promise<CloudNode> {
  const { node, ctx, access } = await loadNode(deps, userId, nodeId);
  if (node.kind !== 'folder') throw badRequest('Anpinnen lassen sich nur Ordner.');
  if (pinned) {
    await deps.db
      .insert(cloudPins)
      .values({ userId, nodeId, createdAt: deps.clock.now() })
      .onConflictDoNothing();
  } else {
    await deps.db
      .delete(cloudPins)
      .where(and(eq(cloudPins.userId, userId), eq(cloudPins.nodeId, nodeId)));
  }
  return nodeDto(deps, ctx, node, access);
}

/** „Zu Favoriten“ / „Aus Favoriten entfernen“: a file or folder, each person's own. */
export async function setStar(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
  starred: boolean,
): Promise<CloudNode> {
  const { node, ctx, access } = await loadNode(deps, userId, nodeId);
  if (!isFileRow(node))
    throw badRequest('Zu den Favoriten lassen sich nur Dateien und Ordner legen.');
  if (starred) {
    await deps.db
      .insert(cloudStars)
      .values({ userId, nodeId, createdAt: deps.clock.now() })
      .onConflictDoNothing();
  } else {
    await deps.db
      .delete(cloudStars)
      .where(and(eq(cloudStars.userId, userId), eq(cloudStars.nodeId, nodeId)));
  }
  return nodeDto(deps, ctx, node, access);
}

// ── Folders, names ──────────────────────────────────────────────────────────

/** What an app made under an id of its own and sends again: it never got the answer. */
export async function madeBefore(
  deps: CloudDeps,
  userId: string,
  id: string | undefined,
): Promise<CloudNode | null> {
  if (!id) return null;
  const [known] = await deps.db
    .select({ id: cloudNodes.id })
    .from(cloudNodes)
    .where(eq(cloudNodes.id, id));
  if (!known) return null;
  const { node, ctx, access } = await loadNode(deps, userId, id, 'edit');
  return nodeDto(deps, ctx, node, access);
}

export async function createFolder(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
  input: {
    /** Its own, where the app gave it one: there already, it is that one. */
    id?: string;
    name: string;
    numbered?: boolean;
    parentId?: string | null;
    areaId?: string | null;
  },
): Promise<CloudNode> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const before = await madeBefore(deps, userId, input.id);
  if (before) return before;
  const target = await resolveTarget(deps, ctx, input, 'edit');
  assertDepth(target);
  const siblings = await siblingsIn(deps.db, target.place);
  if (!input.numbered && findByName(siblings, input.name)) throw nameTaken(input.name);
  const name = cloudFreeName(input.name, nameKeys(siblings));
  const row = await insertFolder(
    deps.db,
    target.place,
    name,
    userId,
    deps.clock.now(),
    null,
    input.id,
  );
  await recordEvent(
    deps.db,
    { kind: 'folder_created', actorId: userId, node: row, workspaceId, name: row.name },
    deps.clock.now(),
  );
  return nodeDto(deps, ctx, row, target.access);
}

export async function insertFolder(
  db: Executor,
  place: Place,
  name: string,
  /** Who makes it; `null`: the server, for someone whose account is gone. */
  userId: string | null,
  now: Date,
  app: CloudApp | null = null,
  id: string = crypto.randomUUID(),
): Promise<CloudNodeRow> {
  const [row] = await db
    .insert(cloudNodes)
    .values({
      id,
      workspaceId: place.workspaceId,
      areaId: place.areaId,
      // In someone's own files it is theirs, whoever made it there.
      ownerId: place.areaId ? userId : place.ownerId,
      parentId: place.parentId,
      kind: 'folder',
      app,
      name,
      createdAt: now,
      updatedAt: now,
      updatedBy: userId,
    })
    .returning();
  if (!row) throw new Error('Folder insert returned nothing');
  return row;
}

export const placeKey = (place: Place) =>
  `cloud:${place.workspaceId}:${place.parentId ?? place.areaId ?? place.ownerId ?? ''}`;

/** The folders of `path` under `target`, made where they are missing; the innermost as target. */
export async function ensurePath(
  deps: CloudDeps,
  ctx: CloudCtx,
  target: Target,
  path: string,
  userId: string,
  app: CloudApp | null,
): Promise<Target> {
  const names = path
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (names.length > CLOUD_MAX_DEPTH) throw badRequest('Der Ordner ist zu tief verschachtelt.');
  let current = target;
  for (const raw of names) {
    const name = cloudNameSchema.parse(raw);
    assertDepth(current);
    const folder = await deps.db.transaction(async (tx) => {
      await advisoryXactLock(tx, placeKey(current.place));
      const existing = findByName(await siblingsIn(tx, current.place), name);
      if (existing && existing.kind !== 'folder') throw nameTaken(name);
      // Never into a folder of an app the new file is not of („Notizen“ of „Seiten“): the files'
      // lists, their counts and sync hide it, and all in it. A page may go into a plain folder.
      if (existing?.app && existing.app !== app) throw nameTaken(name);
      return (
        existing ?? (await insertFolder(tx, current.place, name, userId, deps.clock.now(), app))
      );
    });
    current = await resolveTarget(deps, ctx, { parentId: folder.id }, 'edit');
  }
  return current;
}

/** `fromText`: a note called by its first heading or line – one named by hand keeps its name. */
export async function renameNode(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
  name: string,
  fromText = false,
): Promise<CloudNode> {
  const { node, ctx, access } = await loadNode(deps, userId, nodeId, 'edit');
  // Called by hand as it is called already: from now on it keeps that name.
  if (name === node.name && !fromText && node.namedByHand === false) {
    await deps.db.update(cloudNodes).set({ namedByHand: true }).where(eq(cloudNodes.id, node.id));
    return nodeDto(deps, ctx, { ...node, namedByHand: true }, access);
  }
  if (name === node.name || (fromText && node.namedByHand !== false))
    return nodeDto(deps, ctx, node, access);
  const siblings = await siblingsIn(deps.db, placeOf(node));
  if (findByName(siblings, name, node.id)) throw nameTaken(name);
  const now = deps.clock.now();
  const [row] = await deps.db
    .update(cloudNodes)
    .set({
      name,
      namedByHand: !fromText,
      extension: node.kind === 'file' ? cloudExtension(name) : '',
      updatedAt: now,
      updatedBy: userId,
    })
    .where(eq(cloudNodes.id, node.id))
    .returning();
  if (!row) throw new Error('Rename returned nothing');
  await recordEvent(
    deps.db,
    {
      kind: 'renamed',
      actorId: userId,
      node: row,
      workspaceId: row.workspaceId,
      name: row.name,
      detail: node.name,
      groupKey: null,
    },
    now,
  );
  return nodeDto(deps, ctx, row, access);
}

/** A folder's colour, for everyone who sees it; `null` takes it off. */
export async function setNodeColor(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
  color: CloudAreaColor | null,
): Promise<CloudNode> {
  const { node, ctx, access } = await loadNode(deps, userId, nodeId, 'edit');
  if (node.kind !== 'folder') throw badRequest('Nur Ordner haben eine Farbe.');
  const [row] = await deps.db
    .update(cloudNodes)
    .set({ color })
    .where(eq(cloudNodes.id, node.id))
    .returning();
  if (!row) throw new Error('Colour returned nothing');
  return nodeDto(deps, ctx, row, access);
}

/** „Als Vorlage verwenden“: a presentation in „Bibliothek“ › „Folien“ for everyone who sees it. */
export async function setNodeTemplate(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
  template: boolean,
): Promise<CloudNode> {
  const { node, ctx, access } = await loadNode(deps, userId, nodeId, 'edit');
  if (node.kind !== 'file' || (template && !canBeSlideTemplate(node.name)))
    throw badRequest('Nur Präsentationen lassen sich als Vorlage verwenden.');
  const [row] = await deps.db
    .update(cloudNodes)
    .set({ template })
    .where(eq(cloudNodes.id, node.id))
    .returning();
  if (!row) throw new Error('Template returned nothing');
  return nodeDto(deps, ctx, row, access);
}

// ── Several at once ─────────────────────────────────────────────────────────

/** Runs `each` for every id; what it throws becomes a line in `skipped`. */
export async function batch(
  ids: readonly string[],
  each: (id: string) => Promise<CloudNode | null>,
): Promise<CloudBatchResult> {
  const nodes: CloudNode[] = [];
  const skipped: CloudBatchResult['skipped'] = [];
  for (const id of [...new Set(ids)]) {
    try {
      const node = await each(id);
      if (node) nodes.push(node);
    } catch (error) {
      if (!(error instanceof Error) || !('status' in error)) throw error;
      skipped.push({ id, name: '', reason: error.message });
    }
  }
  return { nodes, skipped };
}

/**
 * A presentation is its file: taking it out of its place – to another area or someone's own
 * files, into „Gelöscht“, gone for good – is for whom Slider lets delete it and say who sees it
 * (its owner and the admins, `DELETE /decks/:id`), not for everyone who may change the area.
 * Throws for `node` when it is such a file, or a folder with one in it (in „Gelöscht“ too).
 * A presentation already in Slider's trash keeps its own place there, to come back from: it
 * holds up a move or a delete no longer – but going for good (`forGood`) takes it along
 * (`purgeRow`), so there it is its owner's still.
 */
async function assertDecksOwn(
  db: Executor,
  ctx: CloudCtx,
  node: CloudNodeRow,
  forGood = false,
): Promise<void> {
  const inside =
    node.kind === 'folder' ? await descendantsOf(db, [node.id], { deleted: true }) : [];
  const ids = [node.id, ...inside.filter((each) => each.kind === 'file').map((each) => each.id)];
  for (let at = 0; at < ids.length; at += 500) {
    const found = await db
      .select({ ownerId: decks.ownerId, isTemplate: decks.isTemplate })
      .from(decks)
      .where(
        and(
          inArray(decks.cloudNodeId, ids.slice(at, at + 500)),
          forGood ? undefined : isNull(decks.deletedAt),
        ),
      );
    if (found.every((deck) => deckPermissions(ctx.role, deck, ctx.userId).canManage)) continue;
    throw forbidden(
      node.kind === 'folder'
        ? `In „${node.name}“ liegt eine Präsentation, die nur die Person, die sie angelegt hat, und Admins verschieben oder löschen.`
        : `„${node.name}“ verschieben oder löschen nur die Person, die die Präsentation angelegt hat, und Admins.`,
    );
  }
}

/**
 * Where a node moved or copied goes. A note put into an area goes into that area's „Notizen“ (made
 * if missing), among its notes, not among its pages. One's own pages are all notes: at the top of
 * one's files no list would show them.
 */
export async function targetOf(
  deps: CloudDeps,
  ctx: CloudCtx,
  input: { parentId?: string | null; areaId?: string | null },
  node: Pick<CloudNodeRow, 'app' | 'kind' | 'parentId'>,
  userId: string,
): Promise<Target> {
  const target = await resolveTarget(deps, ctx, input, 'edit');
  if (node.app !== 'pages' || node.kind !== 'file' || target.folder) return target;
  return !target.place.areaId || (await isNote(deps.db, node))
    ? ensurePath(deps, ctx, target, CLOUD_NOTES_FOLDER, userId, 'pages')
    : target;
}

/** Whether a page is a note: it lies in a place's „Notizen“. */
const isNote = async (db: Executor, node: Pick<CloudNodeRow, 'parentId'>) =>
  node.parentId !== null &&
  (await notesFolders(db, eq(cloudNodes.id, node.parentId))).has(node.parentId);

export async function moveNodes(
  deps: CloudDeps,
  userId: string,
  input: { ids: string[]; parentId?: string | null; areaId?: string | null },
): Promise<CloudBatchResult> {
  let workspaceId: string | null = null;
  return batch(input.ids, async (id) => {
    const { node, ctx } = await loadNode(deps, userId, id, 'edit');
    workspaceId ??= node.workspaceId;
    if (node.workspaceId !== workspaceId) {
      throw badRequest('Verschieben geht nur innerhalb eines Workspace.');
    }
    const target = await targetOf(deps, ctx, input, node, userId);
    const here = placeOf(node);
    if (
      here.parentId === target.place.parentId &&
      here.areaId === target.place.areaId &&
      here.ownerId === target.place.ownerId
    ) {
      return nodeDto(deps, ctx, node);
    }
    // Shared with the caller, not theirs: it may be sorted where it lies, not taken out of its
    // owner's files or its area (the owner would lose it, without a trace).
    if (
      !cloudAccessAtLeast(baseAccess(ctx, node), 'edit') &&
      (here.areaId !== target.place.areaId || here.ownerId !== target.place.ownerId)
    ) {
      throw badRequest(`„${node.name}“ ist mit dir geteilt und bleibt, wo es liegt.`);
    }
    // Elsewhere, a presentation is seen by others: its owner's to decide (`followPlace`).
    if (here.areaId !== target.place.areaId || here.ownerId !== target.place.ownerId) {
      await assertDecksOwn(deps.db, ctx, node);
    }
    if (node.kind === 'folder') {
      const line = [target.folder, ...target.chain].map((each) => each?.id);
      if (line.includes(node.id)) {
        throw badRequest(`„${node.name}“ kann nicht in sich selbst verschoben werden.`);
      }
      // With the folders it brings along: else moves would stack them deeper than any walk up
      // the tree looks. They come level by level, a parent before what is in it.
      const level = new Map([[node.id, 0]]);
      let height = 0;
      for (const each of await descendantsOf(deps.db, [node.id], { deleted: true })) {
        // What lies in „Gelöscht“ does not stand in anyone's way.
        if (each.kind !== 'folder' || each.deletedAt) continue;
        const at = (level.get(each.parentId ?? '') ?? 0) + 1;
        level.set(each.id, at);
        height = Math.max(height, at);
      }
      assertDepth(target, 1 + height);
    }
    const siblings = await siblingsIn(deps.db, target.place);
    if (findByName(siblings, node.name)) {
      throw badRequest(`„${node.name}“ gibt es in „${targetName(ctx, target)}“ schon.`);
    }
    const now = deps.clock.now();
    const space = {
      areaId: target.place.areaId,
      ...(target.place.areaId ? {} : { ownerId: target.place.ownerId }),
    };
    const [row] = await deps.db
      .update(cloudNodes)
      .set({ ...space, parentId: target.place.parentId, updatedAt: now, updatedBy: userId })
      .where(eq(cloudNodes.id, node.id))
      .returning();
    if (!row) throw new Error('Move returned nothing');
    // Into another area (or out of one): everything in it goes along.
    if (node.kind === 'folder' && (here.areaId !== space.areaId || !space.areaId)) {
      const inside = await descendantsOf(deps.db, [node.id], { deleted: true });
      for (let at = 0; at < inside.length; at += 500) {
        await deps.db
          .update(cloudNodes)
          .set(space)
          .where(
            inArray(
              cloudNodes.id,
              inside.slice(at, at + 500).map((each) => each.id),
            ),
          );
      }
    }
    await recordEvent(
      deps.db,
      {
        kind: 'moved',
        actorId: userId,
        node: row,
        workspaceId: row.workspaceId,
        name: row.name,
        detail: targetName(ctx, target),
        groupKey: `moved:${target.place.parentId ?? target.place.areaId ?? 'own'}`,
      },
      now,
    );
    return nodeDto(deps, ctx, row);
  });
}

/** Into „Gelöscht“: it and everything in it, for `CLOUD_TRASH_DAYS`. */
export async function trashNodes(
  deps: CloudDeps,
  userId: string,
  ids: string[],
): Promise<CloudBatchResult> {
  return batch(ids, async (id) => {
    const [exists] = await deps.db
      .select({ deletedAt: cloudNodes.deletedAt })
      .from(cloudNodes)
      .where(eq(cloudNodes.id, id));
    // Went along with its folder a moment ago (both were picked): nothing more to do.
    if (exists?.deletedAt) return null;
    const { node, ctx, access } = await loadNode(deps, userId, id, 'edit');
    await assertDecksOwn(deps.db, ctx, node);
    const now = deps.clock.now();
    const inside = node.kind === 'folder' ? await descendantsOf(deps.db, [node.id]) : [];
    const all = [node.id, ...inside.map((each) => each.id)];
    for (let at = 0; at < all.length; at += 500) {
      await deps.db
        .update(cloudNodes)
        .set({ deletedAt: now, deletedBy: userId, deletedRootId: node.id })
        .where(and(inArray(cloudNodes.id, all.slice(at, at + 500)), live));
      // One trash for both apps: the presentations whose files these are lie in Slider's too.
      await deps.db
        .update(decks)
        .set({ deletedAt: now, deletedBy: userId })
        .where(and(inArray(decks.cloudNodeId, all.slice(at, at + 500)), isNull(decks.deletedAt)));
    }
    await recordEvent(
      deps.db,
      {
        kind: 'deleted',
        actorId: userId,
        node,
        workspaceId: node.workspaceId,
        name: node.name,
      },
      now,
    );
    return nodeDto(
      deps,
      ctx,
      { ...node, deletedAt: now, deletedBy: userId, deletedRootId: node.id },
      access,
    );
  });
}

/** A deleted file or folder with the caller's right to bring it back, or throws. */
async function loadTrashed(deps: CloudDeps, userId: string, id: string) {
  const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, id));
  if (!node?.deletedAt || node.deletedRootId !== node.id) {
    throw badRequest('Das liegt nicht (mehr) im Papierkorb.');
  }
  const ctx = await cloudContext(deps.db, node.workspaceId, userId);
  const access = (await trashRights(deps.db, ctx, [node], deps.clock.now())).get(node.id);
  if (!access) throw badRequest('Das liegt nicht (mehr) im Papierkorb.');
  return { node, ctx, access };
}

/** Back to where it was – or, with that folder gone, to the top of its area. */
export async function restoreNodes(
  deps: CloudDeps,
  userId: string,
  ids: string[],
): Promise<CloudBatchResult> {
  return batch(ids, async (id) => {
    const [known] = await deps.db
      .select({ deletedAt: cloudNodes.deletedAt })
      .from(cloudNodes)
      .where(eq(cloudNodes.id, id));
    // Back already – asked for again, the answer lost: that is what was wanted.
    if (known && !known.deletedAt) {
      const back = await loadNode(deps, userId, id);
      return nodeDto(deps, back.ctx, back.node, back.access);
    }
    const { node, ctx, access } = await loadTrashed(deps, userId, id);
    let parentId = node.parentId;
    if (parentId) {
      const [parent] = await deps.db
        .select({ deletedAt: cloudNodes.deletedAt })
        .from(cloudNodes)
        .where(eq(cloudNodes.id, parentId));
      if (!parent || parent.deletedAt) parentId = null;
    }
    const siblings = await siblingsIn(deps.db, { ...placeOf(node), parentId });
    const name = cloudFreeName(node.name, nameKeys(siblings));
    const now = deps.clock.now();
    const back = await deps.db
      .update(cloudNodes)
      .set({ deletedAt: null, deletedBy: null, deletedRootId: null })
      .where(eq(cloudNodes.deletedRootId, node.id))
      .returning({ id: cloudNodes.id });
    // … and their presentations with them, out of Slider's trash.
    for (let at = 0; at < back.length; at += 500) {
      await deps.db
        .update(decks)
        .set({ deletedAt: null, deletedBy: null })
        .where(
          inArray(
            decks.cloudNodeId,
            back.slice(at, at + 500).map((each) => each.id),
          ),
        );
    }
    const [row] = await deps.db
      .update(cloudNodes)
      .set({ parentId, name })
      .where(eq(cloudNodes.id, node.id))
      .returning();
    if (!row) throw new Error('Restore returned nothing');
    await recordEvent(
      deps.db,
      { kind: 'restored', actorId: userId, node: row, workspaceId: row.workspaceId, name },
      now,
    );
    return nodeDto(deps, ctx, row, access);
  });
}

/**
 * Gone for good, bytes and all. Whoever deleted it may, and whoever manages where it lay.
 * Resolves with the ids that went.
 */
export async function purgeNodes(
  deps: CloudDeps,
  userId: string,
  ids: string[],
): Promise<CloudBatchResult & { purged: string[] }> {
  const purged: string[] = [];
  const result = await batch(ids, async (id) => {
    const [known] = await deps.db
      .select({ id: cloudNodes.id })
      .from(cloudNodes)
      .where(eq(cloudNodes.id, id));
    // Gone already – asked for again, the answer lost.
    if (!known) {
      purged.push(id);
      return null;
    }
    const { node, ctx, access } = await loadTrashed(deps, userId, id);
    // Deleted through a share: back it may come, gone for good only by whom it belongs to.
    const own = cloudAccessAtLeast(baseAccess(ctx, node), 'edit');
    if (access !== 'manage' && !(own && node.deletedBy === userId)) {
      throw badRequest(
        `„${node.name}“ löscht endgültig, wer es gelöscht hat oder den Bereich verwaltet.`,
      );
    }
    await assertDecksOwn(deps.db, ctx, node, true);
    await recordEvent(
      deps.db,
      { kind: 'purged', actorId: userId, node, workspaceId: node.workspaceId, name: node.name },
      deps.clock.now(),
    );
    await purgeRow(deps, node);
    purged.push(node.id);
    return null;
  });
  return { ...result, purged };
}

/** Removes the row (and, through it, everything in it) and every byte of its files. */
export async function purgeRow(
  deps: Pick<CloudDeps, 'db' | 'storage' | 'log'>,
  node: CloudNodeRow,
): Promise<void> {
  const inside =
    node.kind === 'folder' ? await descendantsOf(deps.db, [node.id], { deleted: true }) : [];
  const files = [node, ...inside].filter((each) => each.kind === 'file');
  const blobs = await fileBlobs(
    deps.db,
    node.workspaceId,
    files.map((file) => file.id),
  );
  // The files on their comments and AI chats: nothing points at them once the rows are gone.
  const attached = await attachmentsOf(deps.db, { nodeIds: files.map((file) => file.id) });
  // A presentation is its file: gone for good here, it is gone in Slider.
  const gone: string[] = [];
  for (let at = 0; at < files.length; at += 500) {
    const rows = await deps.db
      .delete(decks)
      .where(
        inArray(
          decks.cloudNodeId,
          files.slice(at, at + 500).map((file) => file.id),
        ),
      )
      .returning({ id: decks.id });
    gone.push(...rows.map((row) => row.id));
  }
  await deps.db.delete(cloudNodes).where(eq(cloudNodes.id, node.id));
  await deleteBlobs(deps, blobs);
  for (const id of gone) await deleteBlobs(deps, deckBlobs(blobKeys.deckPrefix(id)));
  await deleteAttachments(deps, attached);
  await dropPageCovers(
    deps,
    node.workspaceId,
    files.map((file) => file.id),
  );
}

/**
 * „Papierkorb leeren“: everything the caller may delete for good – of `only`, where the app says
 * what lay there as it was asked: sent later, what came in since stays.
 */
export async function emptyTrash(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
  only?: readonly string[],
): Promise<{ purged: number; skipped: CloudBatchResult['skipped'] }> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const seen = only && new Set(only);
  const rows = (await trashedRoots(deps.db, workspaceId)).filter(
    (row) => !seen || seen.has(row.id),
  );
  let purged = 0;
  const skipped: CloudBatchResult['skipped'] = [];
  const rights = await trashRights(deps.db, ctx, rows, deps.clock.now());
  for (const row of rows) {
    const access = rights.get(row.id) ?? null;
    // As `purgeNodes`: deleted through a share it may come back, gone for good only by whom
    // it belongs to.
    const own = cloudAccessAtLeast(baseAccess(ctx, row), 'edit');
    if (access !== 'manage' && !(own && row.deletedBy === userId)) continue;
    // … and presentations by whom Slider lets delete them: left there, and said why.
    try {
      await assertDecksOwn(deps.db, ctx, row, true);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 403) throw error;
      skipped.push({ id: row.id, name: row.name, reason: error.message });
      continue;
    }
    await purgeRow(deps, row);
    purged += 1;
  }
  return { purged, skipped };
}

// ── Search ──────────────────────────────────────────────────────────────────

/**
 * Files, folders and pages by name, everywhere the caller may look. Names are sealed, so they are
 * read and matched here: every word of the query must be in the name; names starting with it
 * come first, then the most recently changed. `in=all` adds what the files say after the names;
 * `area` and `owner` narrow where it lies and whose it is before anything is matched.
 */
export async function searchNodes(
  deps: CloudDeps,
  userId: string,
  workspaceId: string,
  query: Pick<CloudSearchQuery, 'q' | 'limit' | 'area' | 'owner'> & {
    in?: CloudSearchQuery['in'];
  },
): Promise<CloudSearchResult> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const words = cloudNameKey(query.q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return { nodes: [], more: false };
  const shared = await deps.db
    .select({ node: cloudNodes })
    .from(cloudShares)
    .innerJoin(cloudNodes, eq(cloudNodes.id, cloudShares.nodeId))
    .where(
      and(
        eq(cloudShares.kind, 'user'),
        eq(cloudShares.userId, userId),
        eq(cloudShares.workspaceId, workspaceId),
        live,
      ),
    );
  const sharedRoots = shared.map((row) => row.node);
  const sharedInside = await descendantsOf(
    deps.db,
    sharedRoots.filter((row) => row.kind === 'folder').map((row) => row.id),
  );
  const candidates = new Map<string, CloudNodeRow>();
  // Files and pages – a Startseite, its sub-pages, one's own; what is drawn on a page is found
  // through its page.
  const searchable = (row: CloudNodeRow) =>
    isFileRow(row) || (row.app === 'pages' && row.kind === 'file' && isWriterMarkdown(row.name));
  for (const row of [...sharedRoots, ...sharedInside]) {
    if (searchable(row)) candidates.set(row.id, row);
  }
  const own = await deps.db
    .select()
    .from(cloudNodes)
    .where(reachable(ctx, { pages: true }));
  const reached = new Set(own.map((row) => row.id));
  for (const row of own) if (searchable(row)) candidates.set(row.id, row);
  const where = (row: CloudNodeRow) =>
    query.area === undefined
      ? true
      : query.area === 'own'
        ? row.areaId === null && row.ownerId === userId
        : query.area === 'shared'
          ? !reached.has(row.id)
          : row.areaId === query.area;
  const narrowed = [...candidates.values()].filter(
    (row) => where(row) && (query.owner === undefined || row.ownerId === query.owner),
  );

  if (query.in === 'text') return searchInText(deps, ctx, narrowed, words, query);
  const byName = await searchInNames(deps, ctx, narrowed, words, query);
  if (query.in !== 'all') return byName;
  // Both: what is called so first, then what says so – each thing once. The names fill the page
  // already: no file read for nothing – there may be more.
  if (byName.nodes.length >= query.limit) return { ...byName, more: true };
  const named = new Set(byName.nodes.map((node) => node.id));
  const said = await searchInText(
    deps,
    ctx,
    narrowed.filter((row) => !named.has(row.id)),
    words,
    { limit: query.limit - byName.nodes.length },
  );
  return {
    nodes: [...byName.nodes, ...said.nodes],
    more: byName.more || said.more,
    snippets: said.snippets,
    pending: said.pending,
  };
}

/** The search in names: every word in the name; names starting with the first come first. */
async function searchInNames(
  deps: CloudDeps,
  ctx: CloudCtx,
  candidates: readonly CloudNodeRow[],
  words: readonly string[],
  query: { limit: number },
): Promise<CloudSearchResult> {
  const first = words[0] ?? '';
  const matches = candidates
    .map((row) => ({ row, key: cloudNameKey(row.name) }))
    .filter(({ key }) => words.every((word) => key.includes(word)))
    .sort(
      (a, b) =>
        Number(b.key.startsWith(first)) - Number(a.key.startsWith(first)) ||
        b.row.updatedAt.getTime() - a.row.updatedAt.getTime(),
    );
  // Among others (`amongAll`) what they do not all see goes first: it neither fills the page nor
  // counts as „more“.
  const open = ctx.among
    ? (
        await withAccess(
          deps,
          ctx,
          matches.map((match) => match.row),
        )
      ).rows
    : matches.map((match) => match.row);
  const seen = await withAccess(deps, ctx, open.slice(0, query.limit));
  return {
    nodes: await toNodeDtos(deps, ctx, seen.rows, {
      access: (row) => seen.access.get(row.id) ?? 'view',
      location: true,
    }),
    more: open.length > query.limit,
  };
}

/** Files looked through per search in what they say, the newest first. */
const TEXT_SEARCH_FILES = 600;
/** How long one search reads files not read yet; the rest waits for the next one. */
const TEXT_SEARCH_READ_MS = 4000;
const SNIPPET_BEFORE = 40;
const SNIPPET_CHARS = 140;

/**
 * The search in what files say: every word must stand in the file's text. A file's text is read
 * once and kept (`searchText`); what is not read within the time is `pending` – the page asks
 * again, and each time more is read.
 */
async function searchInText(
  deps: CloudDeps,
  ctx: CloudCtx,
  candidates: readonly CloudNodeRow[],
  words: readonly string[],
  query: { limit: number },
): Promise<CloudSearchResult> {
  const files = candidates
    .filter((row) => row.kind === 'file' && row.currentVersionId)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, TEXT_SEARCH_FILES);
  // Only what the caller may see is read at all.
  const seen = await withAccess(deps, ctx, files);
  const versionIds = seen.rows.flatMap((row) =>
    row.currentVersionId ? [row.currentVersionId] : [],
  );
  const versions = new Map(
    (versionIds.length
      ? await deps.db.select().from(cloudVersions).where(inArray(cloudVersions.id, versionIds))
      : []
    ).map((version) => [version.id, version]),
  );
  const until = Date.now() + TEXT_SEARCH_READ_MS;
  const matches: CloudNodeRow[] = [];
  const snippets: Record<string, string> = {};
  let pending = false;
  for (const row of seen.rows) {
    const version = versions.get(row.currentVersionId ?? '');
    if (!version) continue;
    const text = await searchText(deps, row, version, Date.now() < until);
    if (text === undefined) {
      pending = true;
      continue;
    }
    const key = cloudNameKey(text);
    if (!words.every((word) => key.includes(word))) continue;
    matches.push(row);
    const at = Math.max(0, key.indexOf(words[0] ?? '') - SNIPPET_BEFORE);
    snippets[row.id] =
      (at > 0 ? '… ' : '') +
      text.slice(at, at + SNIPPET_CHARS).trim() +
      (at + SNIPPET_CHARS < text.length ? ' …' : '');
  }
  const page = matches.slice(0, query.limit);
  return {
    nodes: await toNodeDtos(deps, ctx, page, {
      access: (row) => seen.access.get(row.id) ?? 'view',
      location: true,
    }),
    more: matches.length > query.limit,
    snippets: Object.fromEntries(page.map((row) => [row.id, snippets[row.id] ?? ''])),
    pending,
  };
}
