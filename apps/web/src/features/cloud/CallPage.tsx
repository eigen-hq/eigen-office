import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { DEFAULT_COVER, useChatOrNull } from '@/features/chat';
import {
  CallClock,
  CallControls,
  callPath,
  CallPagePlace,
  FloatCall,
  useCallsOrNull,
} from '@/features/calls';
import { PageTools } from '@/features/workspaces';
import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { usePeopleCovers } from '@/lib/api';
import { historySteps } from '@/lib/history';
import { PHONE_QUERY } from '@/lib/path-end';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { CloudPage, FIELD_AT_FOOT, type Crumb } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';
import { areaCover, areaTrail, withOwnArea } from './lib/areas';
import { ArrowsInIcon, PhoneIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * The call one is in, large: a page of its own below the area's „Team“ or the chat it goes on in (the
 * user, 2026-12-31) – its path leads back, the call goes on in the head there. Its buttons stand in
 * the page's head, its pictures fill the page (`CallProvider` puts them into `CallPagePlace`). Not in
 * a call here (hung up, loaded anew): on to the conversation.
 */
export function Component() {
  const { areaId, channelId = '' } = useParams();
  const navigate = useNavigate();
  const ui = useCloud();
  const { workspace } = ui;
  const chatUi = useChatOrNull();
  const phone = useMediaQuery(PHONE_QUERY);
  const covers = usePeopleCovers(workspace.id);
  const snap = useCallsOrNull()?.snap;
  const call = snap?.active && snap.calls.get(snap.active.callId);
  const here = !!call && (areaId ? call.areaId === areaId : call.channelId === channelId);
  const chat = areaId
    ? routes.cloudAreaChat(workspace.id, areaId)
    : routes.cloudChat(workspace.id, channelId);
  // Which of an area's channels it goes on in, the call says – still known as it is hung up.
  const [last, setLast] = useState('');
  const now = here ? callPath(call) : last;
  if (now !== last) setLast(now);
  const conversation = now.startsWith(chat) ? now : chat;
  if (!here && !snap?.joining) return <Navigate to={conversation} replace />;

  const areas = withOwnArea(ui.home) ?? [];
  const area = areas.find((each) => each.id === areaId);
  const channel = chatUi?.channel(channelId);
  const person = channel?.kind === 'direct' ? channel.person : null;
  const theirs = covers.isPending ? null : ((person && covers.data?.[person.id]) ?? DEFAULT_COVER);
  const name = area?.name ?? channel?.name ?? '';
  const above: Crumb[] = areaId
    ? area
      ? areaTrail(workspace.id, areas, area, 'chat')
      : []
    : [{ label: t('Team') }, { label: name || t('Chat'), to: conversation }];
  return (
    <CloudPage
      docTitle={name ? t('{{name}} | Anruf', { name }) : t('Anruf')}
      title={t('Anruf')}
      lead={<PhoneIcon className="size-6" />}
      cover={area ? (areaCover(area, areas) ?? DEFAULT_COVER) : person ? theirs : DEFAULT_COVER}
      crumbs={[...above, { label: t('Anruf') }]}
      subtitle={
        phone ? (
          // Clear of the picture, over which a phone's head has its buttons.
          <div className="flex items-center justify-between pr-1.5">
            <CallClock />
            <CallControls />
          </div>
        ) : (
          <CallClock />
        )
      }
      actions={
        <>
          <FloatCall size="icon" />
          {/* As „Zurück“, where „Vergrößern“ stood (the user, 2026-12-31). */}
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Verkleinern')}
            title={t('Verkleinern')}
            onPress={() =>
              void (historySteps().back ? navigate(-1) : navigate(conversation, { replace: true }))
            }
          >
            <ArrowsInIcon />
          </Button>
        </>
      }
      nodes={[]}
      fill
    >
      {() => (
        <div
          className={cn('flex min-h-0 flex-1 flex-col', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {/* At the end of the row under the title, as in the conversation's head. */}
          {!phone && (
            <PageTools besideSearch inHead>
              <CallControls className="pr-1.5" />
            </PageTools>
          )}
          <CallPagePlace />
        </div>
      )}
    </CloudPage>
  );
}
