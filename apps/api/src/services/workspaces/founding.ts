import type { Config } from '../../config';
import type { Executor } from '../../db/client';
import { workspaces } from '../../db/schema';

/** Refusing a second workspace: an installation has one ({@link canCreateWorkspace}). */
export const ONE_WORKSPACE_MESSAGE =
  'Hier gibt es schon einen Workspace – für kleinere Gruppen gibt es Bereiche.';

/**
 * Whether a workspace may be founded: an installation is one organisation with one workspace, its
 * areas hold the smaller groups (the user, 2026-12-15: „eine Installation = ein Workspace“; one in
 * several organisations switches between their addresses). So only while there is none – the
 * first account founds it, or an instance whose workspace was deleted gets one again. Where the
 * login provider runs the accounts, the company workspace comes with the first login
 * (`managed-accounts`), never by hand.
 */
export async function canCreateWorkspace(
  db: Executor,
  config: Pick<Config, 'auth'>,
): Promise<boolean> {
  if (config.auth.managed != null) return false;
  const [row] = await db.select({ id: workspaces.id }).from(workspaces).limit(1);
  return row === undefined;
}
