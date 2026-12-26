import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { MePicture, PeoplePictures } from '@slider/shared';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import { users } from '../db/schema';
import type { AppDeps } from '../deps';
import { aiLimits } from '../http/ai-limits';
import { badRequest, fileTooLarge } from '../http/errors';
import { assertWithinLimit } from '../http/rate-limit';
import { agentPictures, deleteAgentPicture, setAgentPicture } from '../services/agent-pictures';
import {
  deleteUserPicture,
  MAX_PICTURE_BYTES,
  peoplePictures,
  pictureUrl,
  setUserPicture,
} from '../services/user-pictures';

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/** A picture sent as a form: no larger than one may be. */
export const sizedPicture = bodyLimit({
  maxSize: MAX_PICTURE_BYTES + MULTIPART_OVERHEAD_BYTES,
  onError: (c) => c.json(fileTooLarge(MAX_PICTURE_BYTES).toBody(), 413),
});

/** The form a picture comes in, within the few one may send a minute. */
async function pictureForm(c: Context, deps: AppDeps, userId: string) {
  assertWithinLimit(
    c,
    aiLimits(deps).pictureUploads.hit(userId),
    'Zu viele Bilder auf einmal. Bitte warte einen Moment.',
  );
  return c.req.parseBody().catch(() => {
    throw badRequest('Das Bild konnte nicht gelesen werden.');
  });
}

async function pictureIn(form: Record<string, unknown>) {
  const file = form['file'];
  if (!(file instanceof File)) throw badRequest('Bitte ein Bild im Feld „file“ mitsenden.');
  return new Uint8Array(await file.arrayBuffer());
}

/** The picture in the form's field `file`. */
export const sentPicture = async (c: Context, deps: AppDeps, userId: string) =>
  pictureIn(await pictureForm(c, deps, userId));

/** A cover: one of the app's own banners by its name (`preset`), or a picture of one's own. */
export async function sentCover(
  c: Context,
  deps: AppDeps,
  userId: string,
): Promise<{ preset: string } | { bytes: Uint8Array }> {
  const form = await pictureForm(c, deps, userId);
  return typeof form['preset'] === 'string'
    ? { preset: form['preset'] }
    : { bytes: await pictureIn(form) };
}

async function mePicture(deps: AppDeps, userId: string): Promise<MePicture> {
  const [user] = await deps.db
    .select({ picture: users.picture })
    .from(users)
    .where(eq(users.id, userId));
  return { url: pictureUrl(user?.picture ?? null) };
}

/**
 * One's own picture (Konto › Profil), the one of one's agent, and the pictures of the people and
 * agents one sees, which every avatar shows (`GET /people/pictures`).
 */
export function userPicturesRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  return new Hono<ViewerEnv>()
    .get('/me/picture', viewer, async (c) => {
      return c.json<MePicture>(await mePicture(deps, c.var.viewer.author.id));
    })
    .put('/me/picture', viewer, sizedPicture, async (c) => {
      const userId = c.var.viewer.author.id;
      await setUserPicture(deps, userId, await sentPicture(c, deps, userId));
      return c.json<MePicture>(await mePicture(deps, userId));
    })
    .delete('/me/picture', viewer, async (c) => {
      await deleteUserPicture(deps, c.var.viewer.author.id);
      return c.body(null, 204);
    })
    .put('/cloud/agents/:agentId/picture', viewer, sizedPicture, async (c) => {
      const userId = c.var.viewer.author.id;
      const bytes = await sentPicture(c, deps, userId);
      const url = await setAgentPicture(deps, userId, c.req.param('agentId'), bytes);
      return c.json<{ url: string }>({ url });
    })
    .delete('/cloud/agents/:agentId/picture', viewer, async (c) => {
      await deleteAgentPicture(deps, c.var.viewer.author.id, c.req.param('agentId'));
      return c.body(null, 204);
    })
    .get('/people/pictures', viewer, async (c) =>
      c.json<PeoplePictures>({
        ...(await agentPictures(deps, c.var.viewer.author.id)),
        ...(await peoplePictures(deps, c.var.viewer.author.id)),
      }),
    );
}
