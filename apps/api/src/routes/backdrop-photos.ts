import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { PhotoProvider } from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { assertWithinLimit, fixedWindow } from '../http/rate-limit';
import {
  backdropPhotoSource,
  pickBackdropPhoto,
  searchBackdropPhotos,
  stockPageOf,
} from '../services/stock-photos';

/**
 * The background picture from a photo service (Einstellungen › Darstellung): whether one of the
 * person's workspaces has one, its photos, and the picture of the one taken – kept by the browser
 * as an uploaded one is.
 */
export function backdropPhotoRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  // Every search costs the workspace's allowance (50 an hour for an Unsplash demo app), as the
  // editor's (`routes/edits.ts`).
  const stockWindow = fixedWindow({ limit: 30, windowMs: 60_000, clock: deps.clock });
  const stockRequests = createMiddleware<ViewerEnv>(async (c, next) => {
    requireOwner(c.var.viewer);
    assertWithinLimit(
      c,
      stockWindow.hit(c.var.viewer.author.id),
      'Zu viele Fotosuchen auf einmal. Bitte warte einen Moment.',
    );
    await next();
  });
  return new Hono<ViewerEnv>()
    .get('/me/backdrop', viewer, async (c) => {
      requireOwner(c.var.viewer);
      const found = await backdropPhotoSource(deps, c.var.viewer.author.id);
      return c.json<{ source: PhotoProvider | null }>({ source: found?.source.provider ?? null });
    })
    .get('/me/backdrop/photos', viewer, stockRequests, async (c) =>
      c.json({
        photos: await searchBackdropPhotos(
          deps,
          c.var.viewer.author.id,
          (c.req.query('q') ?? '').slice(0, 200),
          stockPageOf(c.req.query('page')),
        ),
      }),
    )
    .post('/me/backdrop/photos/:photoId', viewer, stockRequests, async (c) => {
      const bytes = await pickBackdropPhoto(deps, c.var.viewer.author.id, c.req.param('photoId'));
      return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'no-store',
      });
    });
}
