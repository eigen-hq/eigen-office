import { useId } from 'react';
import type { MailSyncMinutes } from '@slider/shared';
import { useMailSync, useSetMailSync } from '@/lib/api';
import { useMailListLook, type MailDelay } from '../../hooks/useMailListLook';
import { SettingGroup, SettingRow, SettingSelect } from '@/components/settings';
import { Switch } from '@/components/ui/switch';

const DELAYS = [
  { value: '0', label: 'Gar nicht' },
  { value: '10', label: '10 Sekunden' },
  { value: '30', label: '30 Sekunden' },
  { value: '60', label: '1 Minute' },
  { value: '300', label: '5 Minuten' },
] as const satisfies readonly { value: `${MailDelay}`; label: string }[];

const SYNCS = [
  { value: '1', label: 'Jede Minute' },
  { value: '5', label: 'Alle 5 Minuten' },
  { value: '15', label: 'Alle 15 Minuten' },
  { value: '60', label: 'Jede Stunde' },
  { value: '0', label: 'Nur von Hand' },
] as const satisfies readonly { value: `${MailSyncMinutes}`; label: string }[];

/**
 * „Post“ in „Einstellungen“: whether an open mail's pictures from outside load at once, how
 * a conversation opens, how long a mail waits before it goes, how often mail is fetched (the
 * account's; the others are kept in this browser).
 */
export function MailPreferences() {
  const picturesId = useId();
  const threadsId = useId();
  const [look, setLook] = useMailListLook();
  const sync = useMailSync().data;
  const setSync = useSetMailSync();
  const syncValue = sync ? (String(sync.minutes) as `${MailSyncMinutes}`) : null;
  return (
    <SettingGroup id="mail" title="Post" named={false} spaced>
      <SettingRow
        label="Externe Bilder automatisch laden"
        words="Externe Bilder automatisch gleich von außen laden nachfragen"
        controlId={picturesId}
        hint="Kann dem Absender verraten, dass du die Mail geöffnet hast."
        hintId={`${picturesId}-hint`}
      >
        <Switch
          id={picturesId}
          aria-describedby={`${picturesId}-hint`}
          isSelected={look.pictures === 'always'}
          onChange={(on) => setLook({ pictures: on ? 'always' : 'ask' })}
        />
      </SettingRow>
      <SettingRow
        label="Verläufe aufgeklappt öffnen"
        words="Verläufe aufgeklappt öffnen Unterhaltung Konversation Thread zugeklappt"
        controlId={threadsId}
      >
        <Switch
          id={threadsId}
          isSelected={look.threads === 'open'}
          onChange={(on) => setLook({ threads: on ? 'open' : 'latest' })}
        />
      </SettingRow>
      <SettingRow
        label="Senden verzögern"
        words="Senden verzögern Mail zurückholen rückgängig"
        hint="So lange kannst du eine Mail noch zurückholen."
      >
        <SettingSelect
          label="Senden verzögern"
          options={DELAYS}
          value={String(look.delay) as `${MailDelay}`}
          onChange={(delay) => setLook({ delay: Number(delay) as MailDelay })}
        />
      </SettingRow>
      {syncValue && (
        <SettingRow label="Mails abrufen">
          <SettingSelect
            label="Mails abrufen"
            options={SYNCS}
            value={syncValue}
            onChange={(minutes) => setSync.mutate(Number(minutes) as MailSyncMinutes)}
          />
        </SettingRow>
      )}
    </SettingGroup>
  );
}
