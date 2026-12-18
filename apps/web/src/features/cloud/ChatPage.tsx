import { useParams } from 'react-router';
import { chatHead } from '@slider/shared/page';
import { routes } from '@/lib/routes';
import {
  ChatFiles,
  ChatMark,
  ChatViews,
  Conversation,
  useChatView,
  useSenderOrNull,
} from '@/features/sender';
import { useShownCall } from './components/CallPanel';
import { cn } from '@/lib/utils';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * A group or direct conversation – from the side bar's list under the areas. Built as an area's
 * chat and an agent's (the user, 2026-12-16): its name and „Dateien“ as the title, the path
 * („Kontakte“, the chat) under it, search and calls in the row below, its messages filling the
 * rest. Its „Hintergrundbild“: one's own, kept by the chat (`chatHead`).
 */
export function Component() {
  const { channelId = '' } = useParams();
  const ui = useCloud();
  const shownCall = useShownCall();
  const channel = useSenderOrNull()?.channel(channelId);
  const { view, href } = useChatView();
  const name = channel?.name || 'Chat';
  return (
    <CloudPage
      docTitle={view === 'files' ? `${name} | Dateien` : name}
      title={channel ? <ChatViews name={name} view={view} href={href} /> : ' '}
      lead={channel ? <ChatMark channel={channel} size={28} /> : null}
      crumbs={[{ label: 'Kontakte', to: routes.cloudContacts(ui.workspace.id) }, { label: name }]}
      head={chatHead(channelId)}
      nodes={[]}
      headRow
      fill
    >
      {() =>
        view === 'files' ? (
          <ChatFiles
            channelId={channelId}
            workspaceId={ui.workspace.id}
            search=""
            notify={ui.notify}
          />
        ) : (
          // Its own clicks and drags: text is picked here, no selection box is drawn.
          <div
            className={cn('flex min-h-0 flex-1 flex-col', FIELD_AT_FOOT)}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Conversation channelId={channelId} compact callHref={shownCall.href} />
          </div>
        )
      }
    </CloudPage>
  );
}
