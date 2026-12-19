import type { SenderAgent, SenderChannel } from '@slider/shared';
import { AgentAvatar, AreaAvatar, AreaDot } from '@/features/cloud';
import { WorkspaceMark } from '@/features/workspaces';
import { useSender } from '../hooks/useSender';
import { UserAvatar } from '@/components/user-avatar';
import { IconMessageCircle, IconUsers } from '@tabler/icons-react';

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
  if ('title' in conversation) return <AgentAvatar id={conversation.id} />;
  if (conversation.person) return <UserAvatar author={conversation.person} size="sm" />;
  if (conversation.kind === 'group') return <IconUsers className="size-4 shrink-0" />;
  if (conversation.kind === 'channel') return <IconMessageCircle className="size-4 shrink-0" />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  if (!area) return <AreaDot color="blue" />;
  return area.root ? (
    <WorkspaceMark name={ui.workspace.name} logoUrl={ui.workspace.logoUrl} />
  ) : (
    <AreaAvatar area={area} />
  );
}
