import { MAX_MAILBOX_LABEL, type Calendar, type MailAccount } from '@slider/shared';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  useAddAccountCalendars,
  useAddMailboxToCalendars,
  useCalendarConnections,
  useCalendars,
  useMailAccounts,
  useMailCalendarRefusals,
  useRemoveAccountCalendars,
  useRenameCalendarConnection,
  useRenameMailAccount,
} from '@/lib/api';
import { desktopBridge } from '@/lib/desktop-bridge';
import { routes } from '@/lib/routes';
import { Icon } from '@/components/icon';
import { useCloud } from '../../hooks/useCloud';
import { CalendarFeed } from './CalendarFeed';
import { Button, LinkButton } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';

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
  /** The provider ended its sign-in or never let the calendars be read: „Neu anmelden“. */
  signedOut: boolean;
  /** Signed in before calendars could be read at all (no calendars until signed in anew). */
  refused: boolean;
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
  const refusals = useMailCalendarRefusals(workspaceId).data ?? [];
  if (!mailboxes || !connections || !calendars) return null;
  const of = (id: string) => calendars.filter((each) => each.mailAccountId === id);
  const refused = (id: string) => refusals.some((each) => each.accountId === id);
  const readOnly = (list: Calendar[]) => list.some((each) => each.signInToChange);
  return [
    ...mailboxes
      .filter((mailbox) => of(mailbox.id).length > 0 || refused(mailbox.id))
      .map((mailbox) => ({
        id: mailbox.id,
        name: mailbox.label || mailbox.address,
        address: mailbox.address,
        label: mailbox.label,
        connection: false,
        signIn: mailbox.signIn,
        calendars: of(mailbox.id),
        signedOut: mailbox.state === 'signin' || refused(mailbox.id),
        refused: refused(mailbox.id),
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
      signedOut: connection.signedOut || refused(connection.accountId),
      refused: refused(connection.accountId),
      readOnly: readOnly(of(connection.accountId)),
    })),
  ];
}

/**
 * „Umbenennen“ in place, as a mailbox under „Postfächer“: Enter or leaving saves, Escape cancels;
 * emptied it is called by its address again. A mailbox's name is the one Post shows too.
 */
function AccountNameInput({ account, onDone }: { account: CalendarAccount; onDone: () => void }) {
  const ui = useCloud();
  const renameMailbox = useRenameMailAccount(ui.workspace.id);
  const renameConnection = useRenameCalendarConnection(ui.workspace.id);
  const [name, setName] = useState(account.name);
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
    if (trimmed === account.name || (!account.label && !trimmed)) return finish();
    const rename = account.connection ? renameConnection : renameMailbox;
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

function AccountMark() {
  return (
    <span className="flex size-8 items-center justify-center rounded-chip bg-surface-2 text-fg-muted">
      <Icon name="mail" size={18} />
    </span>
  );
}

/** How an account is doing, in a line: why to sign in anew, else what it brings. */
function stateLine(account: CalendarAccount) {
  if (account.refused)
    return 'Die Kalender dürfen noch nicht gelesen werden – nach dem neuen Anmelden stehen sie im Kalender.';
  if (account.signedOut)
    return 'Die Anmeldung ist abgelaufen – nach dem neuen Anmelden stehen die Kalender wieder im Kalender.';
  const count = account.calendars.length;
  return [
    account.label ? account.address : null,
    count === 1 ? '1 Kalender' : `${count} Kalender`,
    account.readOnly ? 'Nur zum Ansehen – zum Ändern neu anmelden' : null,
    account.connection ? null : 'Auch Postfach',
  ]
    .filter(Boolean)
    .join(' | ');
}

/** Where the server keeps it all: said when its calendars are removed here. */
const KEPT_AT = 'Auf dem Server bleibt alles.';

/**
 * „Konten“ of the calendar: the accounts whose calendars stand in it – how each is doing, renamed, their calendars removed („Entfernen“: a mailbox stays in Post, calendars alone go);
 * below, dimmed, the mailboxes whose calendars were removed – „Verbinden“ brings them back.
 */
export function CalendarAccounts() {
  const ui = useCloud();
  const navigate = useNavigate();
  const calendars = useCalendars(ui.workspace.id).data;
  const accounts = useCalendarAccounts(ui.workspace.id, calendars);
  const mailboxes = useMailAccounts(ui.workspace.id).data;
  const remove = useRemoveAccountCalendars(ui.workspace.id);
  const addCalendars = useAddAccountCalendars(ui.workspace.id);
  const addMailbox = useAddMailboxToCalendars(ui.workspace.id);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CalendarAccount | null>(null);
  // An account's menu at the pointer (right click on its row) – the same as its „…“ one.
  const [menu, setMenu] = useState<{
    account: CalendarAccount;
    at: { x: number; y: number };
  } | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // Calendars alone become a mailbox, with the password kept for its calendars.
  const canAddMailbox = (account: CalendarAccount) =>
    account.connection && account.signIn === 'password';
  const actionsFor = (account: CalendarAccount): MenuAction[] => {
    const all: (MenuAction | null)[] = [
      { label: 'Umbenennen', icon: 'edit', onSelect: () => setRenaming(account.id) },
      account.connection
        ? canAddMailbox(account)
          ? {
              label: 'Postfach hinzufügen',
              icon: 'mail',
              onSelect: () =>
                addMailbox.mutate(account.id, {
                  onSuccess: () => ui.notify(`${account.address} in Post hinzugefügt`),
                  onError: fail,
                }),
            }
          : null
        : {
            label: 'In Post verwalten',
            icon: 'mail',
            onSelect: () => void navigate(routes.cloudMailAccounts(ui.workspace.id)),
          },
      {
        label: 'Entfernen',
        icon: 'delete',
        tone: 'danger',
        onSelect: () => setRemoving(account),
      },
    ];
    return all.filter((one): one is MenuAction => one !== null);
  };
  if (!accounts || !mailboxes) return null;
  // Mailboxes whose calendars were removed here: to bring back.
  // The cell's mailbox brings no calendars here: nothing to bring back.
  const off = mailboxes.filter((mailbox) => !mailbox.calendars && mailbox.signIn !== 'cell');
  const turnOn = (mailbox: MailAccount) =>
    addCalendars.mutate(mailbox.id, {
      onSuccess: () => ui.notify(`Kalender von ${mailbox.address} verbunden`),
      onError: fail,
    });
  const addMailboxNote = (
    <>
      Kalender von iCloud und anderen kommen mit ihrem Postfach –{' '}
      <Link href={routes.cloudNewMailbox(ui.workspace.id)}>Postfach hinzufügen</Link>
    </>
  );
  return (
    <div className="flex flex-col gap-6">
      {accounts.length === 0 && off.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle role="heading" aria-level={2}>
              Noch kein Konto
            </EmptyTitle>
            <EmptyDescription>
              Füge in Post ein Postfach hinzu – seine Kalender kommen mit.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <LinkButton href={routes.cloudNewMailbox(ui.workspace.id)} size="lg">
              <Icon name="add" data-icon="inline-start" />
              Postfach hinzufügen
            </LinkButton>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <ItemGroup aria-label="Konten">
            {accounts.map((account) => (
              <Item
                key={account.id}
                role="listitem"
                size="sm"
                onContextMenu={(event) => {
                  if (event.shiftKey || renaming === account.id) return;
                  event.preventDefault();
                  setMenu({ account, at: { x: event.clientX, y: event.clientY } });
                }}
                className="flex-nowrap"
              >
                <ItemMedia>
                  <AccountMark />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full min-w-0">
                    <span className="truncate">
                      {renaming === account.id ? (
                        <AccountNameInput account={account} onDone={() => setRenaming(null)} />
                      ) : (
                        account.name
                      )}
                    </span>
                    {account.signedOut ? (
                      <Badge variant="warning">Neu anmelden</Badge>
                    ) : account.readOnly ? (
                      <Badge variant="secondary">Nur ansehen</Badge>
                    ) : null}
                  </ItemTitle>
                  <ItemDescription
                    className="line-clamp-none truncate"
                    title={stateLine(account)}
                  >
                    {stateLine(account)}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ActionMenu
                    label={`Aktionen für ${account.name}`}
                    actions={actionsFor(account)}
                  />
                </ItemActions>
              </Item>
            ))}
            {off.map((mailbox) => (
              <Item key={mailbox.id} role="listitem" size="sm" className="flex-nowrap">
                <ItemMedia>
                  <AccountMark />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full min-w-0">
                    <span className="truncate">{mailbox.label || mailbox.address}</span>
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none truncate">
                    {[
                      mailbox.label ? mailbox.address : null,
                      'Kalender nicht verbunden',
                      'Auch Postfach',
                    ]
                      .filter(Boolean)
                      .join(' | ')}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant="outline"
                    isPending={addCalendars.isPending && addCalendars.variables === mailbox.id}
                    onPress={() => turnOn(mailbox)}
                  >
                    {addCalendars.isPending && addCalendars.variables === mailbox.id && (
                      <Spinner data-icon="inline-start" />
                    )}
                    Verbinden
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
          <p className="flex items-start gap-2 px-2.5 text-body text-fg-muted">
            <Icon name="info" size={16} className="mt-0.5 shrink-0" />
            <span>{addMailboxNote}</span>
          </p>
        </>
      )}
      {/* The desktop app's server is this computer's: no calendar app elsewhere reaches it. */}
      {!desktopBridge() && <CalendarFeed />}
      {menu && (
        <ActionContextMenu
          label={`Aktionen für ${menu.account.name}`}
          at={menu.at}
          onClose={() => setMenu(null)}
          actions={actionsFor(menu.account)}
        />
      )}
      {removing && (
        <ConfirmDialog
          onClose={() => setRemoving(null)}
          title={`Kalender von ${removing.address} entfernen?`}
          description={
            removing.connection
              ? `Seine Kalender verschwinden hier. ${KEPT_AT}`
              : `Seine Kalender verschwinden hier, das Postfach bleibt in Post. ${KEPT_AT}`
          }
          confirmLabel="Entfernen"
          confirmIcon="delete"
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(removing.id, {
              onSuccess: () => {
                ui.notify(`Kalender von ${removing.address} entfernt`);
                setRemoving(null);
              },
              onError: fail,
            })
          }
        />
      )}
    </div>
  );
}
