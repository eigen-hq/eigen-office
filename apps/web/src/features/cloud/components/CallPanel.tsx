import { useEffect, useEffectEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useCallRecord } from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import {
  CLOUD_CALL_PARAM,
  CLOUD_EVENT_PARAM,
  CLOUD_FILE_PARAM,
  CLOUD_PROFILE_PARAM,
  CLOUD_TODO_PARAM,
  routes,
} from '@/lib/routes';
import { PanelPresence } from '@/components/motion';
import { SidePanel } from '@/components/side-panel';
import { useCloud } from '../hooks/useCloud';
import { CallMeta, CallRecordStack } from './CallRecord';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { PhoneIcon, XIcon } from '@phosphor-icons/react';

/** `?anruf=` beside the page – one panel at a time: a file's, a to-do's or an event's makes way. */
function withCall(search: string, callId: string | null): string {
  const after = new URLSearchParams(search);
  if (callId) after.set(CLOUD_CALL_PARAM, callId);
  else after.delete(CLOUD_CALL_PARAM);
  after.delete(CLOUD_FILE_PARAM);
  after.delete(CLOUD_TODO_PARAM);
  after.delete(CLOUD_PROFILE_PARAM);
  after.delete(CLOUD_EVENT_PARAM);
  return after.size ? `?${after}` : '';
}

/**
 * The call over beside the page: `href` for a call's entry in a chat (the open one's closes it
 * again, as an event's), `close` for Esc and ✕.
 */
export function useShownCall() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const id = params.get(CLOUD_CALL_PARAM);
  return {
    id,
    href: (callId: string) =>
      `${location.pathname}${withCall(location.search, id === callId ? null : callId)}`,
    close: () =>
      setParams((current) => new URLSearchParams(withCall(`?${current}`, null)), {
        replace: true,
      }),
  };
}

/**
 * A call that is over, in the side panel beside the page – as an event or a to-do: when, how
 * long, who in its head; the notes the AI wrote, then what was said. The chat it stands in moves
 * aside for it and stays. Esc or ✕ closes it.
 */
export function CallPanel() {
  const ui = useCloud();
  const shown = useShownCall();
  const record = useCallRecord(shown.id ?? '', shown.id !== null);
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!shown.id || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    shown.close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  if (!shown.id) return <PanelPresence />;
  const call = record.data;
  return (
    <PanelPresence>
      <SidePanel aria-label="Anruf">
        <header className="page-head flex shrink-0 flex-col gap-1.5 border-b border-border py-2.5 pr-2.5 pl-5">
          <div className="flex items-center gap-2">
            <PhoneIcon className="size-4 shrink-0 text-muted-foreground" />
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">Anruf</h2>
            <Button
              aria-label="Anruf schließen (Esc)"
              size="icon"
              onPress={shown.close}
              variant="ghost"
              title="Anruf schließen (Esc)"
            >
              <XIcon />
            </Button>
          </div>
          {call && <CallMeta record={call} />}
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-5">
          {record.isPending ? (
            <Skeleton aria-hidden className="h-40" />
          ) : !call ? (
            <div className="m-auto">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle role="heading" aria-level={2}>
                    Anruf nicht gefunden
                  </EmptyTitle>
                  <EmptyDescription>
                    {record.error?.message ?? 'Diesen Anruf gibt es nicht.'}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <CallRecordStack
              record={call}
              workspaceId={ui.workspace.id}
              agentHref={(agentId) => routes.cloudAgent(ui.workspace.id, agentId)}
            />
          )}
        </div>
      </SidePanel>
    </PanelPresence>
  );
}
