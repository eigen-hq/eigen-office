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
    const own = data ?? [];
    setOwnEmoji({
      // A name one has now goes before another's former one.
      urls: new Map([
        ...own.flatMap(({ former = [], url }) => former.map((name) => [name, url] as const)),
        ...own.map(({ name, url }) => [name, url] as const),
      ]),
      names: own.map(({ name }) => name),
      canAdd,
    });
    return () => setOwnEmoji(null);
  }, [data, canAdd]);
  return null;
}
