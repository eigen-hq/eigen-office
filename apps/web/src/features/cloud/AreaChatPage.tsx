import { useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useOpenChatDirect } from '@/lib/api';
import { routes } from '@/lib/routes';
import { Conversation, useChatOrNull } from '@/features/chat';
import { cn } from '@/lib/utils';
import { SegmentedControl } from '@/components/segmented-control';
import { AreaMark } from './components/AreaMark';
import { useAreaHead } from './components/AreaViews';
import { CloudPage, FIELD_AT_FOOT } from './components/CloudPage';
import { useShownCall } from './components/CallPanel';
import { useCloud } from './hooks/useCloud';
import { areaTrail, withOwnArea } from './lib/areas';
import { ChatCircleIcon } from '@phosphor-icons/react';

/**
 * An area's chat, its tab „Team“ – where the area opens (the user, 2026-12-24): the view beside its
 * files and agents, under the same title – the area is its one chat, nothing to open besides.
 * Channels made before (there are no new ones) stand as pills above it. Everyone who sees the area
 * reads along. One's own area's chat is the one with oneself (the user, 2026-12-21) – made the
 * first time it is opened.
 */
export function Component() {
  const { areaId = '', channelId } = useParams();
  const ui = useCloud();
  const chatUi = useChatOrNull();
  const navigate = useNavigate();
  const shownCall = useShownCall();
  const { workspace } = ui;
  const areas = withOwnArea(ui.home);
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const self = chatUi?.home?.direct.find((each) => each.person?.id === ui.userId);
  const channels = area?.personal
    ? self && [self]
    : chatUi?.home?.areas.find((each) => each.id === areaId)?.channels;
  const open = channels?.find((each) => each.id === channelId) ?? channels?.[0];
  // One's own without its chat yet: made now – it then comes with the chats' home.
  const openDirect = useOpenChatDirect(workspace.id);
  // Refused: on to the area's own page, not a page that stays empty.
  const { mutate: makeSelf, isIdle, isError } = openDirect;
  const making = Boolean(area?.personal && chatUi?.home && !self && !isError);
  useEffect(() => {
    if (making && isIdle) makeSelf(ui.userId);
  }, [making, isIdle, makeSelf, ui.userId]);
  const head = useAreaHead(area, 'chat');
  // Gone, not one's to see, or without a channel: the area's own page says so.
  if ((areas && !area) || (chatUi?.home && !open && !making && !openDirect.isPending)) {
    return <Navigate to={routes.cloudArea(workspace.id, areaId)} replace />;
  }
  const own = channels?.[0];
  return (
    <CloudPage
      docTitle={area ? `${area.name} | Team` : 'Team'}
      {...head}
      lead={area ? <AreaMark area={area} size="head" /> : null}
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
                routes.cloudAreaChat(workspace.id, areaId, id === own?.id ? undefined : id),
              )
            }
            segments={channels.map((channel, index) => ({
              value: channel.id,
              label: index === 0 ? 'Allgemein' : channel.name,
              icon: ChatCircleIcon,
              count: channel.unread || undefined,
            }))}
          />
        ) : undefined
      }
      nodes={[]}
      tab={
        head.tab && {
          ...head.tab,
          at: [...head.tab.at, Math.max(0, channels?.findIndex((each) => each === open) ?? 0)],
          waits: !open,
        }
      }
      headRow="if-needed"
      fill
    >
      {() =>
        open ? (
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
