import { useEffect } from 'react';
import type { Workspace } from '@slider/shared';
import { useWorkspaceEmoji } from '@/lib/api';
import { setOwnEmoji } from '@/lib/workspace-emoji';
import { atLeast } from '../lib/roles';

/** The open workspace's own emoji go where they are drawn (`lib/workspace-emoji.ts`). */
export function WorkspaceEmojiSync({ workspace }: { workspace: Workspace }) {
  const { data } = useWorkspaceEmoji(workspace.id);
  const canAdd = atLeast(workspace.role, 'member');
  useEffect(() => {
    setOwnEmoji({ urls: new Map(data?.map((emoji) => [emoji.name, emoji.url])), canAdd });
    return () => setOwnEmoji(null);
  }, [data, canAdd]);
  return null;
}
