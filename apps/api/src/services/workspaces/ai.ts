import { eq } from 'drizzle-orm';
import {
  aiNameOf,
  DEFAULT_AI_NAME,
  type UpdateWorkspaceAiInput,
  type WorkspaceAi,
} from '@slider/shared';
import { workspaces } from '../../db/schema';
import type { AppDeps } from '../../deps';
import { requireRole, workspaceNotFound } from './roles';

/*
 * The workspace's own of its AI: its name. What it runs on – keys and models – is the platform's
 * (`platform-keys`; in dev the server's `.env`).
 */

const ADMINS_ONLY = 'Das ändern nur Admins des Workspace.';

async function readWorkspaceAi(deps: AppDeps, workspaceId: string): Promise<WorkspaceAi> {
  const [row] = await deps.db
    .select({ aiName: workspaces.aiName })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!row) throw workspaceNotFound();
  return { aiName: aiNameOf(row.aiName) };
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

/** Admins only: names the AI (empty gives back its default). */
export async function updateWorkspaceAi(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: UpdateWorkspaceAiInput,
): Promise<WorkspaceAi> {
  await requireRole(deps.db, workspaceId, userId, 'admin', ADMINS_ONLY);
  const name = input.name?.replace(/\s+/g, ' ');
  if (name !== undefined)
    await deps.db
      .update(workspaces)
      .set({ aiName: name && name !== DEFAULT_AI_NAME ? name : null })
      .where(eq(workspaces.id, workspaceId));
  return readWorkspaceAi(deps, workspaceId);
}
