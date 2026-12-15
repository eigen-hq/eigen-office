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
  const file =
    'fileId' in input ? await coverFile(deps, userId, node.workspaceId, input.fileId) : null;

  // Onto the file as it is: typed into meanwhile (an open page writes as it is typed), read again.
  for (let attempt = 0; ; attempt += 1) {
    const lines = await pageFileLines(deps, pageId);
    const was = readCover(lines.lines.map((line) => line.text));
    const cover = nextCover(was, input, photo, file, pageId, 'Die Seite hat kein Hintergrundbild.');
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
    await dropOldCover(deps, userId, pageId, was, cover);
    return cover;
  }
}

/** A picture or a video of one's own taken as a cover: one of the workspace's, put up for it (`own`) or not. */
export async function coverFile(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  fileId: string,
): Promise<{ fileId: string; video: boolean; own: boolean }> {
  const { node: taken } = await loadNode(deps, userId, fileId, 'view');
  const extension = cloudExtension(taken.name);
  const video = CLOUD_INLINE_VIDEO.has(extension);
  if (
    taken.workspaceId !== workspaceId ||
    taken.kind !== 'file' ||
    !(video || CLOUD_INLINE_IMAGES.has(extension))
  ) {
    throw badRequest('Als Hintergrundbild geht ein Bild oder ein Video.');
  }
  return { fileId: taken.id, video, own: taken.app === 'pages' };
}

/**
 * The cover after the input, from the one there was: a photo, a file (`of`: put up for it alone),
 * which part shows, how its video plays, or none.
 */
export function nextCover(
  was: PageCover | null,
  input: SetPageCoverInput,
  photo: StockPhotoRecord | null,
  file: { fileId: string; video: boolean; own: boolean } | null,
  of: string,
  none: string,
): PageCover | null {
  if ('remove' in input) return null;
  if (photo) return photoCover(photo);
  if (file) {
    const cover: PageCover = file.video
      ? {
          fileId: file.fileId,
          video: true,
          motion: 'motion' in input && input.motion ? input.motion : 'loop',
        }
      : { fileId: file.fileId };
    return file.own ? { ...cover, of } : cover;
  }
  if ('y' in input) {
    if (!was) throw badRequest(none);
    return { ...was, y: Math.round(input.y * 10) / 10 };
  }
  if (!was || !('fileId' in was) || !was.video)
    throw badRequest('Nur ein Video spielt so oder so.');
  return { ...was, motion: 'motion' in input ? input.motion : was.motion };
}

/**
 * A picture or video put up for this page alone (`of`: the page, or a head – `head:<key>`) goes
 * when another takes its place – into the trash, from where it comes back. A copy of the page
 * names the same file: it leaves it.
 */
export async function dropOldCover(
  deps: AppDeps,
  userId: string,
  of: string,
  was: PageCover | null,
  cover: PageCover | null,
) {
  if (!was || !('fileId' in was) || was.of !== of) return;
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
    deps.log.warn(`Cover of ${of}: the file it had stayed`, error),
  );
}
