import { Hono } from 'hono';
import type { WorkspaceEmoji } from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { aiLimits } from '../http/ai-limits';
import { assertWithinLimit } from '../http/rate-limit';
import {
  addWorkspaceEmoji,
  deleteWorkspaceEmoji,
  listWorkspaceEmoji,
} from '../services/workspace-emoji';
import { sentPicture, sizedPicture } from './user-pictures';

/** A workspace's own emoji (`:name:`): listed, added with a picture in `file`, deleted. */
export function workspaceEmojiRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  return new Hono<ViewerEnv>()
    .get('/workspaces/:workspaceId/emoji', viewer, async (c) => {
      requireOwner(c.var.viewer);
      return c.json<WorkspaceEmoji[]>(
        await listWorkspaceEmoji(deps, c.var.viewer.author.id, c.req.param('workspaceId')),
      );
    })
    .put('/workspaces/:workspaceId/emoji/:name', viewer, sizedPicture, async (c) => {
      requireOwner(c.var.viewer);
      const userId = c.var.viewer.author.id;
      assertWithinLimit(
        c,
        aiLimits(deps).pictureUploads.hit(userId),
        'Zu viele Bilder auf einmal. Bitte warte einen Moment.',
      );
      const { bytes } = await sentPicture(c);
      const { workspaceId, name } = c.req.param();
      await addWorkspaceEmoji(deps, userId, workspaceId, name, bytes);
      return c.body(null, 204);
    })
    .delete('/workspaces/:workspaceId/emoji/:name', viewer, async (c) => {
      requireOwner(c.var.viewer);
      const { workspaceId, name } = c.req.param();
      await deleteWorkspaceEmoji(deps, c.var.viewer.author.id, workspaceId, name);
      return c.body(null, 204);
    });
}
