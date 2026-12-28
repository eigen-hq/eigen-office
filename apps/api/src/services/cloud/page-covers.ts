import {
  cloudAccessAtLeast,
  isWriterMarkdown,
  type CloudPageCard,
  type MailboxCover,
} from '@slider/shared';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { headCovers } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { badRequest } from '../../http/errors';
import { deleteBlobs, storageBlobs } from '../blob-deletions';
import {
  drawCover,
  dropCover,
  keyOf,
  listCovers,
  presetCover,
  type CoverHead,
} from '../mailbox-covers';
import { loadNode, type CloudDeps } from './context';

/*
 * A page's own picture (the user, 2026-12-25): over its head and in its widget on other pages, one
 * for all who see it – kept as an area's, in `head_covers` (`page:<id>`, no `userId`).
 */

const PAGE_HEAD = 'page:';
const pageHead = (node: { id: string; workspaceId: string }): CoverHead => ({
  workspaceId: node.workspaceId,
  userId: null,
  head: `${PAGE_HEAD}${node.id}`,
});

/** `GET /cloud/nodes/:id/card`: what its widget shows – looked at only, it is not „Zuletzt“. */
export async function pageCard(
  deps: CloudDeps,
  userId: string,
  nodeId: string,
): Promise<CloudPageCard> {
  const { node, access } = await loadNode(deps, userId, nodeId);
  const covers = await listCovers(deps, node.workspaceId, null, pageHead(node).head);
  return {
    name: node.name,
    areaId: node.areaId,
    cover: covers[''] ?? null,
    canEdit: cloudAccessAtLeast(access, 'edit'),
  };
}

/** The pages' own pictures in a workspace, by their ids. */
export const pageCovers = (deps: Pick<CloudDeps, 'db'>, workspaceId: string) =>
  listCovers(deps, workspaceId, null, PAGE_HEAD);

/** The page whose picture `userId` may change: who may write it. */
async function coveredPage(deps: CloudDeps, userId: string, nodeId: string) {
  const { node } = await loadNode(deps, userId, nodeId, 'edit');
  if (node.kind !== 'file' || !isWriterMarkdown(node.name))
    throw badRequest('Nur eine Seite hat ein eigenes Bild.');
  return node;
}

/** `PUT /cloud/nodes/:id/cover`: an upload of one's own or one of the app's banners. */
export async function setPageCover(
  deps: AppDeps,
  userId: string,
  nodeId: string,
  input: { bytes: Uint8Array } | { preset: string },
): Promise<MailboxCover> {
  const node = await coveredPage(deps, userId, nodeId);
  return 'preset' in input
    ? presetCover(deps, pageHead(node), input.preset)
    : drawCover(
        deps,
        pageHead(node),
        input.bytes,
        `pages/${node.id}/cover-${crypto.randomUUID()}.jpg`,
      );
}

/** `DELETE /cloud/nodes/:id/cover`: none again. */
export async function deletePageCover(deps: AppDeps, userId: string, nodeId: string) {
  await dropCover(deps, pageHead(await coveredPage(deps, userId, nodeId)));
}

/** The pictures of files gone for good, rows and blobs. */
export async function dropPageCovers(
  deps: Pick<CloudDeps, 'db' | 'storage' | 'log'>,
  workspaceId: string,
  ids: readonly string[],
): Promise<void> {
  for (let at = 0; at < ids.length; at += 500) {
    const rows = await deps.db
      .delete(headCovers)
      .where(
        and(
          eq(headCovers.workspaceId, workspaceId),
          isNull(headCovers.userId),
          inArray(
            headCovers.head,
            ids.slice(at, at + 500).map((id) => `${PAGE_HEAD}${id}`),
          ),
        ),
      )
      .returning({ cover: headCovers.cover });
    await deleteBlobs(deps, storageBlobs(rows.flatMap((row) => keyOf(row.cover) ?? [])));
  }
}
