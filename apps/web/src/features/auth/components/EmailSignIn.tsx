import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { confirmEmailCode, discoverSso, startEmailLogin } from '@/lib/api';
import { ApiError, signedInAnew } from '@/lib/api-client';
import { useOnPageRestore } from '@/lib/page-restore';
import { Icon } from '@/components/icon';
import { loadPage } from '../lib/load-page';
import { providerLoginUrl } from '../lib/return-to';
import { EmailWelcome } from './EmailWelcome';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

/**
 * The address field of the login page. With login links (`links`, BER-168) it is always there –
 * "Mit E-Mail fortfahren", an account by mail, no password. With only company logins (`sso`,
 * BER-162) it opens from "Mit Firmen-Login anmelden". With company logins on the instance it
 * first looks for the address's and goes there; any other address gets the link – or, without
 * links, the reason there is none. Sent, it takes the mail's code too: the link only works in
 * this browser, and asked for in the desktop app the mail opens it in the system browser.
 */
export function EmailSignIn({
  returnTo,
  sso,
  links,
}: {
  returnTo: string;
  sso: boolean;
  links: boolean;
}) {
  const [open, setOpen] = useState(links);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [welcome, setWelcome] = useState<string | null>(null);
  // Back from the company's provider with the browser's back button: not busy any more.
  useOnPageRestore(() => setBusy(false));

  /** `discover`: look for a company login first – not again for an address that had none. */
  const send = async (address: string, discover = sso) => {
    setBusy(true);
    setError(null);
    try {
      if (discover) {
        try {
          const { loginUrl } = await discoverSso(address);
          window.location.assign(providerLoginUrl(loginUrl, returnTo));
          return;
        } catch (caught) {
          // No company login for the address: the link it is, where there are links.
          if (!links || !(caught instanceof ApiError && caught.status === 404)) throw caught;
        }
      }
      await startEmailLogin({ email: address, returnTo });
      setSent(address);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
    }
    setBusy(false);
  };

  const signInByCode = async (event: FormEvent) => {
    event.preventDefault();
    setChecking(true);
    setCodeError(null);
    try {
      const result = await confirmEmailCode(code);
      // On „Weiteres Konto hinzufügen“ the page was another account's until now.
      signedInAnew();
      if (result.newAccount) setWelcome(result.redirectTo);
      else loadPage(result.redirectTo);
    } catch (caught) {
      setCodeError(caught instanceof Error ? caught.message : 'Das hat nicht geklappt.');
      setChecking(false);
    }
  };

  // A new account: its name and a passkey, as after the link – over the login page.
  if (welcome) {
    return createPortal(
      <div className="fixed inset-0 z-50 overflow-auto">
        <EmailWelcome redirectTo={welcome} />
      </div>,
      document.body,
    );
  }

  if (sent) {
    return (
      <div className="flex w-full animate-pop-in flex-col gap-3">
        <Alert variant="success">
          <Icon name="checkCircle" />
          <AlertTitle>Schau in dein Postfach</AlertTitle>
          <AlertDescription>
            Wir haben eine Mail an <strong className="text-fg">{sent}</strong> geschickt. Klick auf
            den Link darin oder gib hier den Code aus der Mail ein. Beides gilt 15 Minuten.
          </AlertDescription>
        </Alert>
        <form onSubmit={signInByCode} className="flex items-start gap-2 text-left">
          <TextField
            aria-label="Code aus der Mail"
            value={code}
            onChange={setCode}
            isDisabled={checking}
            isInvalid={!!codeError}
            className="flex-1"
          >
            <Input
              placeholder="Code aus der Mail"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              className="h-9"
            />
            <FieldError>{codeError}</FieldError>
          </TextField>
          <Button
            type="submit"
            size="lg"
            isPending={checking}
            isDisabled={code.replace(/\s/g, '').length !== 6}
          >
            {checking && <Spinner data-icon="inline-start" />}
            Anmelden
          </Button>
        </form>
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" isPending={busy} onPress={() => void send(sent, false)}>
            {busy && <Spinner data-icon="inline-start" />}
            Nicht angekommen? Erneut senden
          </Button>
          <Button variant="ghost" onPress={() => setSent(null)}>
            Andere Adresse
          </Button>
        </div>
        {error && <FieldError className="text-xs">{error}</FieldError>}
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="ghost" onPress={() => setOpen(true)} className="mx-auto">
        <Icon name="key" size={16} />
        Mit Firmen-Login anmelden
      </Button>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(email.trim());
  };

  const field = (
    <TextField
      value={email}
      onChange={setEmail}
      isDisabled={busy}
      isInvalid={error ? true : undefined}
    >
      <Label>{links ? 'E-Mail-Adresse' : 'Deine Firmen-Adresse'}</Label>
      <Input type="email" placeholder="name@firma.de" autoComplete="email" autoFocus={!links} />
      <FieldError>{error}</FieldError>
    </TextField>
  );

  if (links) {
    return (
      <form onSubmit={submit} className="flex flex-col gap-3 text-left">
        {field}
        <Button
          type="submit"
          size="lg"
          variant="outline"
          isPending={busy}
          isDisabled={!email.includes('@')}
          className="w-full"
        >
          {busy && <Spinner data-icon="inline-start" />}
          Mit E-Mail fortfahren
        </Button>
      </form>
    );
  }
  return (
    <form
      onSubmit={submit}
      className="flex animate-pop-in flex-col gap-3 rounded-panel p-3 text-left glass-control"
    >
      {field}
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          isPending={busy}
          isDisabled={!email.includes('@')}
          size="lg"
          className="flex-1"
        >
          {busy && <Spinner data-icon="inline-start" />}
          Weiter
        </Button>
        <Button
          variant="ghost"
          onPress={() => {
            setOpen(false);
            setError(null);
          }}
          size="lg"
        >
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
