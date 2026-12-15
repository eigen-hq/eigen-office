import {
  CLOUD_INLINE_IMAGES,
  CLOUD_INLINE_VIDEO,
  cloudExtension,
  stockPhotoUrl,
} from '@slider/shared';
import {
  lineSteps,
  readCover,
  writeCover,
  type PageCover,
  type SetPageCoverInput,
} from '@slider/shared/page';
import type { AppDeps } from '../deps';
import { badRequest, notFound } from '../http/errors';
import { loadNode } from './cloud/context';
import { trashNodes } from './cloud/nodes';
import { editDocument, pageFileLines, type DocumentLive } from './documents';
import { findPhoto, trackPhoto } from './stock-photos';

/*
 * A page's „Hintergrundbild“ set (`PUT /documents/:id/cover`): written into its file's front
 * matter as one step of the file (`@slider/shared/page` › `cover.ts`), so whoever has the page
 * open hears it as any other step – and the open page's own writing keeps it (`page-live.ts`).
 */

/** Wide enough for a wide window at twice its pixels; the service scales it. */
const COVER_WIDTH = 2400;

const pageGone = () => notFound('Diese Seite gibt es nicht (mehr).');

export async function setPageCover(
  deps: AppDeps,
  live: DocumentLive,
  userId: string,
  pageId: string,
  input: SetPageCoverInput,
): Promise<PageCover | null> {
  const { node } = await loadNode(deps, userId, pageId, 'edit');
  if (node.app !== 'pages') throw pageGone();
  const file = await pageFileLines(deps, pageId);
  const was = readCover(file.lines.map((line) => line.text));

  let cover: PageCover | null;
  if ('remove' in input) cover = null;
  else if ('photoId' in input) {
    const photo = await findPhoto(deps, node.workspaceId, input.photoId);
    // Shown from the service itself (hotlinked), as it asks; it hears the photo was taken.
    cover = { url: stockPhotoUrl(photo, COVER_WIDTH), credit: photo.credit };
    void trackPhoto(deps, node.workspaceId, photo);
  } else if ('fileId' in input) {
    const { node: taken } = await loadNode(deps, userId, input.fileId, 'view');
    const extension = cloudExtension(taken.name);
    const video = CLOUD_INLINE_VIDEO.has(extension);
    if (
      taken.workspaceId !== node.workspaceId ||
      taken.kind !== 'file' ||
      !(video || CLOUD_INLINE_IMAGES.has(extension))
    ) {
      throw badRequest('Als Hintergrundbild geht ein Bild oder ein Video.');
    }
    cover = video
      ? { fileId: taken.id, video: true, motion: input.motion ?? 'loop' }
      : { fileId: taken.id };
  } else {
    if (!was || !('fileId' in was) || !was.video) {
      throw badRequest('Nur ein Video spielt so oder so.');
    }
    cover = { ...was, motion: input.motion };
  }

  const out = writeCover(file.lines, cover);
  await editDocument(deps, live, userId, pageId, {
    operations: lineSteps(file.lines, out),
    clientEditId: crypto.randomUUID(),
  });

  // A picture or video put up for the page alone (beside it, the page's own) goes when another
  // takes its place – into the trash, from where it comes back.
  if (was && 'fileId' in was && !(cover && 'fileId' in cover && cover.fileId === was.fileId)) {
    const old = await loadNode(deps, userId, was.fileId, 'edit').catch(() => null);
    if (old && old.node.app === 'pages' && !old.node.deletedAt) {
      await trashNodes(deps, userId, [old.node.id]).catch((error: unknown) =>
        deps.log.warn(`Page ${pageId}: the cover it had stayed`, error),
      );
    }
  }
  return cover;
}
