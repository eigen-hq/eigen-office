import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useCallRecord } from '@/lib/api';
import { CLOUD_CALL_PARAM, routes, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { PanelPresence, TabSlide } from '@/components/motion';
import { PanelBody, PanelHead, PanelNote, PanelSection, PanelTabs } from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import { useCloud } from '../hooks/useCloud';
import { CallFacts, Notes, Transcript } from './CallRecord';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import { t } from '@/lib/i18n';

/** `?anruf=` beside the page – one panel at a time: a file's, a to-do's or an event's makes way. */
function withCall(search: string, callId: string | null): string {
  const after = new URLSearchParams(search);
  for (const each of SIDE_PANEL_PARAMS) after.delete(each);
  if (callId) after.set(CLOUD_CALL_PARAM, callId);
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

const TABS = [
  { value: 'notes', label: t('Notizen') },
  { value: 'lines', label: t('Gesagt') },
] as const;
type Tab = (typeof TABS)[number]['value'];

/**
 * A call that is over, in the side panel beside the page – as a file's details: with whom, when,
 * how long, who was in it; of an older one its notes and what was said, each its tab where it has
 * both. The chat it stands in moves aside for it and stays. Esc or ✕ closes it.
 */
export function CallPanel() {
  const ui = useCloud();
  const shown = useShownCall();
  const record = useCallRecord(shown.id ?? '', shown.id !== null);
  const [tab, setTab] = useState<Tab>('notes');
  useEscapeToClose(!!shown.id, shown.close);
  // It slides in once what it shows is there, as a file's.
  if (!shown.id || record.isPending) return <PanelPresence loading={!!shown.id} />;
  const call = record.data;
  const said = !!call?.lines.length;
  const tabs = said && !!call.notes;
  const shownTab = tabs ? tab : 'notes';
  return (
    <PanelPresence>
      <SidePanel
        aria-label={call ? t('Anruf „{{title}}“', { title: call.title }) : t('Anruf')}
        onClose={shown.close}
      >
        <PanelHead
          title={call?.title || t('Anruf')}
          closeLabel={t('Anruf schließen (Esc)')}
          onClose={shown.close}
        />
        {tabs && (
          <PanelTabs label={t('Zum Anruf')} segments={TABS} value={shownTab} onChange={setTab} />
        )}
        {/* Another tab or call starts at its top. */}
        <TabSlide
          fill
          tab={{ of: `call-${shown.id}`, at: [TABS.findIndex((each) => each.value === shownTab)] }}
        >
          <PanelBody key={`${shown.id}-${shownTab}`}>
            {!call ? (
              <PanelNote>{record.error?.message ?? t('Diesen Anruf gibt es nicht.')}</PanelNote>
            ) : shownTab === 'lines' ? (
              <Transcript record={call} agentId={call.agentId} />
            ) : (
              <>
                <CallFacts record={call} />
                {call.notes ? (
                  <Notes
                    notes={call.notes}
                    workspaceId={ui.workspace.id}
                    agentHref={(agentId) => routes.cloudAgent(ui.workspace.id, agentId)}
                  />
                ) : said ? (
                  <PanelSection title={t('Gesagt')}>
                    <Transcript record={call} agentId={call.agentId} />
                  </PanelSection>
                ) : (
                  <PanelNote>{t('Von diesem Anruf wurde nichts mitgeschrieben.')}</PanelNote>
                )}
              </>
            )}
          </PanelBody>
        </TabSlide>
      </SidePanel>
    </PanelPresence>
  );
}
