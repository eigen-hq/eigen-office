import type { StockOrientation, StockPhoto } from '@slider/shared';
import {
  isHeadKey,
  chatOfHead,
  isSharedHead,
  mailboxOfHead,
  type HeadCovers,
  type HeadKey,
  type PageCover,
  type SetPageCoverInput,
} from '@slider/shared/page';
import { and, eq, isNull, or } from 'drizzle-orm';
import { headCovers, mailAccounts } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, notFound } from '../http/errors';
import { coverFile, dropOldCover, nextCover } from './page-cover';
import { seenChannel } from './sender';
import {
  findPhoto,
  photoSource,
  randomPhotos,
  searchPhotos,
  toStockPhoto,
  trackPhoto,
} from './stock-photos';
import { atLeast, requireRole } from './workspaces/roles';

/*
 * The „Hintergrundbild“ of a Cloud page without a file of its own (`HeadKey`): the workspace's
 * pages one for everyone in it, set by who may edit there; one's own pages, each of one's
 * mailboxes and each conversation one sees one's own. The same picture, photo or file as a page's (`page-cover.ts`).
 */

const NO_COVER = 'Diese Seite hat kein Hintergrundbild.';

/** Whose the head is: the workspace's (`null`) or the caller's – said no to where it is neither. */
async function ownerOf(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  head: string,
  write: boolean,
): Promise<string | null> {
  if (!isHeadKey(head)) throw notFound('Diese Seite gibt es nicht.');
  const role = await requireRole(deps.db, workspaceId, userId, 'viewer');
  if (isSharedHead(head)) {
    if (write && !atLeast(role, 'member')) {
      throw badRequest('Das Hintergrundbild dieser Seite setzt, wer hier bearbeiten darf.');
    }
    return null;
  }
  const mailbox = mailboxOfHead(head);
  if (mailbox) {
    const [account] = await deps.db
      .select({ id: mailAccounts.id })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.id, mailbox),
          eq(mailAccounts.workspaceId, workspaceId),
          eq(mailAccounts.userId, userId),
        ),
      );
    if (!account) throw notFound('Dieses Postfach gibt es nicht (mehr).');
  }
  const chat = chatOfHead(head);
  if (chat && (await seenChannel(deps, userId, chat)).workspaceId !== workspaceId) {
    throw notFound('Diese Unterhaltung gibt es nicht.');
  }
  return userId;
}

const whose = (owner: string | null) =>
  owner === null ? isNull(headCovers.userId) : eq(headCovers.userId, owner);

/** `GET /workspaces/:id/heads`: the workspace's pictures and one's own. */
export async function listHeadCovers(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<HeadCovers> {
  const role = await requireRole(deps.db, workspaceId, userId, 'viewer');
  const [rows, photos] = await Promise.all([
    deps.db
      .select({ head: headCovers.head, cover: headCovers.cover })
      .from(headCovers)
      .where(
        and(
          eq(headCovers.workspaceId, workspaceId),
          or(isNull(headCovers.userId), eq(headCovers.userId, userId)),
        ),
      ),
    photoSource(deps, workspaceId),
  ]);
  const covers: HeadCovers['covers'] = {};
  for (const row of rows) if (isHeadKey(row.head)) covers[row.head] = row.cover;
  return {
    covers,
    photoSource: photos?.provider ?? null,
    canEditShared: atLeast(role, 'member'),
  };
}

/** `PUT /workspaces/:id/heads/:head`: a photo picked, a file taken, which part shows, or none. */
export async function setHeadCover(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  head: string,
  input: SetPageCoverInput,
): Promise<PageCover | null> {
  const owner = await ownerOf(deps, userId, workspaceId, head, true);
  const photo = 'photoId' in input ? await findPhoto(deps, workspaceId, input.photoId) : null;
  const file = 'fileId' in input ? await coverFile(deps, userId, workspaceId, input.fileId) : null;
  const of = `head:${head as HeadKey}`;
  const where = and(
    eq(headCovers.workspaceId, workspaceId),
    whose(owner),
    eq(headCovers.head, head),
  );
  const [row] = await deps.db.select({ cover: headCovers.cover }).from(headCovers).where(where);
  const was = row?.cover ?? null;
  const cover = nextCover(was, input, photo, file, of, NO_COVER);
  if (cover === null) await deps.db.delete(headCovers).where(where);
  else {
    await deps.db
      .insert(headCovers)
      .values({ workspaceId, userId: owner, head, cover })
      .onConflictDoUpdate({
        target: [headCovers.workspaceId, headCovers.userId, headCovers.head],
        set: { cover, updatedAt: new Date() },
      });
  }
  if (photo) void trackPhoto(deps, workspaceId, photo);
  await dropOldCover(deps, userId, of, was, cover);
  return cover;
}

/** Photos of the workspace's photo service for a head's picture; nothing typed: at random. */
export async function searchHeadPhotos(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  query: string,
  orientation: StockOrientation | undefined,
): Promise<StockPhoto[]> {
  await requireRole(deps.db, workspaceId, userId, 'viewer');
  if (!query.trim() && !(await photoSource(deps, workspaceId))) return [];
  const photos = query.trim()
    ? await searchPhotos(deps, workspaceId, query, { orientation })
    : await randomPhotos(deps, workspaceId, { orientation });
  return photos.map(toStockPhoto);
}
