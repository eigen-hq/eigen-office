import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  instanceListQuerySchema,
  instanceTimelineQuerySchema,
  setBlockedInputSchema,
  type InstanceAiUsage,
  type InstanceHistory,
  type InstanceOverview,
  type InstanceTimeline,
  type InstanceUserList,
  type InstanceWorkspace,
  type InstanceWorkspaceList,
} from '@slider/shared';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { readJson } from '../http/validate';
import { instanceAiUsage } from '../services/ai-usage';
import {
  instanceHistory,
  instanceOverview,
  instanceTimeline,
  listInstanceUsers,
  listInstanceWorkspaces,
  requireInstanceAdmin,
  setWorkspaceBlocked,
} from '../services/instance-admin';

/**
 * The instance admin's dashboard `/instanz` (BER-167): instance admin only. Keys and models are
 * the platform's (`platform-keys`) – nothing of them here.
 */
export function instanceAdminRoutes(deps: AppDeps) {
  const admin = createMiddleware<ViewerEnv>(async (c, next) => {
    await requireInstanceAdmin(deps.db, c.var.viewer);
    c.header('Cache-Control', 'no-store');
    await next();
  });
  return new Hono<ViewerEnv>()
    .use('/instance/*', viewerMiddleware(deps), admin)
    .get('/instance/overview', async (c) => c.json<InstanceOverview>(await instanceOverview(deps)))
    .get('/instance/timeline', async (c) =>
      c.json<InstanceTimeline>(
        await instanceTimeline(deps, instanceTimelineQuerySchema.parse(c.req.query())),
      ),
    )
    .get('/instance/ai-usage', async (c) =>
      c.json<InstanceAiUsage>(
        await instanceAiUsage(deps, instanceTimelineQuerySchema.parse(c.req.query())),
      ),
    )
    .get('/instance/history', async (c) => c.json<InstanceHistory>(await instanceHistory(deps)))
    .get('/instance/users', async (c) =>
      c.json<InstanceUserList>(
        await listInstanceUsers(deps, instanceListQuerySchema.parse(c.req.query())),
      ),
    )
    .get('/instance/workspaces', async (c) =>
      c.json<InstanceWorkspaceList>(
        await listInstanceWorkspaces(deps, instanceListQuerySchema.parse(c.req.query())),
      ),
    )
    .put('/instance/workspaces/:workspaceId/blocked', async (c) => {
      const { blocked } = await readJson(c, setBlockedInputSchema);
      return c.json<InstanceWorkspace>(
        await setWorkspaceBlocked(deps, c.req.param('workspaceId'), blocked),
      );
    });
}
