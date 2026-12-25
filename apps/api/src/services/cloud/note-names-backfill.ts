import { and, eq, isNull } from 'drizzle-orm';
import { readPage } from '@slider/shared/page';
import type { Database } from '../../db/client';
import { cloudNodes, cloudVersions } from '../../db/schema';
import type { Logger } from '../../logger';
import type { BlobStorage } from '../../storage/blob-storage';

/*
 * Notes from before it was kept whether someone named them (`cloud_nodes.named_by_hand`, null on
 * them since migration 0238): asked once, each, as the editor asked until then every time a note was
 * opened. One called as its first heading or line reads, or not called anything yet, goes on
 * following its text; any other name was given by someone and stays.
 */

/** What a page is called while no one named it. */
const UNNAMED = /^(Neue Notiz|Neue Seite)( \d+)?$/;
/** A name cut from a longer line is at least this long (`MAX_TITLE`, 120, without its marks). */
const CUT_FROM = 80;
/** A page larger than this is not read: its name stays. */
const MAX_PAGE_BYTES = 4 * 1024 ** 2;
/** What a drawing's handwriting says: its `text` line (`features/pages/lib/ink.ts`). */
const INK_WORDS = /^text \S+ (.*)$/m;

/** Letters and digits alone: a name may not hold what its line does. */
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether the page is called as its text says – `name` without its ending. */
export function followsItsText(name: string, markdown: string): boolean {
  if (UNNAMED.test(name)) return true;
  const page = readPage(
    markdown.split(/\r?\n/).map((text, index) => ({ id: String(index), text })),
  );
  const lines: string[] = [];
  let first = true;
  page.forEach((block) => {
    const text =
      block.type.name === 'rawBlock'
        ? (INK_WORDS.exec(String(block.attrs.text))?.[1]?.split(' / ')[0] ?? '')
        : block.textBetween(0, block.content.size, '\n');
    if (!bare(text)) return;
    const heading = block.type.name === 'heading' && block.attrs.level === 1;
    // Its first line, a list's or quote's as a whole or its first alone; and every heading 1.
    if (first || heading) lines.push(text, text.trim().split('\n')[0] ?? '');
    first = false;
  });
  // „… 2“: beside another of that name.
  const names = [bare(name), bare(name.replace(/ \d+$/, ''))].filter(Boolean);
  return lines
    .map(bare)
    .some((line) =>
      names.some((each) => line === each || (each.length >= CUT_FROM && line.startsWith(each))),
    );
}

export async function backfillNoteNames({
  db,
  storage,
  log,
}: {
  db: Database;
  storage: BlobStorage;
  log: Logger;
}): Promise<void> {
  const pages = await db
    .select({
      id: cloudNodes.id,
      name: cloudNodes.name,
      storageKey: cloudVersions.storageKey,
      sizeBytes: cloudVersions.sizeBytes,
    })
    .from(cloudNodes)
    .leftJoin(cloudVersions, eq(cloudVersions.id, cloudNodes.currentVersionId))
    .where(and(isNull(cloudNodes.namedByHand), eq(cloudNodes.app, 'pages')));
  for (const page of pages) {
    const bytes =
      page.storageKey && (page.sizeBytes ?? 0) <= MAX_PAGE_BYTES
        ? await storage.get(page.storageKey).catch(() => null)
        : null;
    const name = page.name.replace(/\.(md|markdown)$/i, '');
    const follows = followsItsText(name, bytes ? new TextDecoder().decode(bytes) : '');
    await db
      .update(cloudNodes)
      .set({ namedByHand: !follows })
      // Renamed meanwhile: that has settled it.
      .where(and(eq(cloudNodes.id, page.id), isNull(cloudNodes.namedByHand)));
  }
  if (pages.length > 0)
    log.info(`Notes: how ${pages.length} older ones got their names is settled`);
}
