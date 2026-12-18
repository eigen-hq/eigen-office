import type { SenderAgent, SenderChannel } from '@slider/shared';
import { AgentAvatar, AreaDot } from '@/features/cloud';
import { WorkspaceMark } from '@/features/workspaces';
import { Icon } from '@/components/icon';
import { useSender } from '../hooks/useSender';
import { UserAvatar } from '@/components/user-avatar';

/** A hit of the search's page – ↑↓ step through them all, files and chats alike. */
export const HIT = 'data-bar-hit';
/** The search's field (Cloud's `SearchResults`), where ↑ on the first hit comes back to. */
const FIELD = 'data-bar-search';

/**
 * Where a page shows the header's hits itself (Cloud's „Suche“): ↓ in the field goes to its first.
 * Its hits are those marked `HIT` and the files' names (`[data-name]`), in the order they stand.
 */
export const PAGE_HITS = 'data-page-hits';
export const PAGE_HIT = `[${HIT}], [data-name]`;

/** The header's field, back from its hits (↑ on the first). */
export const toSearchField = () =>
  document.querySelector<HTMLInputElement>(`[${FIELD}] input`)?.focus();

/** A conversation's mark: an agent's face, a person, a group, an area. */
export function ConversationMark({ conversation }: { conversation: SenderChannel | SenderAgent }) {
  const ui = useSender();
  if ('title' in conversation) return <AgentAvatar id={conversation.id} size={18} />;
  if (conversation.person) return <UserAvatar author={conversation.person} size={18} />;
  if (conversation.kind === 'group') return <Icon name="groups" size={18} />;
  if (conversation.kind === 'channel') return <Icon name="chatBubble" size={16} />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  return area?.root ? (
    <WorkspaceMark name={ui.workspace.name} logoUrl={ui.workspace.logoUrl} size={18} />
  ) : (
    <AreaDot color={area?.color ?? 'blue'} />
  );
}
