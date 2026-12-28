import { ACCOUNT_EXPORT_URL } from '@/lib/api';
import { buttonVariants } from '@/components/ui/button';
import { SETTING_ACTION, useSettingHit } from '@/components/settings';
import { cn } from '@/lib/utils';
import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * Data rights (BER-145, DSGVO Art. 15/20): a copy of everything stored about you, by the person
 * themselves. The account itself – and deleting it – is the platform's.
 */
export function ExportDataRow() {
  if (!useSettingHit(t('Kopie deiner Daten als ZIP herunterladen Export'))) return null;
  return (
    // A link that looks like a row: the browser downloads the ZIP itself.
    <a
      data-setting-row=""
      href={ACCOUNT_EXPORT_URL}
      download
      title={t('Profil, Dateien, Kommentare, Nachrichten, Mails, Agenten und Aufnahmen')}
      className={cn(buttonVariants({ variant: 'ghost' }), SETTING_ACTION)}
    >
      {t('Kopie deiner Daten herunterladen')}
      <span className="flex items-center gap-2 text-muted-foreground">
        {t('ZIP')}
        <DownloadSimpleIcon />
      </span>
    </a>
  );
}
