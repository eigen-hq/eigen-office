import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  keptSchema,
  updateMeInputSchema,
  type KeptResponse,
  type MeResponse,
  type Viewer,
} from '@slider/shared';
import type { Context } from 'hono';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import { users } from '../db/schema';
import type { AppDeps } from '../deps';
import { readJson } from '../http/validate';
import { exportAccount } from '../services/account-export';
import { keep, readKept } from '../services/kept';
import {
  setShowExtensions,
  setCompanion,
  setContact,
  updateViewerColor,
  updateViewerName,
} from '../services/users';
import { requireOwner } from '../auth/access';
import { notFound } from '../http/errors';
import { assertOwnName, companyWorkspaceOf } from '../services/managed-accounts';
import { listWorkspaces } from '../services/workspaces';

/** The signed-in account with its workspaces. */
async function meResponse(deps: AppDeps, viewer: Viewer): Promise<MeResponse> {
  const version = deps.config.version ?? null;
  const [user] = await deps.db.select().from(users).where(eq(users.id, viewer.author.id));
  if (!user) return { viewer, version };
  const [workspaces, companyWorkspace] = await Promise.all([
    listWorkspaces(deps, user.id),
    companyWorkspaceOf(deps.db),
  ]);
  return {
    viewer,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      color: user.color,
      isInstanceAdmin: user.isInstanceAdmin,
      showExtensions: user.showExtensions,
      companion: user.companion,
      phone: user.phone,
      birthday: user.birthday,
    },
    workspaces,
    limits: {
      companyWorkspace,
      ...(deps.config.platform ? { platform: true } : {}),
    },
    version,
  };
}

/** A ZIP download that is never cached (it holds personal data). */
export function zipResponse(
  c: Context,
  { fileName, bytes }: { fileName: string; bytes: Uint8Array },
) {
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'Cache-Control': 'no-store',
  });
}

export function meRoutes(deps: AppDeps) {
  return (
    new Hono<ViewerEnv>()
      .get('/me', viewerMiddleware(deps), async (c) =>
        c.json<MeResponse>(await meResponse(deps, c.var.viewer)),
      )
      .patch('/me', viewerMiddleware(deps), async (c) => {
        const { color, name, showExtensions, companion, phone, birthday } = await readJson(
          c,
          updateMeInputSchema,
        );
        let viewer = c.var.viewer;
        // Before anything is written: a refused name leaves the rest as it was too.
        if (name && name !== viewer.author.name) assertOwnName(deps);
        if (color) viewer = await updateViewerColor(deps.db, viewer, color);
        if (showExtensions !== undefined)
          await setShowExtensions(deps.db, viewer.author.id, showExtensions);
        if (companion !== undefined) await setCompanion(deps.db, viewer.author.id, companion);
        await setContact(deps.db, viewer.author.id, { phone, birthday });
        if (name && name !== viewer.author.name) {
          viewer = (await updateViewerName(deps.db, viewer, name)).viewer;
        }
        return c.json<MeResponse>(await meResponse(deps, viewer));
      })
      /** What the account keeps of how it left things – the same on each of its devices. */
      .get('/me/kept/:key', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        const key = c.req.param('key');
        if (!keptSchema(key)) throw notFound();
        return c.json<KeptResponse>({
          value: await readKept(deps.db, c.var.viewer.author.id, key),
        });
      })
      .put('/me/kept/:key', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        const key = c.req.param('key');
        const schema = keptSchema(key);
        if (!schema) throw notFound();
        const { value } = await readJson(c, z.object({ value: schema }), 64 * 1024);
        await keep(deps.db, c.var.viewer.author.id, key, value);
        return c.json<KeptResponse>({ value });
      })
      /** Everything stored about the viewer, as a ZIP (BER-145, DSGVO Art. 15/20). */
      .get('/me/export', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        return zipResponse(c, await exportAccount(deps, c.var.viewer.author.id));
      })
  );
}
