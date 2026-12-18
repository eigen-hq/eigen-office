import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { handCodeToDesktop, useMe } from '@/lib/api';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { routes } from '@/lib/routes';
import { APP_NAMES } from '@/lib/apps';
import { ErrorText } from '@/ui';
import { Icon } from '@/components/icon';
import { PRODUCT_COMPOUND, PRODUCT_NAME } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { linkVariants } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';

/**
 * Any app may claim the app's scheme and open this page with its own challenge: the page says to go
 * on only from one's own app (a verified https return would close it – App Links, associated
 * domains).
 */
const ONLY_FROM_THE_APP =
  'Bestätige nur, wenn du die Anmeldung gerade selbst in der App begonnen hast.';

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
  // `app=sender`: Sender's app asked (`desktop/sender`), else Cloud's (`desktop/cloud`) – the code
  // goes to its scheme; `app=tablet`: the iPad or Android app (`mobile/`), all of the office.
  const asked = params.get('app');
  const tablet = asked === 'tablet';
  const app = asked === 'sender' ? 'sender' : 'cloud';
  const scheme = tablet ? 'tablet' : app;
  // Only in compounds („Eigen-Office-App“), hyphenated like everywhere.
  const name = tablet ? PRODUCT_COMPOUND : APP_NAMES[app];
  const device = tablet ? 'Tablet' : 'Computer';
  const docTitle = tablet ? `${PRODUCT_NAME} App | ${PRODUCT_NAME}` : `${name} Desktop | ${name}`;
  const { data: me } = useMe();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!challenge || !state) {
    return (
      <CenteredLayout app={tablet ? null : app} docTitle={docTitle}>
        <CenteredCard
          icon={<Icon name={tablet ? 'tabletMac' : 'desktopWindows'} size={28} />}
          title="Dieser Link ist unvollständig"
          message={`Starte die Anmeldung in der ${name}-App noch einmal über „Anmelden“.`}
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
      setError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
    } finally {
      setBusy(false);
    }
  };

  if (link) {
    return (
      <CenteredLayout app={tablet ? null : app} docTitle={docTitle}>
        <CenteredCard
          icon={<Icon name="checkCircle" size={28} />}
          title="Zurück zur App"
          message={
            add
              ? `Das Konto ist jetzt in der ${name}-App. Du kannst dieses Fenster schließen.`
              : `Die ${name}-App ist jetzt angemeldet. Du kannst dieses Fenster schließen.`
          }
        >
          <Button
            variant="outline"
            onPress={() => window.location.assign(link)}
            size="lg"
            className="w-full"
          >
            {name}-App öffnen
          </Button>
        </CenteredCard>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout app={tablet ? null : app} docTitle={docTitle}>
      <CenteredCard
        icon={<Icon name={tablet ? 'tabletMac' : 'desktopWindows'} size={28} />}
        title={add ? `Konto zur ${name}-App hinzufügen` : `In der ${name}-App anmelden`}
        message={`${
          me?.user
            ? add
              ? `Das Konto ${me.user.name} (${me.user.email}) kommt in der App zu deinen anderen dazu.`
              : `Die App auf deinem ${device} bekommt Zugriff auf das Konto ${me.user.name}.`
            : `Die App auf deinem ${device} bekommt Zugriff auf dein Konto.`
        } ${ONLY_FROM_THE_APP}`}
      >
        <div className="flex w-full flex-col gap-3">
          <Button
            size="xl"
            isPending={busy}
            onPress={() => void confirm()}
            className="shadow-glow w-full"
          >
            {busy && <Spinner data-icon="inline-start" />}
            {add ? 'Dieses Konto hinzufügen' : 'In der App anmelden'}
          </Button>
          {/* Another account than the browser is on: signed in here first, then back – a full
          page load (a plain `<a>`, not the router's way). */}
          <a
            href={routes.addAccount(`${window.location.pathname}${window.location.search}`)}
            className={linkVariants({ variant: 'inline', className: 'self-center text-sm' })}
          >
            Anderes Konto verwenden
          </a>
          {error && (
            <ErrorText role="alert" size="xs">
              {error}
            </ErrorText>
          )}
        </div>
      </CenteredCard>
    </CenteredLayout>
  );
}
