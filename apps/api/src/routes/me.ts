import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  keptSchema,
  updateCallVoiceInputSchema,
  updateMeInputSchema,
  type KeptResponse,
  type MeResponse,
  type Viewer,
} from '@slider/shared';
import type { Context } from 'hono';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import { users } from '../db/schema';
import type { AppDeps } from '../deps';
import { assertWithinLimit, fixedWindow } from '../http/rate-limit';
import { readJson } from '../http/validate';
import { callVoiceSample, callVoices, pickCallVoice } from '../services/call-voices';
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
  const samples = fixedWindow({ limit: 60, windowMs: 15 * 60_000, clock: deps.clock });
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
      /** The voice agents speak with where the viewer calls them, and those to pick from. */
      .get('/me/call-voice', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        return c.json(await callVoices(deps, c.var.viewer.author.id));
      })
      .put('/me/call-voice', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        const { voice } = await readJson(c, updateCallVoiceInputSchema);
        return c.json(await pickCallVoice(deps, c.var.viewer.author.id, voice));
      })
      /** A voice reading a sentence, as WAV – heard before it is picked. */
      .get('/me/call-voice/:voice/sample', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        // A new sample is a request to the service on a workspace's key.
        assertWithinLimit(
          c,
          samples.hit(c.var.viewer.author.id),
          'Zu viele Hörproben. Bitte kurz warten und erneut versuchen.',
        );
        const wav = await callVoiceSample(deps, c.var.viewer.author.id, c.req.param('voice'));
        return c.body(wav, 200, {
          'Content-Type': 'audio/wav',
          'Cache-Control': 'private, max-age=3600',
        });
      })
      /** Everything stored about the viewer, as a ZIP (BER-145, DSGVO Art. 15/20). */
      .get('/me/export', viewerMiddleware(deps), async (c) => {
        requireOwner(c.var.viewer);
        return zipResponse(c, await exportAccount(deps, c.var.viewer.author.id));
      })
  );
}
