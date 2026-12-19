import { eq } from 'drizzle-orm';
import {
  aiNameOf,
  DEFAULT_AI_NAME,
  type UpdateWorkspaceAiInput,
  type WorkspaceAi,
} from '@slider/shared';
import { workspaces } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { effectiveKey } from '../integration-keys';
import { requireRole, workspaceNotFound } from './roles';

/*
 * The workspace's own of its AI: its name and whether an agent writes along in calls. What it
 * runs on – keys and models – is the platform's (`platform-keys`; in dev the server's `.env`).
 */

const ADMINS_ONLY = 'Das ändern nur Admins des Workspace.';

/** Whether spoken words become text (the same for every workspace): speech to text or live words. */
async function hearsCalls(deps: AppDeps): Promise<boolean> {
  const [speech, live] = await Promise.all([
    effectiveKey(deps, 'speech'),
    effectiveKey(deps, 'live'),
  ]);
  return Boolean(speech ?? live);
}

async function readWorkspaceAi(deps: AppDeps, workspaceId: string): Promise<WorkspaceAi> {
  const [row] = await deps.db
    .select({ aiName: workspaces.aiName, callNotes: workspaces.callNotes })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!row) throw workspaceNotFound();
  return {
    aiName: aiNameOf(row.aiName),
    callNotes: row.callNotes,
    hearsCalls: await hearsCalls(deps),
  };
}

/** Its members see it. */
export async function getWorkspaceAi(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAi> {
  await requireRole(deps.db, workspaceId, userId);
  return readWorkspaceAi(deps, workspaceId);
}

/** Admins only: names the AI (empty gives back its default), turns call notes on or off. */
export async function updateWorkspaceAi(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: UpdateWorkspaceAiInput,
): Promise<WorkspaceAi> {
  await requireRole(deps.db, workspaceId, userId, 'admin', ADMINS_ONLY);
  const name = input.name?.replace(/\s+/g, ' ');
  const changes = {
    ...(name !== undefined && { aiName: name && name !== DEFAULT_AI_NAME ? name : null }),
    ...(input.callNotes !== undefined && { callNotes: input.callNotes }),
  };
  if (Object.keys(changes).length > 0)
    await deps.db.update(workspaces).set(changes).where(eq(workspaces.id, workspaceId));
  return readWorkspaceAi(deps, workspaceId);
}
