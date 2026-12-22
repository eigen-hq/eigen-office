import type { MailSyncMinutes } from '@slider/shared';
import { useMailSync, useSetMailSync } from '@/lib/api';
import { ValueChoice } from '@/components/value-choice';
import { useMailListLook, type MailDelay, type MailPictures } from '../../hooks/useMailListLook';
import { SettingGroup, SettingRow } from '@/components/setting-rows';

const PICTURE_SEGMENTS = [
  { value: 'ask', label: 'Nachfragen' },
  { value: 'always', label: 'Immer laden' },
] as const satisfies readonly { value: MailPictures; label: string }[];

const DELAY_SEGMENTS = [
  { value: '0', label: 'Nie' },
  { value: '10', label: '10 Sek.' },
  { value: '30', label: '30 Sek.' },
  { value: '60', label: '1 Min.' },
  { value: '300', label: '5 Min.' },
] as const satisfies readonly { value: `${MailDelay}`; label: string }[];

const SYNC_SEGMENTS = [
  { value: '1', label: '1 Min.' },
  { value: '5', label: '5 Min.' },
  { value: '15', label: '15 Min.' },
  { value: '60', label: '1 Std.' },
  { value: '0', label: 'Von Hand' },
] as const satisfies readonly { value: `${MailSyncMinutes}`; label: string }[];

/**
 * „Post“ in „Einstellungen“: whether an open mail's pictures from outside load at once, how
 * long a mail waits before it goes, how often mail is fetched (the account's; the
 * other two are kept in this browser).
 */
export function MailPreferences() {
  const [look, setLook] = useMailListLook();
  const sync = useMailSync().data;
  const setSync = useSetMailSync();
  const syncValue = sync ? (String(sync.minutes) as `${MailSyncMinutes}`) : null;
  return (
    <SettingGroup id="mail" title="Post">
      <SettingRow
        label="Bilder von außen"
        hint="Laden verrät dem Absender, dass du die Mail geöffnet hast."
      >
        <ValueChoice
          label="Bilder von außen"
          segments={PICTURE_SEGMENTS}
          value={look.pictures}
          onChange={(pictures) => setLook({ pictures })}
        />
      </SettingRow>
      <SettingRow
        label="Mail zurückholen"
        words="Mail zurückholen Senden verzögern rückgängig"
        hint="So lange wartet eine Mail nach „Senden“ noch und lässt sich zurückholen."
      >
        <ValueChoice
          label="Mail zurückholen"
          segments={DELAY_SEGMENTS}
          value={String(look.delay) as `${MailDelay}`}
          onChange={(delay) => setLook({ delay: Number(delay) as MailDelay })}
        />
      </SettingRow>
      {syncValue && (
        <SettingRow label="Mails abrufen">
          <ValueChoice
            label="Mails abrufen"
            segments={SYNC_SEGMENTS}
            value={syncValue}
            onChange={(minutes) => setSync.mutate(Number(minutes) as MailSyncMinutes)}
          />
        </SettingRow>
      )}
    </SettingGroup>
  );
}
