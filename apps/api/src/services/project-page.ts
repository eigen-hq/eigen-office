import { and, eq, inArray, isNull } from 'drizzle-orm';
import { CLOUD_NOTES_FOLDER, type CloudNode } from '@slider/shared';
import { cloudNodes, todoProjects, type TodoProjectRow } from '../db/schema';
import type { Executor } from '../db/client';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { loadNode } from './cloud/context';
import { storeUpload } from './cloud/files';
import { renameNode, trashNodes } from './cloud/nodes';
import { bytesOf, noteName } from './notes';

/*
 * A project's page („Übersicht“ in „Aufgaben“): what the project is about, written as an area's
 * Startseite is – a page among the place's pages (an area's top, one's own „Notizen“), found by
 * the project's `page_id`, not by its name. Made by the first words typed into it; named as the
 * project and renamed with it; deleted with it into „Papierkorb“.
 */

type ProjectRow = Pick<TodoProjectRow, 'id' | 'workspaceId' | 'areaId' | 'ownerId' | 'pageId'>;

/** The page's file: as the project – never „Startseite.md“, that one is the area's own. */
function pageFileName(name: string) {
  const title = noteName(name);
  return `${/^startseite$/i.test(title) ? `${title} (Projekt)` : title}.md`;
}

/**
 * The pages of these projects by project id: only those there and still in the project's place –
 * one in „Papierkorb“ or moved to another area is no longer the project's (brought back, it is).
 */
export async function projectPages(
  db: Executor,
  rows: readonly ProjectRow[],
): Promise<Map<string, string>> {
  const ids = rows.flatMap((row) => row.pageId ?? []);
  if (ids.length === 0) return new Map();
  const nodes = await db
    .select({ id: cloudNodes.id, areaId: cloudNodes.areaId, ownerId: cloudNodes.ownerId })
    .from(cloudNodes)
    .where(and(inArray(cloudNodes.id, ids), isNull(cloudNodes.deletedAt)));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return new Map(
    rows.flatMap((row): [string, string][] => {
      const node = row.pageId ? byId.get(row.pageId) : undefined;
      const here =
        node && node.areaId === row.areaId && (row.areaId || node.ownerId === row.ownerId);
      return here ? [[row.id, node.id]] : [];
    }),
  );
}

const pageOf = async (db: Executor, row: ProjectRow) =>
  (await projectPages(db, [row])).get(row.id) ?? null;

/**
 * Makes the project's page with what was typed. Someone made it meanwhile: 409, theirs stays (as
 * an area's Startseite). The caller has checked that one may edit the project.
 */
export async function makeProjectPage(
  deps: AppDeps,
  userId: string,
  row: TodoProjectRow,
  markdown: string,
  /** The app's own: made with it before, that one it is. */
  id?: string,
): Promise<CloudNode> {
  const taken = () =>
    new ApiError(409, 'cloud_conflict', 'Dieses Projekt hat inzwischen eine Übersicht.');
  const there = await pageOf(deps.db, row);
  if (there && there !== id) throw taken();
  const { node } = await storeUpload(
    deps,
    userId,
    row.workspaceId,
    {
      ...(id && { id }),
      name: pageFileName(row.name),
      ...(row.areaId ? { areaId: row.areaId } : { path: CLOUD_NOTES_FOLDER }),
      keepBoth: true,
      app: 'pages',
      namedByHand: true,
    },
    bytesOf(markdown),
  );
  const [held] = await deps.db
    .update(todoProjects)
    .set({ pageId: node.id, updatedAt: deps.clock.now() })
    .where(
      and(
        eq(todoProjects.id, row.id),
        row.pageId ? eq(todoProjects.pageId, row.pageId) : isNull(todoProjects.pageId),
      ),
    )
    .returning({ id: todoProjects.id });
  if (held) return node;
  // Two typed at once, or the project went: this one is nobody's page.
  await trashNodes(deps, userId, [node.id]);
  throw taken();
}

/** The project renamed: its page too, unless someone gave it a name of its own. */
export async function renameProjectPage(
  deps: AppDeps,
  userId: string,
  row: TodoProjectRow,
  name: string,
): Promise<void> {
  const pageId = await pageOf(deps.db, row);
  if (!pageId) return;
  try {
    const { node } = await loadNode(deps, userId, pageId, 'edit');
    const was = pageFileName(row.name).slice(0, -'.md'.length);
    // „Messe 2.md“: there was a „Messe.md“ as it was made.
    if (!node.name.startsWith(was) || !/^( \d+)?\.md$/.test(node.name.slice(was.length))) return;
    await renameNode(deps, userId, pageId, pageFileName(name));
  } catch (error) {
    // Another page has that name: it keeps its old one – the project shows its own either way.
    if (!(error instanceof ApiError)) throw error;
  }
}

/** The project goes: its page into „Papierkorb“, from where it comes back as a page of the place. */
export async function trashProjectPage(
  deps: AppDeps,
  userId: string,
  row: TodoProjectRow,
): Promise<void> {
  const pageId = await pageOf(deps.db, row);
  if (pageId) await trashNodes(deps, userId, [pageId]);
}
