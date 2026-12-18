import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { answerAppRequest, useAppRequest, useMe } from '@/lib/api';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { ErrorText } from '@/ui';
import { Icon } from '@/components/icon';
import { PRODUCT_NAME } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

/**
 * The connection is to all the apps (the MCP server „Eigen Office“): the page says Eigen Office, its head
 * the app one is in (Eigen Office has no mark of its own).
 */
const DOC_TITLE = `KI-App verbinden | ${PRODUCT_NAME}`;

/**
 * `/verbinden?anfrage=…` – an AI app (Claude, ChatGPT …) asks to be let into the account over
 * MCP (OAuth, `routes/app-connections.ts`). Signed in (the account gate sees to that), the
 * person sees which app and where it goes back to, and allows or
 * declines; either way the browser goes back to the app. Never on opening – no page can let an
 * app in unasked.
 */
export function Component() {
  const [params] = useSearchParams();
  const request = params.get('anfrage') ?? '';
  const asked = useAppRequest(request);
  const { data: me } = useMe();
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'approve' | 'deny' | null>(null);

  if (!request || asked.isError) {
    return (
      <CenteredLayout docTitle={DOC_TITLE}>
        <CenteredCard
          icon={<Icon name="error" size={28} />}
          title="Diese Anfrage gilt nicht mehr"
          message={asked.error?.message ?? 'Starte die Verbindung in der KI-App noch einmal.'}
        />
      </CenteredLayout>
    );
  }
  if (!asked.data) {
    return (
      <CenteredLayout docTitle={DOC_TITLE}>
        <CenteredCard
          icon={<Icon name="autoAwesome" size={28} />}
          title="KI-App verbinden"
          message="Einen Moment …"
        />
      </CenteredLayout>
    );
  }

  const { clientName, redirectHost } = asked.data;
  const answer = async (choice: 'approve' | 'deny') => {
    setBusy(choice);
    setError(null);
    try {
      const { redirectUrl } = await answerAppRequest(
        choice,
        request,
        // The installation's one workspace: held to none, it is that one.
        null,
      );
      setDone(choice);
      window.location.assign(redirectUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
      setBusy(null);
    }
  };

  if (done) {
    return (
      <CenteredLayout docTitle={DOC_TITLE}>
        <CenteredCard
          icon={<Icon name={done === 'approve' ? 'checkCircle' : 'close'} size={28} />}
          title={done === 'approve' ? `${clientName} ist verbunden` : 'Abgelehnt'}
          message="Zurück zur App … Du kannst dieses Fenster schließen."
        />
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout docTitle={DOC_TITLE}>
      <CenteredCard
        icon={<Icon name="autoAwesome" size={28} />}
        title={`${clientName} mit ${PRODUCT_NAME} verbinden?`}
        message={
          <>
            {clientName} handelt dann {me?.user ? `als ${me.user.name}` : 'in deinem Namen'}, mit
            allen deinen Rechten: Es darf Dateien, Dokumente, Nachrichten und Kommentare lesen,
            ändern und löschen, sie teilen und ändern, wer sie sehen darf. Zurück geht es an{' '}
            <strong className="font-medium text-fg">{redirectHost}</strong>.
          </>
        }
      >
        <div className="flex w-full flex-col gap-3">
          <Button
            size="xl"
            isPending={busy === 'approve'}
            isDisabled={busy !== null}
            onPress={() => void answer('approve')}
            className="shadow-glow w-full"
          >
            {busy === 'approve' && <Spinner data-icon="inline-start" />}
            Zulassen
          </Button>
          <Button
            variant="ghost"
            isPending={busy === 'deny'}
            isDisabled={busy !== null}
            onPress={() => void answer('deny')}
            size="lg"
            className="w-full"
          >
            {busy === 'deny' && <Spinner data-icon="inline-start" />}
            Ablehnen
          </Button>
          <p className="text-xs text-fg-subtle">
            Unter Konto → KI-Apps kannst du die Verbindung jederzeit entfernen.
          </p>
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
