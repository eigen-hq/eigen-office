import { Hono } from 'hono';
import type { InstalledFont } from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { notFound } from '../http/errors';
import { installedFontFile, listInstalledFonts } from '../services/installed-fonts';
import { contentTypeForKey } from '../storage/blob-storage';

/** The fonts installed on the server: listed, and each one's file to draw it in. */
export function installedFontRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  return new Hono<ViewerEnv>()
    .get('/fonts', viewer, async (c) => {
      requireOwner(c.var.viewer);
      return c.json<InstalledFont[]>(await listInstalledFonts());
    })
    .get('/fonts/:file', viewer, async (c) => {
      requireOwner(c.var.viewer);
      const file = c.req.param('file');
      const bytes = await installedFontFile(file);
      if (!bytes) throw notFound();
      return c.body(bytes, 200, {
        'Content-Type': contentTypeForKey(file),
        'Cache-Control': 'private, max-age=604800',
      });
    });
}
