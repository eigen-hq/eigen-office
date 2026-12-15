import { AppTag } from '@/features/cloud';
import { askToNotify, NOTIFY_ABOUT as ABOUT, useNotifyPrefs } from '@/lib/notify-prefs';
import { Button, Section, Toggle } from '@/ui';

/**
 * Sender's notifications in `/einstellungen`: allow them (browsers ask only at a click), silence
 * them here once allowed, or bring back the offer in the account menu. A block in the browser is the
 * browser's to lift – it says where.
 */
export function NotifyPreferences() {
  const { state, later, muted, setLater, setMuted } = useNotifyPrefs();
  return (
    <Section
      id="benachrichtigungen"
      title="Benachrichtigungen"
      aside={<AppTag app="sender" />}
      description={`${ABOUT} Gilt für diesen Browser.`}
    >
      <div className="flex flex-col divide-y divide-hairline">
        {state === 'on' && (
          <Toggle
            className="pb-3"
            label="Am Computer melden"
            description="Nachrichten aus anderen Chats als dem offenen, Erwähnungen und Anrufe; Nachrichten auch, wenn Sender geschlossen ist"
            checked={!muted}
            onChange={(on) => setMuted(!on)}
          />
        )}
        {state === 'ask' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
              <span className="text-sm text-fg">
                Am Computer melden
                <span className="block text-xs text-fg-subtle">
                  Noch nicht erlaubt – der Browser fragt nach einem Klick
                </span>
              </span>
              <Button size="sm" variant="primary" onClick={() => void askToNotify()}>
                Einschalten
              </Button>
            </div>
            <Toggle
              className="pt-3"
              label="Im Kontomenü anbieten"
              description="„Nichts verpassen“ im Kontomenü, bis du es einschaltest"
              checked={!later}
              onChange={(on) => setLater(!on)}
            />
          </>
        )}
        {state === 'off' && (
          <p className="text-sm text-fg">
            Im Browser blockiert
            <span className="block text-xs text-fg-subtle">
              Erlaube sie über das Symbol links in der Adressleiste (Website-Einstellungen).
            </span>
          </p>
        )}
        {state === 'none' && (
          <p className="text-sm text-fg-subtle">Dieser Browser zeigt keine Benachrichtigungen.</p>
        )}
      </div>
    </Section>
  );
}
