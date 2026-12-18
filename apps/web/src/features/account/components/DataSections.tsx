import { ACCOUNT_EXPORT_URL } from '@/lib/api';
import { PRODUCT_NAME } from '@slider/shared';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardAction } from '@/components/ui/card';

/**
 * Data rights (BER-145, DSGVO Art. 15/20): a copy of everything stored about you, by the person
 * themselves. The account itself – and deleting it – is the platform's.
 */

/** A link that looks like a button: the browser downloads the ZIP itself. */
function DownloadLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} download className={buttonVariants({ variant: 'outline' })}>
      {label}
    </a>
  );
}

export function ExportDataSection() {
  return (
    <Card role="region" aria-label="Deine Daten" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Deine Daten
        </CardTitle>
        <CardDescription>{`Alles, was ${PRODUCT_NAME} über dich speichert, als ZIP: Profil, Anmeldewege, deine Dateien in der Cloud, Kommentare, Nachrichten, Mails, Agenten und Aufnahmen.`}</CardDescription>
        <CardAction>
          <DownloadLink href={ACCOUNT_EXPORT_URL} label="Daten herunterladen" />
        </CardAction>
      </CardHeader>
    </Card>
  );
}
