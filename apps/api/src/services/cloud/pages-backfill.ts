import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { cloudNameKey } from '@slider/shared';
import type { Database } from '../../db/client';
import { cloudNodes, cloudVersions, type CloudNodeRow } from '../../db/schema';
import type { Logger } from '../../logger';
import type { BlobStorage } from '../../storage/blob-storage';

/*
 * Pages from before they belonged to „Seiten“ (`cloud_nodes.app`): their files get the mark once,
 * so the files' lists stop showing them. Nothing recorded who made a `.md`, so only what is
 * provably a page is marked: a `Startseite.md` where the app made one – at an area's top, or in
 * one's own folder „Notizen“ at the top of one's files – and the `.md` files beside it (its block
 * „Unterseiten“ listed them as its pages; „Notizen“ also when nothing but pages lies in it), and
 * – read from those pages, on and on –
 * the pages and diagrams they link (`[[file:<id>|<name>]]`) in the same place's realm (the same
 * area, or the same person's own files). An uploaded `.md` nobody links stays a file.
 *
 * Pages in the Papierkorb are marked too, so one restored comes back as a page – a Startseite
 * there makes no place a home, though: the files beside one deleted stay files.
 *
 * Once per workspace: one that has a node of an app already is left alone, so a file linked
 * from a page later is never taken from the files by a restart.
 */

const HOME = cloudNameKey('Startseite.md');
const NOTES = cloudNameKey('Notizen');
const PAGE_EXTENSIONS = new Set(['md', 'markdown']);
const DIAGRAM_EXTENSION = 'diagram';
/** A page larger than this is not read for its links. */
const MAX_PAGE_BYTES = 4 * 1024 ** 2;
const FILE_LINK = /\[\[file:([0-9a-f-]{36})\|[^\]\n}]+\][\]}]/g;

interface PagesBackfillOptions {
  db: Database;
  storage: BlobStorage;
  log: Logger;
}

const isPage = (row: CloudNodeRow) => row.kind === 'file' && PAGE_EXTENSIONS.has(row.extension);
/** Same area, or both in the same person's own files. */
const sameRealm = (a: CloudNodeRow, b: CloudNodeRow) =>
  a.areaId ? a.areaId === b.areaId : !b.areaId && a.ownerId === b.ownerId;

/** The ids of what in this workspace is a page (or drawn on one), by the rules above. */
function pagesAmong(
  rows: readonly CloudNodeRow[],
  linksOf: (page: CloudNodeRow) => Promise<string[]>,
): Promise<Set<string>> {
  return (async () => {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const children = new Map<string, CloudNodeRow[]>();
    for (const row of rows) {
      if (!row.parentId) continue;
      children.set(row.parentId, [...(children.get(row.parentId) ?? []), row]);
    }
    const below = (id: string): CloudNodeRow[] =>
      (children.get(id) ?? []).flatMap((child) => [child, ...below(child.id)]);

    const marked = new Set<string>();
    const queue: CloudNodeRow[] = [];
    const take = (row: CloudNodeRow) => {
      if (marked.has(row.id)) return;
      marked.add(row.id);
      if (isPage(row)) queue.push(row);
    };
    /** One's own „Notizen“ at the top of one's files. */
    const isNotes = (row: CloudNodeRow | undefined) =>
      !!row &&
      row.kind === 'folder' &&
      !row.areaId &&
      !row.parentId &&
      cloudNameKey(row.name) === NOTES;
    /** Where the app made a Startseite: an area's top, one's own „Notizen“ – never any folder. */
    const homeAt = (row: CloudNodeRow) =>
      row.parentId
        ? isNotes(byId.get(row.parentId))
          ? row.parentId
          : null
        : row.areaId
          ? `area:${row.areaId}`
          : null;
    const placeOf = (row: CloudNodeRow) =>
      row.parentId ?? (row.areaId ? `area:${row.areaId}` : `own:${row.ownerId ?? ''}`);
    const homes = new Set(
      rows
        .filter((row) => isPage(row) && !row.deletedAt && cloudNameKey(row.name) === HOME)
        .map(homeAt)
        .filter((place): place is string => place !== null),
    );
    for (const row of rows) {
      if (isPage(row) && homes.has(placeOf(row))) take(row);
      if (isNotes(row) && homes.has(row.id)) {
        const inside = below(row.id);
        const onlyPages = inside.every(
          (each) => each.kind === 'folder' || isPage(each) || each.extension === DIAGRAM_EXTENSION,
        );
        if (onlyPages) {
          marked.add(row.id);
          for (const each of inside) marked.add(each.id);
        }
      }
    }
    while (queue.length > 0) {
      const page = queue.shift() as CloudNodeRow;
      for (const id of await linksOf(page)) {
        const target = byId.get(id);
        if (!target || target.kind !== 'file' || !sameRealm(page, target)) continue;
        if (isPage(target) || target.extension === DIAGRAM_EXTENSION) take(target);
      }
    }
    return marked;
  })();
}

export async function backfillPageNodes({ db, storage, log }: PagesBackfillOptions): Promise<void> {
  const done = new Set(
    (
      await db
        .selectDistinct({ workspaceId: cloudNodes.workspaceId })
        .from(cloudNodes)
        .where(isNotNull(cloudNodes.app))
    ).map((row) => row.workspaceId),
  );
  const candidates = await db
    .selectDistinct({ workspaceId: cloudNodes.workspaceId })
    .from(cloudNodes)
    .where(inArray(cloudNodes.extension, [...PAGE_EXTENSIONS]));
  for (const { workspaceId } of candidates) {
    if (done.has(workspaceId)) continue;
    const rows = await db.select().from(cloudNodes).where(eq(cloudNodes.workspaceId, workspaceId));
    const linksOf = async (page: CloudNodeRow): Promise<string[]> => {
      if (!page.currentVersionId) return [];
      const [version] = await db
        .select({ storageKey: cloudVersions.storageKey, sizeBytes: cloudVersions.sizeBytes })
        .from(cloudVersions)
        .where(eq(cloudVersions.id, page.currentVersionId));
      if (!version || version.sizeBytes > MAX_PAGE_BYTES) return [];
      const bytes = await storage.get(version.storageKey).catch(() => null);
      if (!bytes) return [];
      const text = new TextDecoder().decode(bytes);
      return [...text.matchAll(FILE_LINK)].map((match) => match[1] as string);
    };
    const marked = [...(await pagesAmong(rows, linksOf))];
    for (let at = 0; at < marked.length; at += 500) {
      await db
        .update(cloudNodes)
        .set({ app: 'pages', namedByHand: null })
        .where(and(inArray(cloudNodes.id, marked.slice(at, at + 500)), isNull(cloudNodes.app)));
    }
    if (marked.length > 0) {
      log.info(`Pages: ${marked.length} nodes of workspace ${workspaceId} now belong to „Seiten“`);
    }
  }
}
