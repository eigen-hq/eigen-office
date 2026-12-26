import type { Workspace } from '@slider/shared';
import { accountKey } from '@/lib/api-client';
import { readString, writeString } from '@/lib/storage';

/** Per account: with several signed in on one browser each comes back to its own. */
const STORAGE_KEY = 'slider.lastWorkspace';

export const readLastWorkspaceId = (): string | null => readString(accountKey(STORAGE_KEY));

/** Storage unavailable (private mode) – `/` then opens the first workspace. */
export const rememberWorkspace = (workspaceId: string) =>
  writeString(accountKey(STORAGE_KEY), workspaceId);

/** The workspace `/` opens: the last used one if the account still belongs to it, else the first. */
export function pickWorkspace(
  workspaces: readonly Workspace[],
  lastId: string | null,
): Workspace | null {
  return workspaces.find((workspace) => workspace.id === lastId) ?? workspaces[0] ?? null;
}
