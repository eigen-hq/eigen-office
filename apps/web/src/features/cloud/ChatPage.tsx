import { useParams } from 'react-router';
import {
  ChatMark,
  ChatViewTabs,
  Conversation,
  DEFAULT_COVER,
  useChatView,
  useChatOrNull,
  useOwnCover,
} from '@/features/chat';
import { ActionMenu } from '@/components/action-menu';
import { useChatFiles, usePeopleCovers } from '@/lib/api';
import { cn } from '@/lib/utils';
import { GearSixIcon } from '@phosphor-icons/react';
import { useShownCall } from './components/CallPanel';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { t } from '@/lib/i18n';

/**
 * A group or direct conversation – from „Team“'s column. Its head as an area's (the
 * user, 2026-12-21): a picture over it, its name as the title, „Chat“ and „Dateien“ as tabs under
 * it, its messages filling the rest. The picture is the person's own – each sets theirs in
 * „Einstellungen › Profil“ or in the chat with themselves (the menu at the head's end); a group's,
 * the default (`DEFAULT_COVER`).
 */
export function Component() {
  const { channelId = '' } = useParams();
  const ui = useCloud();
  const shownCall = useShownCall();
  const channel = useChatOrNull()?.channel(channelId);
  const { view } = useChatView();
  const files = useChatFiles(channelId, view === 'files');
  const name = channel?.name || t('Chat');
  const person = channel?.kind === 'direct' ? channel.person : null;
  const own = person?.id === ui.userId;
  const covers = usePeopleCovers(ui.workspace.id);
  const ownCover = useOwnCover(ui.workspace.id, ui.userId, ui.notify);
  // None while it is not known whose: no default flashing before the person's own.
  const theirs = covers.isPending ? null : ((person && covers.data?.[person.id]) ?? DEFAULT_COVER);
  const cover = !channel ? null : own ? ownCover.cover : person ? theirs : DEFAULT_COVER;
  return (
    <CloudPage
      docTitle={view === 'files' ? t('{{name}} | Dateien', { name }) : name}
      title={channel ? name : ' '}
      // Its row is there before the chat is: the head keeps its shape.
      subtitle={channel ? <ChatViewTabs name={name} /> : <></>}
      lead={channel ? <ChatMark channel={channel} /> : null}
      cover={cover}
      actions={
        own ? (
          <>
            <ActionMenu
              label={t('Einstellungen')}
              triggerIcon={GearSixIcon}
              actions={ownCover.actions}
            />
            {ownCover.picker}
          </>
        ) : undefined
      }
      crumbs={[{ label: t('Team') }, { label: name }]}
      nodes={[]}
      tab={{
        of: `chat/${channelId}`,
        at: [view === 'files' ? 1 : 0],
        // Its files slide in once they are there.
        waits: view === 'files' && files.isPending,
      }}
      headRow="if-needed"
      fill
    >
      {() => (
        // Its own clicks and drags: text is picked here, no selection box is drawn.
        <div
          className={cn('flex min-h-0 flex-1 flex-col', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <Conversation channelId={channelId} files callHref={shownCall.href} />
        </div>
      )}
    </CloudPage>
  );
}
