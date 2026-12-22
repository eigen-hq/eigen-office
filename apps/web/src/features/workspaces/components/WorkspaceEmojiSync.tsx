import { useEffect } from 'react';
import type { Workspace } from '@slider/shared';
import { useWorkspaceEmoji } from '@/lib/api';
import { routes } from '@/lib/routes';
import { setOwnEmoji } from '@/lib/workspace-emoji';
import { atLeast } from '../lib/roles';

/** The open workspace's own emoji go where they are drawn (`lib/workspace-emoji.ts`). */
export function WorkspaceEmojiSync({ workspace }: { workspace: Workspace }) {
  const { data } = useWorkspaceEmoji(workspace.id);
  const addAt = atLeast(workspace.role, 'member')
    ? `${routes.workspaceSettings(workspace.id)}#emoji`
    : null;
  useEffect(() => {
    setOwnEmoji({ urls: new Map(data?.map((emoji) => [emoji.name, emoji.url])), addAt });
    return () => setOwnEmoji(null);
  }, [data, addAt]);
  return null;
}
