import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { handCodeToDesktop } from '@/lib/api';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { APP_NAME } from '@/lib/app';
import { PRODUCT_COMPOUND, PRODUCT_NAME } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { CheckCircleIcon, DesktopIcon, DeviceTabletIcon } from '@phosphor-icons/react';
import { useAccount } from './hooks/useAccount';
import { t } from '@/lib/i18n';

/**
 * Any app may claim the app's scheme and open this page with its own challenge: the page says to go
 * on only from one's own app (a verified https return would close it – App Links, associated
 * domains).
 */
const ONLY_FROM_THE_APP = t(
  'Bestätige nur, wenn du die Anmeldung gerade selbst in der App begonnen hast.',
);

/**
 * `/desktop-anmelden?challenge=…&state=…` – „Anmelden“ in the desktop app opens it in the
 * browser (BER-201). Signed in (the account gate sees to that), one click hands the app a
 * one-time code through `eigen-office://auth`; never on opening, so no page can sign an app in
 * unasked.
 */
export function Component() {
  const [params] = useSearchParams();
  const challenge = params.get('challenge') ?? '';
  const state = params.get('state') ?? '';
  // „Weiteres Konto hinzufügen“ in the app: the account goes to its pages, beside the others.
  const add = params.get('add') === '1';
  // `app=tablet`: the iPad or Android app (`mobile/`) asked, `app=cloud`: Cloud's (`desktop/cloud`),
  // none: Eigen Office's (`desktop`) – the code goes to its scheme.
  const app = params.get('app');
  const tablet = app === 'tablet';
  const scheme = tablet || app === 'cloud' ? app : 'slider';
  // Only in compounds („Eigen-Office-App“), hyphenated like everywhere.
  const name = app === 'cloud' ? APP_NAME : PRODUCT_COMPOUND;
  const device = tablet ? t('Tablet') : t('Computer');
  const docTitle = tablet
    ? t('{{productName}} App | {{productName}}', { productName: PRODUCT_NAME })
    : t('{{name}} Desktop | {{name}}', { name });
  const { user } = useAccount();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!challenge || !state) {
    return (
      <CenteredLayout docTitle={docTitle}>
        <CenteredCard
          icon={tablet ? <DeviceTabletIcon /> : <DesktopIcon />}
          title={t('Dieser Link ist unvollständig')}
          message={t('Starte die Anmeldung in der {{name}}-App noch einmal über „Anmelden“.', {
            name,
          })}
        />
      </CenteredLayout>
    );
  }

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const target = await handCodeToDesktop(challenge, state, scheme);
      setLink(target);
      window.location.assign(target);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('Das hat nicht geklappt.'));
    } finally {
      setBusy(false);
    }
  };

  if (link) {
    return (
      <CenteredLayout docTitle={docTitle}>
        <CenteredCard
          icon={<CheckCircleIcon />}
          title={t('Zurück zur App')}
          message={
            add
              ? t('Das Konto ist jetzt in der {{name}}-App. Du kannst dieses Fenster schließen.', {
                  name,
                })
              : t('Die {{name}}-App ist jetzt angemeldet. Du kannst dieses Fenster schließen.', {
                  name,
                })
          }
        >
          <Button
            variant="outline"
            onPress={() => window.location.assign(link)}
            size="lg"
            className="w-full"
          >
            {t('{{name}}-App öffnen', { name })}
          </Button>
        </CenteredCard>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout docTitle={docTitle}>
      <CenteredCard
        icon={tablet ? <DeviceTabletIcon /> : <DesktopIcon />}
        title={
          add
            ? t('Konto zur {{name}}-App hinzufügen', { name })
            : t('In der {{name}}-App anmelden', { name })
        }
        message={`${
          add
            ? t('Das Konto {{name}} ({{email}}) kommt in der App zu deinen anderen dazu.', {
                name: user.name,
                email: user.email,
              })
            : t('Die App auf deinem {{device}} bekommt Zugriff auf das Konto {{name}}.', {
                device,
                name: user.name,
              })
        } ${ONLY_FROM_THE_APP}`}
      >
        <div className="flex w-full flex-col gap-3">
          <Button size="lg" isPending={busy} onPress={() => void confirm()} className="w-full">
            {busy && <Spinner data-icon="inline-start" />}
            {add ? t('Dieses Konto hinzufügen') : t('In der App anmelden')}
          </Button>
          {error && <FieldError>{error}</FieldError>}
        </div>
      </CenteredCard>
    </CenteredLayout>
  );
}
