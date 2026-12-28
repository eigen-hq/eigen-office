import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { CLOUD_NOTES_FOLDER, cloudFreeName, isWriterMarkdown } from '@slider/shared';
import { advisoryXactLock, type Database } from '../../db/client';
import {
  cloudNodes,
  cloudVersions,
  instanceSettings,
  todoProjects,
  type CloudNodeRow,
} from '../../db/schema';
import type { Logger } from '../../logger';
import type { BlobStorage } from '../../storage/blob-storage';
import { insertFolder, placeKey } from './nodes';
import { findByName, nameKeys, placeOf, siblingsIn } from './tree';

/*
 * An area's notes lay among its pages, at its top, until 2026-12-28; now they lie in its „Notizen“
 * and the top holds its Startseite and the pages under it. Told apart once, as the server starts: a
 * page made from another one („/Seite“, an agent's) is linked there, a note is linked nowhere. An
 * area whose own page lists its pages (`{{unterseiten}}`) keeps them all: they are reached there. So
 * does one with a page whose file is gone: what it linked is not known. A deleted one goes along –
 * the notes' „Papierkorb“ has it, brought back it is a note.
 */

const DONE = 'area_notes_apart';
const HOME_PAGE = 'startseite.md';
const LINKED = /\[\[file:([0-9a-f-]{36})\|/g;
const LISTS_PAGES = /\{\{\s*unterseiten\s*\}\}/;

export async function backfillAreaNotes({
  db,
  storage,
  log,
}: {
  db: Database;
  storage: BlobStorage;
  log: Logger;
}): Promise<void> {
  const [done] = await db.select().from(instanceSettings).where(eq(instanceSettings.key, DONE));
  if (done) return;
  const projects = await db
    .select({ pageId: todoProjects.pageId })
    .from(todoProjects)
    .where(isNotNull(todoProjects.pageId));
  const overviews = new Set(projects.map((each) => each.pageId));
  const pages = await db
    .select({ node: cloudNodes, storageKey: cloudVersions.storageKey })
    .from(cloudNodes)
    .leftJoin(cloudVersions, eq(cloudVersions.id, cloudNodes.currentVersionId))
    .where(and(eq(cloudNodes.app, 'pages'), eq(cloudNodes.kind, 'file')));

  const linked = new Set<string>();
  /** The areas with a page that lists the pages beside it, or may. */
  const listing = new Set<string>();
  for (const { node, storageKey } of pages) {
    if (!storageKey || !isWriterMarkdown(node.name)) continue;
    // Storage that does not answer ends it here: asked again at the next start, nothing guessed.
    const bytes = await storage.get(storageKey);
    if (!bytes) {
      if (node.areaId) listing.add(node.areaId);
      continue;
    }
    const text = new TextDecoder().decode(bytes);
    for (const [, id] of text.matchAll(LINKED)) if (id && id !== node.id) linked.add(id);
    if (node.areaId && !node.parentId && !node.deletedAt && LISTS_PAGES.test(text))
      listing.add(node.areaId);
  }

  const notes = pages
    .map((each) => each.node)
    .filter(
      (node) =>
        node.areaId !== null &&
        node.parentId === null &&
        isWriterMarkdown(node.name) &&
        node.name.toLowerCase() !== HOME_PAGE &&
        !linked.has(node.id) &&
        !overviews.has(node.id) &&
        !listing.has(node.areaId),
    );
  let moved = 0;
  for (const note of notes) if (await putIntoNotes(db, note)) moved += 1;
  await db.insert(instanceSettings).values({ key: DONE, value: '1' }).onConflictDoNothing();
  if (moved > 0) log.info(`Notes: ${moved} of the areas' pages are notes, moved into „Notizen“`);
}

/** Into its area's „Notizen“, made if missing; not when a file of that name stands in the way. */
async function putIntoNotes(db: Database, note: CloudNodeRow): Promise<boolean> {
  const top = placeOf(note);
  return db.transaction(async (tx) => {
    await advisoryXactLock(tx, placeKey(top));
    const found = findByName(await siblingsIn(tx, top), CLOUD_NOTES_FOLDER);
    if (found && found.kind !== 'folder') return false;
    const folder =
      found ?? (await insertFolder(tx, top, CLOUD_NOTES_FOLDER, note.ownerId, new Date(), 'pages'));
    const beside = nameKeys(await siblingsIn(tx, { ...top, parentId: folder.id }));
    await tx
      .update(cloudNodes)
      .set({ parentId: folder.id, name: cloudFreeName(note.name, beside) })
      // Moved meanwhile: it lies where someone put it.
      .where(and(eq(cloudNodes.id, note.id), isNull(cloudNodes.parentId)));
    return true;
  });
}
