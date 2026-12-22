import { DEFAULT_COVER } from '@/features/sender';
import { useMailboxCovers } from '@/lib/api';
import { useCloud } from '../../hooks/useCloud';
import { useScopeCover } from '../../hooks/useScopeCover';
import { ALL_SCOPE, WORKSPACE_SCOPE } from '../../lib/scopes';
import { WORKSPACE_SOURCE } from './sources';

/**
 * The picture over the calendar's head by the source open in it (`sources.ts`): the workspace's as
 * on Aufgaben, a mailbox's as on Post, changed only there; „Alle“ the page's own, as on Aufgaben.
 */
export function useSourceCover(source: string | null) {
  const ui = useCloud();
  const ofScope = useScopeCover(source === WORKSPACE_SOURCE ? WORKSPACE_SCOPE : ALL_SCOPE);
  const covers = useMailboxCovers(ui.workspace.id).data;
  if (!source || source === WORKSPACE_SOURCE) return ofScope;
  // Still on their way: none, no default flashing before one's own.
  return covers ? (covers[source] ?? DEFAULT_COVER) : null;
}
