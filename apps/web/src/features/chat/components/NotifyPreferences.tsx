import { useId } from 'react';
import { askToNotify, NOTIFY_ABOUT as ABOUT, tryNotify, useNotifyPrefs } from '@/lib/notify-prefs';
import { Switch } from '@/components/ui/switch';
import { SettingAction, SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { BellIcon } from '@phosphor-icons/react';

const LABEL = 'Mitteilungen zeigen';
const WORDS = `${LABEL} Benachrichtigungen am Computer melden Browser blockiert erlauben`;

/**
 * „Mitteilungen“ in „Einstellungen“: one switch – turned on it asks the browser first (that may only
 * be asked at a click), allowed once it silences them here. A block in the browser is the browser's
 * to lift: the same row says so in the switch's place, and where.
 */
export function NotifyPreferences() {
  const switchId = useId();
  const { state, muted, setMuted } = useNotifyPrefs();
  const on = state === 'on' && !muted;
  return (
    <SettingGroup id="benachrichtigungen" title="Mitteilungen" named={false}>
      {(state === 'on' || state === 'ask') && (
        <SettingRow
          label={LABEL}
          words={WORDS}
          controlId={switchId}
          hint={ABOUT}
          hintId={`${switchId}-hint`}
        >
          <Switch
            id={switchId}
            isSelected={on}
            onChange={(next) => {
              // Silenced once and the browser's leave gone since: it means both.
              setMuted(!next);
              if (next && state === 'ask') void askToNotify();
            }}
            aria-describedby={`${switchId}-hint`}
          />
        </SettingRow>
      )}
      {on && (
        <SettingAction words={`Ausprobieren Test ${WORDS}`} end={<BellIcon />} onPress={tryNotify}>
          Ausprobieren
        </SettingAction>
      )}
      {state === 'off' && (
        <SettingRow label={LABEL} words={WORDS} hint="Erlauben über das Symbol vor der Adresse.">
          <SettingValue>Im Browser blockiert</SettingValue>
        </SettingRow>
      )}
      {state === 'none' && (
        <SettingRow label={LABEL} words={WORDS}>
          <SettingValue>Kann dieser Browser nicht</SettingValue>
        </SettingRow>
      )}
    </SettingGroup>
  );
}
