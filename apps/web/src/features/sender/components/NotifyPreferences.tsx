import { useId } from 'react';
import { askToNotify, NOTIFY_ABOUT as ABOUT, tryNotify, useNotifyPrefs } from '@/lib/notify-prefs';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SettingGroup, SettingRow } from '@/components/setting-rows';

/**
 * Sender's notifications in „Einstellungen“: allow them (browsers ask only at a click) or silence
 * them here once allowed. A block in the browser is the browser's to lift – it says where.
 */
export function NotifyPreferences() {
  const switchId = useId();
  const { state, muted, setMuted } = useNotifyPrefs();
  return (
    <SettingGroup id="benachrichtigungen" title="Benachrichtigungen">
      {state === 'on' && (
        <SettingRow
          label="Am Computer melden"
          controlId={switchId}
          hint={ABOUT}
          hintId={`${switchId}-hint`}
        >
          {!muted && (
            <Button variant="outline" onPress={tryNotify}>
              Ausprobieren
            </Button>
          )}
          <Switch
            id={switchId}
            isSelected={!muted}
            onChange={(on) => setMuted(!on)}
            aria-describedby={`${switchId}-hint`}
          />
        </SettingRow>
      )}
      {state === 'ask' && (
        <SettingRow label="Am Computer melden" hint={ABOUT}>
          <Button onPress={() => void askToNotify()}>Einschalten</Button>
        </SettingRow>
      )}
      {state === 'off' && (
        <SettingRow
          label="Im Browser blockiert"
          hint="Erlaubt werden sie über das Symbol links in der Adressleiste."
        />
      )}
      {state === 'none' && <SettingRow label="Dieser Browser zeigt keine Benachrichtigungen" />}
    </SettingGroup>
  );
}
