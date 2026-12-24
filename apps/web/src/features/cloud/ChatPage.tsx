import { useNavigate, useParams } from 'react-router';
import {
  ChatFiles,
  ChatMark,
  Conversation,
  DEFAULT_COVER,
  useChatView,
  useChatOrNull,
} from '@/features/chat';
import { ActionMenu } from '@/components/action-menu';
import { useCoverActions } from '@/components/cover-actions';
import { SegmentedControl } from '@/components/segmented-control';
import { usePeopleCovers, useSetOwnCover } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ChatCircleIcon, FoldersIcon, GearSixIcon } from '@phosphor-icons/react';
import { useShownCall } from './components/CallPanel';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/**
 * A group or direct conversation – from „Team“'s column. Its head as an area's (the
 * user, 2026-12-21): a picture over it, its name as the title, „Chat“ and „Dateien“ as tabs under
 * it, its messages filling the rest. The picture is the person's own – each sets theirs in the
 * chat with themselves (the menu at the head's end); a group's, the pencil (`DEFAULT_COVER`).
 */
export function Component() {
  const { channelId = '' } = useParams();
  const ui = useCloud();
  const navigate = useNavigate();
  const shownCall = useShownCall();
  const channel = useChatOrNull()?.channel(channelId);
  const { view, href } = useChatView();
  const name = channel?.name || 'Chat';
  const person = channel?.kind === 'direct' ? channel.person : null;
  const own = person?.id === ui.userId;
  const covers = usePeopleCovers(ui.workspace.id).data;
  const setCover = useSetOwnCover(ui.workspace.id, ui.userId);
  const coverActions = useCoverActions(Boolean(covers?.[ui.userId]), (choice) =>
    setCover.mutate(
      {
        file: choice && 'file' in choice ? choice.file : null,
        ...(choice && 'preset' in choice && { preset: choice.preset }),
      },
      { onError: (error) => ui.notify(error.message, 'danger') },
    ),
  );
  const cover = (own && coverActions.preview) || (person && covers?.[person.id]) || DEFAULT_COVER;
  return (
    <CloudPage
      docTitle={view === 'files' ? `${name} | Dateien` : name}
      title={channel ? name : ' '}
      subtitle={
        channel ? (
          <SegmentedControl
            label={`Ansichten von ${name}`}
            value={view === 'files' ? 'files' : 'chat'}
            onChange={(to) => {
              if (to !== view) void navigate(href(to));
            }}
            segments={[
              { value: 'chat', label: 'Chat', icon: ChatCircleIcon },
              { value: 'files', label: 'Dateien', icon: FoldersIcon },
            ]}
          />
        ) : undefined
      }
      lead={channel ? <ChatMark channel={channel} /> : null}
      cover={cover}
      actions={
        own ? (
          <>
            <ActionMenu
              label="Einstellungen"
              triggerIcon={GearSixIcon}
              actions={coverActions.actions}
            />
            {coverActions.picker}
          </>
        ) : undefined
      }
      crumbs={[{ label: 'Team' }, { label: name }]}
      nodes={[]}
      tab={{ of: `chat/${channelId}`, at: [view === 'files' ? 1 : 0] }}
      headRow="if-needed"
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
