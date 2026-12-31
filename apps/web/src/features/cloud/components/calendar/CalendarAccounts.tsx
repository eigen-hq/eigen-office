import { MAX_MAILBOX_LABEL, type Calendar, type MailAccount } from '@slider/shared';
import { useState } from 'react';
import {
  useCalendarConnections,
  useMailAccounts,
  useRemoveAccountCalendars,
  useRenameCalendarConnection,
} from '@/lib/api';
import { useRenameField } from '@/hooks/use-rename-field';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { TitleInput } from '@/components/ui/title-input';
import { TrashIcon } from '@phosphor-icons/react';
import { useCloud } from '../../hooks/useCloud';
import { t } from '@/lib/i18n';

/**
 * An account whose calendars stand in the calendar: a mailbox of Post, or calendars connected
 * alone (a mailbox removed while its calendars stayed).
 */
interface CalendarAccount {
  id: string;
  /** Its own name, else its address – never a generic one. */
  name: string;
  address: string;
  label: string | null;
  signIn: MailAccount['signIn'];
  calendars: Calendar[];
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
  return [
    ...mailboxes.map((mailbox) => ({
      id: mailbox.id,
      name: mailbox.label || mailbox.address,
      address: mailbox.address,
      label: mailbox.label,
      signIn: mailbox.signIn,
      calendars: of(mailbox.id),
    })),
    ...connections.map((connection) => ({
      id: connection.accountId,
      name: connection.label || connection.address,
      address: connection.address,
      label: connection.label,
      signIn: connection.signIn,
      calendars: of(connection.accountId),
    })),
  ].filter((account) => account.calendars.length > 0);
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
  const ui = useCloud();
  const rename = useRenameCalendarConnection(ui.workspace.id);
  const [name, setName] = useState(account.label || account.address);
  const field = useRenameField(() => {
    const trimmed = name.trim();
    if (trimmed === account.label || (!account.label && (!trimmed || trimmed === account.address)))
      return;
    rename.mutate(
      { id: account.id, label: trimmed === account.address ? '' : trimmed },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  }, onDone);
  return (
    <TitleInput
      {...field}
      value={name}
      onChange={(event) => setName(event.target.value)}
      maxLength={MAX_MAILBOX_LABEL}
      placeholder={account.address}
      aria-label={t('Name des Kontos')}
      className="w-full font-semibold"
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
  const ui = useCloud();
  const remove = useRemoveAccountCalendars(ui.workspace.id);
  return (
    <ConfirmDialog
      onClose={onClose}
      title={t('Kalender von {{address}} entfernen?', { address: account.address })}
      description={
        account.connection
          ? t('Seine Kalender verschwinden hier. Auf dem Server bleibt alles.')
          : t(
              'Seine Kalender verschwinden hier, das Postfach bleibt in Post. Auf dem Server bleibt alles.',
            )
      }
      confirmLabel={t('Entfernen')}
      confirmIcon={TrashIcon}
      pending={remove.isPending}
      onConfirm={() =>
        remove.mutate(account.id, {
          onSuccess: onClose,
          onError: (error) => ui.notify(error.message, 'danger'),
        })
      }
    />
  );
}
