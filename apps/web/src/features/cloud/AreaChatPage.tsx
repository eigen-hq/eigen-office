import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import {
  ChatFiles,
  chatViewPath,
  Conversation,
  useChatView,
  useSenderOrNull,
} from '@/features/sender';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/components/segmented-control';
import { AreaMark } from './components/AreaMark';
import { AreaViews } from './components/AreaViews';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { useShownCall } from './components/CallPanel';
import { useCloud } from './hooks/useCloud';
import { usePlaceCover } from './hooks/usePageCover';
import { areaTrail } from './lib/areas';

/**
 * An area's chat: the view beside its files and agents, under the same title – the area is its one
 * chat, nothing to open besides. Channels made before (there are no new ones) stand as pills above
 * it. Everyone who sees the area reads along.
 */
export function Component() {
  const { areaId = '', channelId } = useParams();
  const ui = useCloud();
  const sender = useSenderOrNull();
  const navigate = useNavigate();
  const shownCall = useShownCall();
  // In Sender the area's „Dateien“ are its chat's: who sent what when (`?ansicht=dateien`).
  const inSender = isSenderPath(useLocation().pathname);
  const { view } = useChatView(inSender);
  const { workspace } = ui;
  const areas = ui.home?.areas;
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const channels = sender?.home?.areas.find((each) => each.id === areaId)?.channels;
  const open = channels?.find((each) => each.id === channelId) ?? channels?.[0];
  // Its Startseite's picture behind the head, as on every view of the area.
  const cover = usePlaceCover(area?.id);
  // Gone, not one's to see, or without a channel: the area's own page says so.
  if ((areas && !area) || (sender?.home && !open)) {
    return (
      <Navigate
        to={inSender ? routes.cloud(workspace.id) : routes.cloudArea(workspace.id, areaId)}
        replace
      />
    );
  }
  const own = channels?.[0];
  return (
    <CloudPage
      docTitle={area ? `${area.name} | ${view === 'files' ? 'Dateien' : 'Chat'}` : 'Chat'}
      title={area ? <AreaViews area={area} current={view} /> : ' '}
      lead={area ? <AreaMark area={area} size="head" /> : null}
      cover={cover}
      // The workspace's own: its name alone (as its files and „Bereiche“) – a path on every page.
      crumbs={
        area
          ? [...areaTrail(workspace.id, areas ?? [], area).slice(0, -1), { label: area.name }]
          : undefined
      }
      toolbar={
        channels && open && channels.length > 1 ? (
          <SegmentedControl
            label="Kanäle"
            value={open.id}
            onChange={(id) =>
              void navigate(
                // The view open stays: „Dateien“ of the channel picked.
                chatViewPath(
                  routes.cloudAreaChat(workspace.id, areaId, id === own?.id ? undefined : id),
                  view,
                ),
              )
            }
            segments={channels.map((channel, index) => ({
              value: channel.id,
              label: index === 0 ? 'Allgemein' : channel.name,
              icon: 'chatBubble',
              count: channel.unread || undefined,
            }))}
          />
        ) : undefined
      }
      nodes={[]}
      headRow
      fill
    >
      {() =>
        open && view === 'files' ? (
          <ChatFiles channelId={open.id} workspaceId={workspace.id} search="" notify={ui.notify} />
        ) : open ? (
          // Its own clicks and drags: text is picked here, no selection box is drawn.
          <div
            className={cn('flex min-h-0 flex-1 flex-col', FIELD_AT_FOOT)}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Conversation channelId={open.id} compact callHref={shownCall.href} />
          </div>
        ) : null
      }
    </CloudPage>
  );
}
