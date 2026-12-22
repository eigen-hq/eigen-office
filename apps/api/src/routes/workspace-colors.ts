import { Hono } from 'hono';
import { workspaceColorInputSchema, type WorkspaceColor } from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { readJson } from '../http/validate';
import {
  deleteWorkspaceColor,
  listWorkspaceColors,
  putWorkspaceColor,
} from '../services/workspace-colors';

/** `:color` is the value without its `#`. */
const colorOf = (param: string) => `#${param.toLowerCase()}`;

/** A workspace's brand colours: listed, added or named anew, deleted. */
export function workspaceColorRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  return new Hono<ViewerEnv>()
    .get('/workspaces/:workspaceId/colors', viewer, async (c) => {
      requireOwner(c.var.viewer);
      return c.json<WorkspaceColor[]>(
        await listWorkspaceColors(deps, c.var.viewer.author.id, c.req.param('workspaceId')),
      );
    })
    .put('/workspaces/:workspaceId/colors/:color', viewer, async (c) => {
      requireOwner(c.var.viewer);
      const { name } = await readJson(c, workspaceColorInputSchema);
      const { workspaceId, color } = c.req.param();
      await putWorkspaceColor(deps, c.var.viewer.author.id, workspaceId, colorOf(color), name);
      return c.body(null, 204);
    })
    .delete('/workspaces/:workspaceId/colors/:color', viewer, async (c) => {
      requireOwner(c.var.viewer);
      const { workspaceId, color } = c.req.param();
      await deleteWorkspaceColor(deps, c.var.viewer.author.id, workspaceId, colorOf(color));
      return c.body(null, 204);
    });
}
