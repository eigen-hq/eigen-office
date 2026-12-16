import type { SenderAgent, SenderChannel } from '@slider/shared';
import { AgentAvatar, AreaDot } from '@/features/cloud';
import { WorkspaceMark } from '@/features/workspaces';
import { Avatar, Icon } from '@/ui';
import { useSender } from '../hooks/useSender';

/** A hit of the header's search – ↑↓ step through them all, files and chats alike. */
export const HIT = 'data-bar-hit';
/** The search's field (Cloud's `SearchResults`), where ↑ on the first hit comes back to. */
const FIELD = 'data-bar-search';

export const hitClass =
  'flex h-8 w-full shrink-0 items-center gap-2.5 rounded-chip px-2.5 text-left text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg focus-visible:-outline-offset-2';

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
  if ('title' in conversation)
    return <AgentAvatar id={conversation.id} size={18} className="rounded-mark" />;
  if (conversation.person) return <Avatar author={conversation.person} size={18} />;
  if (conversation.kind === 'group') return <Icon name="groups" size={18} />;
  if (conversation.kind === 'channel') return <Icon name="chatBubble" size={16} />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  return area?.root ? (
    <WorkspaceMark name={ui.workspace.name} logoUrl={ui.workspace.logoUrl} size={18} />
  ) : (
    <AreaDot color={area?.color ?? 'blue'} />
  );
}
