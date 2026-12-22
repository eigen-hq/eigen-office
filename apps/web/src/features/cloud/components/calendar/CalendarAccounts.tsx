import { MAX_MAILBOX_LABEL, type Calendar, type MailAccount } from '@slider/shared';
import { useEffect, useRef, useState } from 'react';
import {
  useCalendarConnections,
  useMailAccounts,
  useRemoveAccountCalendars,
  useRenameCalendarConnection,
} from '@/lib/api';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Input } from '@/components/ui/input';
import { TrashIcon } from '@phosphor-icons/react';
import { useCalendarPlace } from './useCalendarPlace';

/**
 * An account whose calendars stand in the calendar: a mailbox of Post, or calendars connected
 * alone (a mailbox removed while its calendars stayed).
 */
export interface CalendarAccount {
  id: string;
  /** Its own name, else its address – never a generic one. */
  name: string;
  address: string;
  label: string | null;
  /** Its calendars alone, no mailbox; else a mailbox too (changed and removed in Post). */
  connection: boolean;
  signIn: MailAccount['signIn'];
  calendars: Calendar[];
  /** Its sign-in ended (an old Microsoft/Google one): „Nicht verbunden“. */
  signedOut: boolean;
  /** Its calendars only to look at until signed in anew. */
  readOnly: boolean;
}

/**
 * One's accounts with calendars in this workspace – mailboxes first (as Post lists them), then the
 * calendars connected alone. `null` until both lists are there (no name is guessed meanwhile).
 */
export function useCalendarAccounts(
  workspaceId: string,
  calendars: readonly Calendar[] | undefined,
): CalendarAccount[] | null {
  const mailboxes = useMailAccounts(workspaceId).data;
  const connections = useCalendarConnections(workspaceId).data;
  if (!mailboxes || !connections || !calendars) return null;
  const of = (id: string) => calendars.filter((each) => each.mailAccountId === id);
  const readOnly = (list: Calendar[]) => list.some((each) => each.signInToChange);
  return [
    ...mailboxes
      .filter((mailbox) => of(mailbox.id).length > 0)
      .map((mailbox) => ({
        id: mailbox.id,
        name: mailbox.label || mailbox.address,
        address: mailbox.address,
        label: mailbox.label,
        connection: false,
        signIn: mailbox.signIn,
        calendars: of(mailbox.id),
        signedOut: mailbox.state === 'signin',
        readOnly: readOnly(of(mailbox.id)),
      })),
    ...connections.map((connection) => ({
      id: connection.accountId,
      name: connection.label || connection.address,
      address: connection.address,
      label: connection.label,
      connection: true,
      signIn: connection.signIn,
      calendars: of(connection.accountId),
      signedOut: connection.signedOut,
      readOnly: readOnly(of(connection.accountId)),
    })),
  ];
}

/**
 * „Umbenennen“ in place for calendars connected alone, as a mailbox under „Postfächer“: Enter or
 * leaving saves, Escape cancels; emptied they are called by their address again.
 */
export function ConnectionNameInput({
  account,
  onDone,
}: {
  account: { id: string; address: string; label: string | null };
  onDone: () => void;
}) {
  const ui = useCalendarPlace();
  const rename = useRenameCalendarConnection(ui.workspace.id);
  const [name, setName] = useState(account.label || account.address);
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    settled.current = true;
    onDone();
  };
  const save = () => {
    if (settled.current) return;
    const trimmed = name.trim();
    if (trimmed === account.label || (!account.label && (!trimmed || trimmed === account.address)))
      return finish();
    rename.mutate(
      { id: account.id, label: trimmed === account.address ? '' : trimmed },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
    finish();
  };
  return (
    <Input
      ref={ref}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          save();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish();
        }
      }}
      onContextMenu={(event) => event.stopPropagation()}
      maxLength={MAX_MAILBOX_LABEL}
      placeholder={account.address}
      aria-label="Name des Kontos"
      className="w-full max-w-80 min-w-0"
    />
  );
}

/** „Kalender entfernen“: an account's calendars go from here; a mailbox stays in Post. */
export function RemoveCalendarsDialog({
  account,
  onClose,
}: {
  /** `connection`: its calendars alone, no mailbox – it goes with them. */
  account: { id: string; address: string; connection: boolean };
  onClose: () => void;
}) {
  const ui = useCalendarPlace();
  const remove = useRemoveAccountCalendars(ui.workspace.id);
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`Kalender von ${account.address} entfernen?`}
      description={
        account.connection
          ? 'Seine Kalender verschwinden hier. Auf dem Server bleibt alles.'
          : 'Seine Kalender verschwinden hier, das Postfach bleibt in Post. Auf dem Server bleibt alles.'
      }
      confirmLabel="Entfernen"
      confirmIcon={TrashIcon}
      pending={remove.isPending}
      onConfirm={() =>
        remove.mutate(account.id, {
          onSuccess: () => {
            ui.notify(`Kalender von ${account.address} entfernt`);
            onClose();
          },
          onError: (error) => ui.notify(error.message, 'danger'),
        })
      }
    />
  );
}
