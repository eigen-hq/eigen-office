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
import type { StockPhotoRecord } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, notFound } from '../http/errors';
import { loadNode } from './cloud/context';
import { trashNodes } from './cloud/nodes';
import { editDocument, FileMovedOn, pageFileLines, type DocumentLive } from './documents';
import { findPhoto, trackPhoto } from './stock-photos';

/*
 * A page's „Hintergrundbild“ set (`PUT /documents/:id/cover`): written into its file's front
 * matter as one step of the file (`@slider/shared/page` › `cover.ts`), so whoever has the page
 * open hears it as any other step – and the open page's own writing keeps it (`page-live.ts`).
 */

/** Wide enough for a wide window at twice its pixels; the service scales it. */
const COVER_WIDTH = 2400;

const pageGone = () => notFound('Diese Seite gibt es nicht (mehr).');

/** A photo of the workspace's service as a page's cover: shown from there (hotlinked), as it asks. */
export const photoCover = (photo: StockPhotoRecord): PageCover => ({
  url: stockPhotoUrl(photo, COVER_WIDTH),
  credit: photo.credit,
});

export async function setPageCover(
  deps: AppDeps,
  live: DocumentLive,
  userId: string,
  pageId: string,
  input: SetPageCoverInput,
): Promise<PageCover | null> {
  const { node } = await loadNode(deps, userId, pageId, 'edit');
  if (node.app !== 'pages') throw pageGone();
  // The photo found (and its service told) once, whatever is retried below.
  const photo = 'photoId' in input ? await findPhoto(deps, node.workspaceId, input.photoId) : null;
  let file: { fileId: string; video: boolean; own: boolean } | null = null;
  if ('fileId' in input) {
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
    file = { fileId: taken.id, video, own: taken.app === 'pages' };
  }

  // Onto the file as it is: typed into meanwhile (an open page writes as it is typed), read again.
  for (let attempt = 0; ; attempt += 1) {
    const lines = await pageFileLines(deps, pageId);
    const was = readCover(lines.lines.map((line) => line.text));
    let cover: PageCover | null;
    if ('remove' in input) cover = null;
    else if (photo) {
      cover = photoCover(photo);
    } else if (file) {
      cover = file.video
        ? {
            fileId: file.fileId,
            video: true,
            motion: 'motion' in input && input.motion ? input.motion : 'loop',
          }
        : { fileId: file.fileId };
      if (file.own) cover = { ...cover, of: pageId };
    } else if ('y' in input) {
      if (!was) throw badRequest('Die Seite hat kein Hintergrundbild.');
      cover = { ...was, y: Math.round(input.y * 10) / 10 };
    } else {
      if (!was || !('fileId' in was) || !was.video) {
        throw badRequest('Nur ein Video spielt so oder so.');
      }
      cover = { ...was, motion: 'motion' in input ? input.motion : was.motion };
    }
    const out = writeCover(lines.lines, cover);
    try {
      const result = await editDocument(
        deps,
        live,
        userId,
        pageId,
        { operations: lineSteps(lines.lines, out), clientEditId: crypto.randomUUID() },
        { on: lines.versionId },
      );
      if (result.dropped.length > 0) {
        throw new ApiError(409, 'bad_request', 'Das Hintergrundbild ließ sich nicht setzen.');
      }
    } catch (error) {
      if (error instanceof FileMovedOn && attempt < 3) continue;
      throw error;
    }
    if (photo) void trackPhoto(deps, node.workspaceId, photo);
    await dropOld(deps, userId, pageId, was, cover);
    return cover;
  }
}

/**
 * A picture or video put up for this page alone (`of`) goes when another takes its place – into
 * the trash, from where it comes back. A copy of the page names the same file: it leaves it.
 */
async function dropOld(
  deps: AppDeps,
  userId: string,
  pageId: string,
  was: PageCover | null,
  cover: PageCover | null,
) {
  if (!was || !('fileId' in was) || was.of !== pageId) return;
  if (cover && 'fileId' in cover && cover.fileId === was.fileId) return;
  const old = await loadNode(deps, userId, was.fileId, 'edit').catch(() => null);
  const extension = old ? cloudExtension(old.node.name) : '';
  if (
    !old ||
    old.node.app !== 'pages' ||
    old.node.kind !== 'file' ||
    old.node.deletedAt ||
    !(CLOUD_INLINE_IMAGES.has(extension) || CLOUD_INLINE_VIDEO.has(extension))
  ) {
    return;
  }
  await trashNodes(deps, userId, [old.node.id]).catch((error: unknown) =>
    deps.log.warn(`Page ${pageId}: the cover it had stayed`, error),
  );
}
