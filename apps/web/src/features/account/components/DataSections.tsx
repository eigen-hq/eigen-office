import { useState, type FormEvent } from 'react';
import { ACCOUNT_EXPORT_URL, useDeleteAccount, useDeletionChoices } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ApiError } from '@/lib/api-client';
import { DELETION_RULES } from '../deletion-rules';
import { successorsComplete } from '../successors';
import { SuccessorPicker } from './SuccessorPicker';
import { PRODUCT_NAME } from '@slider/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/confirm-dialog';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent,
} from '@/components/ui/card';

/**
 * Data rights (BER-145, DSGVO Art. 15/17/20): a copy of everything stored about you, and deleting
 * your account – both by the person themselves, nothing for an admin to do by hand.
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

export function DeleteAccountSection({ email }: { email: string }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Card role="region" aria-label="Konto löschen" className="scroll-mt-4 ring-destructive/30">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="text-destructive">
          Konto löschen
        </CardTitle>
        <CardDescription>{`Löscht dein Konto endgültig. ${DELETION_RULES}`}</CardDescription>
        <CardAction>
          <Button variant="destructive" onPress={() => setConfirming(true)}>
            Konto löschen
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {confirming && (
          <DeleteOwnAccountDialog email={email} onClose={() => setConfirming(false)} />
        )}
      </CardContent>
    </Card>
  );
}

function DeleteOwnAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [successors, setSuccessors] = useState<Record<string, string>>({});
  const choices = useDeletionChoices();
  const remove = useDeleteAccount();
  // The session is older than a fresh sign-in: sign out and back in, then delete.
  const reauth = remove.error instanceof ApiError && remove.error.code === 'reauth_required';
  const matches = typed.trim().toLowerCase() === email.toLowerCase();
  const ready = matches && choices.isSuccess && successorsComplete(choices.data, successors);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready || remove.isPending) return;
    remove.mutate(
      { confirmEmail: typed, successors },
      {
        // Another admin left meanwhile: the workspace now needs one chosen too – ask again.
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'bad_request') void choices.refetch();
        },
      },
    );
  };
  return (
    <ConfirmDialog
      onClose={onClose}
      title="Konto endgültig löschen?"
      description={`Das lässt sich nicht rückgängig machen. Lade vorher deine Daten herunter, wenn du sie behalten willst. Zur Bestätigung gib deine E-Mail-Adresse ein: ${email}`}
      confirmLabel="Konto löschen"
      confirmIcon="delete"
      confirmDisabled={!ready}
      pending={remove.isPending}
      error={remove.error?.message ?? choices.error?.message}
      onConfirm={() => submit()}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {choices.data && (
          <SuccessorPicker choices={choices.data} value={successors} onChange={setSuccessors} />
        )}
        <TextField value={typed} onChange={setTyped}>
          <Label>E-Mail-Adresse</Label>
          <Input type="email" autoComplete="off" autoFocus />
          <FieldError />
        </TextField>
        {reauth && (
          <Button
            type="button"
            variant="outline"
            // Signing in again gives a fresh session; the other accounts here stay.
            onPress={() => window.location.assign(routes.addAccount(routes.account()))}
            className="self-start"
          >
            Neu anmelden
          </Button>
        )}
      </form>
    </ConfirmDialog>
  );
}
