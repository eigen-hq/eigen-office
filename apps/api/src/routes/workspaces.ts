import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  updateAgentAvatarsInputSchema,
  updateMemberInputSchema,
  updateWorkspaceAiInputSchema,
  updateWorkspaceInputSchema,
  WORKSPACE_LOGO_MAX_BYTES,
  type Author,
  type Viewer,
} from '@slider/shared';
import { requireOwner } from '../auth/access';
import { runInBackground } from '../background-work';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import type { WorkspacePresence } from '../realtime/workspace-presence';
import { badRequest, fileTooLarge } from '../http/errors';
import { readJson } from '../http/validate';
import { deleteAttachments } from '../services/attachments';
import { deleteBlobs, mailBlobs, storageBlobs } from '../services/blob-deletions';
import { releaseConversationAgent } from '../services/cloud-agents';
import { revokeCloudConnection } from '../services/cloud-connections';
import { assertCompanyRename, assertCompanyRoleChange } from '../services/managed-accounts';
import {
  deleteDeckFiles,
  deleteWorkspace,
  getUsageDetails,
  getWorkspace,
  getWorkspaceAi,
  listMembers,
  listWorkspaces,
  personProfile,
  workspacePeople,
  removeMember,
  removeWorkspaceLogo,
  renameWorkspace,
  requireRole,
  setAgentAvatars,
  setWorkspaceLogo,
  updateMemberRole,
  updateWorkspaceAi,
} from '../services/workspaces';

/**
 * Workspaces and members. An installation has one workspace, the company's: who belongs to it
 * the platform's login decides (`services/managed-accounts`) – nothing here founds, invites or
 * joins. Older installations' further workspaces stay readable (and deletable).
 */
export function workspacesRoutes(deps: AppDeps, presence: WorkspacePresence) {
  const viewer = viewerMiddleware(deps);
  const userId = (v: Viewer) => {
    requireOwner(v);
    return v.author.id;
  };

  return (
    new Hono<ViewerEnv>()
      .get('/workspaces', viewer, async (c) =>
        c.json(await listWorkspaces(deps, userId(c.var.viewer))),
      )
      .get('/workspaces/:id', viewer, async (c) =>
        c.json(await getWorkspace(deps, userId(c.var.viewer), c.req.param('id'))),
      )
      /** "Nutzung" (BER-153): members, decks and storage – members only. */
      .get('/workspaces/:id/usage', viewer, async (c) =>
        c.json(await getUsageDetails(deps.db, userId(c.var.viewer), c.req.param('id'))),
      )
      .patch('/workspaces/:id', viewer, async (c) => {
        const { name } = await readJson(c, updateWorkspaceInputSchema);
        await assertCompanyRename(deps, c.req.param('id'));
        return c.json(await renameWorkspace(deps, userId(c.var.viewer), c.req.param('id'), name));
      })
      /** What its AI is called, whether an agent writes along in calls (changed by admins). */
      .get('/workspaces/:id/ai', viewer, async (c) =>
        c.json(await getWorkspaceAi(deps, userId(c.var.viewer), c.req.param('id'))),
      )
      .patch('/workspaces/:id/ai', viewer, async (c) => {
        const input = await readJson(c, updateWorkspaceAiInputSchema);
        return c.json(
          await updateWorkspaceAi(deps, userId(c.var.viewer), c.req.param('id'), input),
        );
      })
      /** How the workspace's agents look (admins). */
      .put('/workspaces/:id/agent-avatars', viewer, async (c) => {
        const { style } = await readJson(c, updateAgentAvatarsInputSchema);
        return c.json(await setAgentAvatars(deps, userId(c.var.viewer), c.req.param('id'), style));
      })
      .put(
        '/workspaces/:id/logo',
        viewer,
        bodyLimit({
          maxSize: WORKSPACE_LOGO_MAX_BYTES + 64 * 1024,
          onError: (c) => c.json(fileTooLarge(WORKSPACE_LOGO_MAX_BYTES).toBody(), 413),
        }),
        async (c) => {
          // Before the upload is read: outsiders don't make the server hold it.
          await requireRole(deps.db, c.req.param('id'), userId(c.var.viewer), 'admin');
          const body = await c.req.parseBody().catch(() => {
            throw badRequest('Das Logo konnte nicht gelesen werden.');
          });
          const file = body['file'];
          if (!(file instanceof File)) throw badRequest('Bitte das Logo im Feld „file“ mitsenden.');
          if (file.size > WORKSPACE_LOGO_MAX_BYTES) throw fileTooLarge(WORKSPACE_LOGO_MAX_BYTES);
          const bytes = new Uint8Array(await file.arrayBuffer());
          return c.json(
            await setWorkspaceLogo(deps, userId(c.var.viewer), c.req.param('id'), bytes),
          );
        },
      )
      .delete('/workspaces/:id/logo', viewer, async (c) =>
        c.json(await removeWorkspaceLogo(deps, userId(c.var.viewer), c.req.param('id'))),
      )
      .delete('/workspaces/:id', viewer, async (c) => {
        await deleteWorkspace(deps, userId(c.var.viewer), c.req.param('id'));
        return c.body(null, 204);
      })

      .get('/workspaces/:id/members', viewer, async (c) =>
        c.json(await listMembers(deps.db, userId(c.var.viewer), c.req.param('id'))),
      )
      /** The workspace's people as Sender's and Cloud's „Kontakte“ list them. */
      .get('/workspaces/:id/people', viewer, async (c) =>
        c.json(await workspacePeople(deps.db, userId(c.var.viewer), c.req.param('id'))),
      )
      /** A person of the workspace as the column beside a direct chat shows them. */
      .get('/workspaces/:id/people/:userId', viewer, async (c) =>
        c.json(
          await personProfile(
            deps.db,
            userId(c.var.viewer),
            c.req.param('id'),
            c.req.param('userId'),
          ),
        ),
      )
      /**
       * Heartbeat of an open tab (every `WORKSPACE_PRESENCE_POLL_MS` while visible): marks the
       * viewer online, answers with who else of the workspace is.
       */
      .post('/workspaces/:id/presence', viewer, async (c) => {
        const id = userId(c.var.viewer);
        const workspaceId = c.req.param('id');
        await requireRole(deps.db, workspaceId, id);
        presence.touch(workspaceId, c.var.viewer.author);
        return c.json<Author[]>(presence.online(workspaceId, id));
      })
      .patch('/workspaces/:id/members/:userId', viewer, async (c) => {
        const { role } = await readJson(c, updateMemberInputSchema);
        await assertCompanyRoleChange(deps, c.req.param('id'), c.req.param('userId'), role);
        return c.json(
          await updateMemberRole(
            deps.db,
            userId(c.var.viewer),
            c.req.param('id'),
            c.req.param('userId'),
            role,
          ),
        );
      })
      .delete('/workspaces/:id/members/:userId', viewer, async (c) => {
        // `?successor=<userId>`: the last owner leaves and hands the workspace to them.
        const removal = await removeMember(
          deps.db,
          userId(c.var.viewer),
          c.req.param('id'),
          c.req.param('userId'),
          c.req.query('successor') || undefined,
        );
        const removedId = c.req.param('userId');
        presence.forget(c.req.param('id'), removedId);
        await deleteDeckFiles(deps, removal.deletedDeckIds);
        await deleteBlobs(deps, [
          ...mailBlobs(removal.deletedMailAccountIds),
          ...storageBlobs(removal.deletedCoverKeys),
        ]);
        await deleteAttachments(deps, removal.deletedAttachments);
        for (const agentId of removal.releasedAgents)
          await releaseConversationAgent(deps, agentId, new Set([removedId]));
        runInBackground(deps, async () => {
          for (const row of removal.deletedConnections) await revokeCloudConnection(deps, row);
        });
        return c.body(null, 204);
      })
  );
}
