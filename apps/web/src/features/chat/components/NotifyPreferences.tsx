import { useId } from 'react';
import type { NotifyAbout } from '@slider/shared';
import { askToNotify, tryNotify, useNotifyAbout, useNotifyPrefs } from '@/lib/notify-prefs';
import { Switch } from '@/components/ui/switch';
import { SettingAction, SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { BellIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The tab says of what (the user, 2026-12-28): the name says where. */
const LABEL = t('Auf diesem Gerät anzeigen');
const WORDS = t(
  '{{label}} Benachrichtigungen zeigen Mitteilungen am Computer Handy melden Browser blockiert erlauben',
  { label: LABEL },
);

/** What one may be told of, in the bars' order: people first, then Post and Aufgaben. */
const KINDS: readonly { id: keyof NotifyAbout; label: string; words: string; hint?: string }[] = [
  { id: 'messages', label: t('Nachrichten'), words: t('Nachrichten Chat Gruppe direkt') },
  {
    id: 'mentions',
    label: t('Erwähnungen'),
    words: t('Erwähnungen @ genannt Name'),
    hint: t('Auch in stummen Chats und in Bereichen.'),
  },
  { id: 'calls', label: t('Anrufe'), words: t('Anrufe Videoanruf klingeln') },
  { id: 'mails', label: t('Neue Mails'), words: t('Neue Mails Post Posteingang') },
  {
    id: 'newsletters',
    label: t('Newsletter und Werbung'),
    words: t('Newsletter News Werbung Mails'),
    hint: t('In der Zahl am App-Symbol zählen sie immer mit.'),
  },
  {
    id: 'todos',
    label: t('Aufgaben'),
    words: t('Aufgaben Eingang zugewiesen'),
    hint: t('Wenn eine neu in deinem Eingang liegt.'),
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
      <SettingGroup id="benachrichtigungen" title={t('Benachrichtigungen')} named={false} spaced>
        {(state === 'on' || state === 'ask') && (
          <SettingRow label={LABEL} words={WORDS} controlId={id}>
            <Switch
              id={id}
              isSelected={on}
              onChange={(next) => {
                // Silenced once and the browser's leave gone since: it means both.
                setMuted(!next);
                if (next && state === 'ask') void askToNotify();
              }}
            />
          </SettingRow>
        )}
        {on && (
          <SettingAction
            words={t('Ausprobieren Test {{words}}', { words: WORDS })}
            end={<BellIcon />}
            onPress={tryNotify}
          >
            {t('Ausprobieren')}
          </SettingAction>
        )}
        {state === 'off' && (
          <SettingRow
            label={LABEL}
            words={WORDS}
            hint={t('Erlauben über das Symbol vor der Adresse.')}
          >
            <SettingValue>{t('Im Browser blockiert')}</SettingValue>
          </SettingRow>
        )}
        {state === 'none' && (
          <SettingRow label={LABEL} words={WORDS}>
            <SettingValue>{t('Kann dieser Browser nicht')}</SettingValue>
          </SettingRow>
        )}
      </SettingGroup>
      <SettingGroup id="benachrichtigen-bei" title={t('Benachrichtigen bei')} spaced>
        {KINDS.map(({ id: kind, label, words, hint }) => {
          // Newsletters are mails: none told, none of them either.
          const off = kind === 'newsletters' && !about.mails;
          return (
            <SettingRow
              key={kind}
              label={label}
              words={t('{{words}} Benachrichtigungen Mitteilungen', { words })}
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
