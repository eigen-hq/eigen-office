import { useId } from 'react';
import type { NotifyAbout } from '@slider/shared';
import { askToNotify, tryNotify, useNotifyAbout, useNotifyPrefs } from '@/lib/notify-prefs';
import { Switch } from '@/components/ui/switch';
import { SettingAction, SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { BellIcon } from '@phosphor-icons/react';

const LABEL = 'Benachrichtigungen zeigen';
const WORDS = `${LABEL} Mitteilungen am Computer Handy melden Browser blockiert erlauben`;

/** What one may be told of, in the bars' order: people first, then Post and Aufgaben. */
const KINDS: readonly { id: keyof NotifyAbout; label: string; words: string; hint?: string }[] = [
  { id: 'messages', label: 'Nachrichten', words: 'Nachrichten Chat Gruppe direkt' },
  {
    id: 'mentions',
    label: 'Erwähnungen',
    words: 'Erwähnungen @ genannt Name',
    hint: 'Auch in stummen Chats und in Bereichen.',
  },
  { id: 'calls', label: 'Anrufe', words: 'Anrufe Videoanruf klingeln' },
  { id: 'mails', label: 'Neue Mails', words: 'Neue Mails Post Posteingang' },
  {
    id: 'newsletters',
    label: 'Newsletter und Werbung',
    words: 'Newsletter News Werbung Mails',
    hint: 'In der Zahl am App-Symbol zählen sie immer mit.',
  },
  {
    id: 'todos',
    label: 'Aufgaben',
    words: 'Aufgaben Eingang zugewiesen',
    hint: 'Wenn eine neu in deinem Eingang liegt.',
  },
];

/**
 * „Benachrichtigungen“ in „Einstellungen“: whether this device tells at all – turned on it asks the
 * browser first (that may only be asked at a click), allowed once it silences them here; a block in
 * the browser is the browser's to lift: the same row says so in the switch's place, and where –, and
 * under it what of, the account's on every device (the user, 2026-12-27).
 */
export function NotifyPreferences() {
  const id = useId();
  const { state, muted, setMuted } = useNotifyPrefs();
  const [about, turn] = useNotifyAbout();
  const on = state === 'on' && !muted;
  return (
    <>
      <SettingGroup id="benachrichtigungen" title="Benachrichtigungen" named={false} spaced>
        {(state === 'on' || state === 'ask') && (
          <SettingRow
            label={LABEL}
            words={WORDS}
            controlId={id}
            hint="Gilt nur für dieses Gerät."
            hintId={`${id}-hint`}
          >
            <Switch
              id={id}
              isSelected={on}
              onChange={(next) => {
                // Silenced once and the browser's leave gone since: it means both.
                setMuted(!next);
                if (next && state === 'ask') void askToNotify();
              }}
              aria-describedby={`${id}-hint`}
            />
          </SettingRow>
        )}
        {on && (
          <SettingAction
            words={`Ausprobieren Test ${WORDS}`}
            end={<BellIcon />}
            onPress={tryNotify}
          >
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
      <SettingGroup
        id="benachrichtigen-bei"
        title="Benachrichtigen bei"
        note="Gilt auf allen deinen Geräten."
        spaced
      >
        {KINDS.map(({ id: kind, label, words, hint }) => {
          // Newsletters are mails: none told, none of them either.
          const off = kind === 'newsletters' && !about.mails;
          return (
            <SettingRow
              key={kind}
              label={label}
              words={`${words} Benachrichtigungen Mitteilungen`}
              controlId={`${id}-${kind}`}
              {...(hint && { hint, hintId: `${id}-${kind}-hint` })}
            >
              <Switch
                id={`${id}-${kind}`}
                isSelected={about[kind] && !off}
                isDisabled={off}
                onChange={(next) => turn({ [kind]: next })}
                {...(hint && { 'aria-describedby': `${id}-${kind}-hint` })}
              />
            </SettingRow>
          );
        })}
      </SettingGroup>
    </>
  );
}
