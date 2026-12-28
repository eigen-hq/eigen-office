import { useState } from 'react';
import { useCalendarFeed, useRenewCalendarFeed } from '@/lib/api';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useCloud } from '../../hooks/useCloud';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { SettingRow } from '@/components/settings';
import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const COPY_LABELS = {
  idle: t('Link kopieren'),
  copied: t('Kopiert'),
  failed: t('Nicht kopiert'),
} as const;

/**
 * „Kalender abonnieren“ under Post's „Einstellungen“ › „Kalender“: one's private calendar and one's areas'
 * as one calendar in Apple's or Google's – added once (iCloud carries it to every device), there only to look at.
 * „Abonnieren“ hands it to the calendar app of this device; the link goes into others („Per URL“).
 * A new link ends the old one.
 */
export function CalendarFeed() {
  const ui = useCloud();
  const feed = useCalendarFeed(ui.workspace.id).data;
  const renew = useRenewCalendarFeed(ui.workspace.id);
  const { state, copy } = useCopyToClipboard();
  const [renewing, setRenewing] = useState(false);
  return (
    <>
      <SettingRow
        label={t('Kalender abonnieren')}
        hint={t('Privat und deine Bereiche in Apple- oder Google-Kalender, dort zum Ansehen.')}
      >
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            isDisabled={!feed}
            onPress={() => {
              if (feed) window.location.href = feed.url.replace(/^https?:/, 'webcal:');
            }}
          >
            {t('Abonnieren')}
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
            label={t('Aktionen für das Abo')}
            actions={[
              {
                label: t('Neuer Link'),
                icon: <ArrowClockwiseIcon />,
                onSelect: () => setRenewing(true),
              },
            ]}
          />
        </div>
      </SettingRow>
      <p role="status" className="sr-only">
        {state === 'copied'
          ? t('Link kopiert')
          : state === 'failed'
            ? t('Kopieren fehlgeschlagen')
            : ''}
      </p>
      {renewing && (
        <ConfirmDialog
          onClose={() => setRenewing(false)}
          title={t('Neuen Link erstellen?')}
          description={t('Wo der bisherige Link abonniert ist, kommen dann keine Termine mehr an.')}
          confirmLabel={t('Neuer Link')}
          confirmIcon={ArrowClockwiseIcon}
          pending={renew.isPending}
          onConfirm={() =>
            renew.mutate(undefined, {
              onSuccess: () => setRenewing(false),
              onError: (error) => ui.notify(error.message, 'danger'),
            })
          }
        />
      )}
    </>
  );
}
