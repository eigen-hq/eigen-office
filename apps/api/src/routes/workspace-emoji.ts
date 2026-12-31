import { Hono } from 'hono';
import { z } from 'zod';
import { workspaceEmojiRenameSchema, type WorkspaceEmoji } from '@slider/shared';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { readJson } from '../http/validate';
import {
  addWorkspaceEmoji,
  deleteWorkspaceEmoji,
  listWorkspaceEmoji,
  renameWorkspaceEmoji,
} from '../services/workspace-emoji';
import { sentPicture, sizedPicture } from './user-pictures';

/** A workspace's own emoji (`:name:`): listed, added with a picture in `file`, named anew, deleted. */
export function workspaceEmojiRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  return new Hono<ViewerEnv>()
    .get('/workspaces/:workspaceId/emoji', viewer, async (c) => {
      return c.json<WorkspaceEmoji[]>(
        await listWorkspaceEmoji(deps, c.var.viewer.author.id, c.req.param('workspaceId')),
      );
    })
    .put('/workspaces/:workspaceId/emoji/:name', viewer, sizedPicture, async (c) => {
      const userId = c.var.viewer.author.id;
      const bytes = await sentPicture(c, deps, userId);
      const { workspaceId, name } = c.req.param();
      const id = z.uuid().optional().catch(undefined).parse(c.req.query('id'));
      await addWorkspaceEmoji(deps, userId, workspaceId, name, bytes, id);
      return c.body(null, 204);
    })
    .patch('/workspaces/:workspaceId/emoji/:name', viewer, async (c) => {
      const { name: next } = await readJson(c, workspaceEmojiRenameSchema);
      const { workspaceId, name } = c.req.param();
      await renameWorkspaceEmoji(deps, c.var.viewer.author.id, workspaceId, name, next);
      return c.body(null, 204);
    })
    .delete('/workspaces/:workspaceId/emoji/:name', viewer, async (c) => {
      const { workspaceId, name } = c.req.param();
      await deleteWorkspaceEmoji(deps, c.var.viewer.author.id, workspaceId, name);
      return c.body(null, 204);
    });
}
