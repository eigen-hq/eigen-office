import { useState } from 'react';
import { useCalendarFeed, useRenewCalendarFeed } from '@/lib/api';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useCalendarPlace } from './useCalendarPlace';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { SettingRow } from '@/components/setting-rows';
import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';

const COPY_LABELS = { idle: 'Link kopieren', copied: 'Kopiert', failed: 'Nicht kopiert' } as const;

/**
 * „Kalender abonnieren“ under „Einstellungen“ › „Kalender“: one's private calendar and one's areas'
 * as one calendar in Apple's or Google's – added once (iCloud carries it to every device), there only to look at.
 * „Abonnieren“ hands it to the calendar app of this device; the link goes into others („Per URL“).
 * A new link ends the old one.
 */
export function CalendarFeed() {
  const ui = useCalendarPlace();
  const feed = useCalendarFeed(ui.workspace.id).data;
  const renew = useRenewCalendarFeed(ui.workspace.id);
  const { state, copy } = useCopyToClipboard();
  const [renewing, setRenewing] = useState(false);
  return (
    <>
      <SettingRow
        label="Kalender abonnieren"
        hint="Privat und deine Bereiche in Apple- oder Google-Kalender, dort zum Ansehen."
      >
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            isDisabled={!feed}
            onPress={() => {
              if (feed) window.location.href = feed.url.replace(/^https?:/, 'webcal:');
            }}
          >
            Abonnieren
          </Button>
          <Button
            variant="ghost"
            isDisabled={!feed}
            onPress={() => feed && void copy(feed.url)}
            // On a phone the icon alone – a tick once copied – so the name keeps its room.
          >
            {state === 'copied' ? (
              <CheckIcon data-icon="inline-start" />
            ) : (
              <CopyIcon data-icon="inline-start" />
            )}
            <span className="max-sm:sr-only">{COPY_LABELS[state]}</span>
          </Button>
          <ActionMenu
            label="Aktionen für das Abo"
            actions={[
              {
                label: 'Neuer Link',
                icon: <ArrowClockwiseIcon />,
                onSelect: () => setRenewing(true),
              },
            ]}
          />
        </div>
      </SettingRow>
      <p role="status" className="sr-only">
        {state === 'copied' ? 'Link kopiert' : state === 'failed' ? 'Kopieren fehlgeschlagen' : ''}
      </p>
      {renewing && (
        <ConfirmDialog
          onClose={() => setRenewing(false)}
          title="Neuen Link erstellen?"
          description="Wo der bisherige Link abonniert ist, kommen dann keine Termine mehr an."
          confirmLabel="Neuer Link"
          confirmIcon={ArrowClockwiseIcon}
          pending={renew.isPending}
          onConfirm={() =>
            renew.mutate(undefined, {
              onSuccess: () => {
                setRenewing(false);
                ui.notify('Neuer Link erstellt – der bisherige geht nicht mehr');
              },
              onError: (error) => ui.notify(error.message, 'danger'),
            })
          }
        />
      )}
    </>
  );
}
