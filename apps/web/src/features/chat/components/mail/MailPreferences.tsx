import { useId } from 'react';
import type { MailSyncMinutes } from '@slider/shared';
import { useMailSync, useSetMailSync } from '@/lib/api';
import { useMailListLook, type MailDelay } from '../../hooks/useMailListLook';
import { SettingGroup, SettingRow, SettingSelect } from '@/components/settings';
import { Switch } from '@/components/ui/switch';
import { t } from '@/lib/i18n';

const DELAYS = [
  { value: '0', label: t('Gar nicht') },
  { value: '10', label: t('10 Sekunden') },
  { value: '30', label: t('30 Sekunden') },
  { value: '60', label: t('1 Minute') },
  { value: '300', label: t('5 Minuten') },
] as const satisfies readonly { value: `${MailDelay}`; label: string }[];

const SYNCS = [
  { value: '1', label: t('Jede Minute') },
  { value: '5', label: t('Alle 5 Minuten') },
  { value: '15', label: t('Alle 15 Minuten') },
  { value: '60', label: t('Jede Stunde') },
  { value: '0', label: t('Nur von Hand') },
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
    <SettingGroup id="mail" title={t('Post')} named={false} spaced>
      <SettingRow
        label={t('Externe Bilder automatisch laden')}
        words={t('Externe Bilder automatisch gleich von außen laden nachfragen')}
        controlId={picturesId}
        hint={t('Kann dem Absender verraten, dass du die Mail geöffnet hast.')}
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
        label={t('Verläufe aufgeklappt öffnen')}
        words={t('Verläufe aufgeklappt öffnen Unterhaltung Konversation Thread zugeklappt')}
        controlId={threadsId}
      >
        <Switch
          id={threadsId}
          isSelected={look.threads === 'open'}
          onChange={(on) => setLook({ threads: on ? 'open' : 'latest' })}
        />
      </SettingRow>
      <SettingRow
        label={t('Senden verzögern')}
        words={t('Senden verzögern Mail zurückholen rückgängig')}
        hint={t('So lange kannst du eine Mail noch zurückholen.')}
      >
        <SettingSelect
          label={t('Senden verzögern')}
          options={DELAYS}
          value={String(look.delay) as `${MailDelay}`}
          onChange={(delay) => setLook({ delay: Number(delay) as MailDelay })}
        />
      </SettingRow>
      {syncValue && (
        <SettingRow label={t('Mails abrufen')}>
          <SettingSelect
            label={t('Mails abrufen')}
            options={SYNCS}
            value={syncValue}
            onChange={(minutes) => setSync.mutate({ minutes: Number(minutes) as MailSyncMinutes })}
          />
        </SettingRow>
      )}
    </SettingGroup>
  );
}
