import { ACCOUNT_EXPORT_URL } from '@/lib/api';
import { PRODUCT_NAME } from '@slider/shared';
import { buttonVariants } from '@/components/ui/button';
import { SettingGroup, SettingRow } from '@/components/setting-rows';
import { cn } from '@/lib/utils';
import { DownloadSimpleIcon } from '@phosphor-icons/react';

/**
 * Data rights (BER-145, DSGVO Art. 15/20): a copy of everything stored about you, by the person
 * themselves. The account itself – and deleting it – is the platform's.
 */
export function ExportDataSection() {
  return (
    <SettingGroup id="daten" title="Deine Daten">
      <SettingRow
        label="Kopie als ZIP"
        hint={`Alles, was ${PRODUCT_NAME} über dich speichert: Profil, Anmeldewege, deine Dateien, Kommentare, Nachrichten, Mails, Agenten und Aufnahmen.`}
      >
        {/* A link that looks like a button: the browser downloads the ZIP itself. */}
        <a
          href={ACCOUNT_EXPORT_URL}
          download
          className={cn(buttonVariants({ variant: 'outline' }))}
        >
          <DownloadSimpleIcon data-icon="inline-start" />
          Herunterladen
        </a>
      </SettingRow>
    </SettingGroup>
  );
}
