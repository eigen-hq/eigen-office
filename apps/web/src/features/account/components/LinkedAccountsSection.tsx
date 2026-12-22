import { useNavigate } from 'react-router';
import type { LinkedMailAccount, MailSignIn } from '@slider/shared';
import { useLinkedMailAccounts } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Badge } from '@/components/ui/badge';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { EnvelopeSimpleIcon } from '@phosphor-icons/react';

/**
 * „Verknüpfte Konten“ in „Konto & Anmeldung“: each address at a mail server once, with
 * what it is linked for here – „Post“, „Kalender“ (in which workspace, where there are several).
 * Both are kept at the mailbox, in Post › Postfächer – the menu leads there.
 */

interface Linked {
  key: string;
  address: string;
  signIn: MailSignIn;
  mailboxes: LinkedMailAccount[];
}

/** Where it signs in: the firm's own mailbox, else its mail server. */
const signInLabel = (signIn: MailSignIn) => (signIn === 'cell' ? 'Firma' : 'Mail-Server');

/** Mail accounts of one address at one provider, together. */
function useLinked(): Linked[] | null {
  const mailboxes = useLinkedMailAccounts().data;
  if (!mailboxes) return null;
  const rows = new Map<string, Linked>();
  const rowOf = (signIn: MailSignIn, address: string) => {
    const key = `${signIn}:${address.toLowerCase()}`;
    const row = rows.get(key) ?? { key, address, signIn, mailboxes: [] };
    rows.set(key, row);
    return row;
  };
  for (const mailbox of mailboxes) rowOf(mailbox.signIn, mailbox.address).mailboxes.push(mailbox);
  return [...rows.values()];
}

/** „Post | Kalender“ – each in its workspace where one has several. */
function usesLine(row: Linked, severalWorkspaces: boolean) {
  const where = (mailbox: LinkedMailAccount) =>
    severalWorkspaces ? ` (${mailbox.workspaceName})` : '';
  return [
    ...row.mailboxes.filter((one) => one.mail).map((one) => `Post${where(one)}`),
    ...row.mailboxes.filter((one) => one.calendars).map((one) => `Kalender${where(one)}`),
  ]
    .filter(Boolean)
    .join(' | ');
}

export function LinkedAccountsSection() {
  const navigate = useNavigate();
  const linked = useLinked();
  if (!linked || linked.length === 0) return null;
  const severalWorkspaces =
    new Set(linked.flatMap((row) => row.mailboxes.map((one) => one.workspaceId))).size > 1;
  const actionsFor = (row: Linked): MenuAction[] => {
    const where = (mailbox: LinkedMailAccount) =>
      severalWorkspaces ? ` (${mailbox.workspaceName})` : '';
    return row.mailboxes.map((mailbox) => ({
      key: mailbox.accountId,
      label: `In Post verwalten${where(mailbox)}`,
      icon: <EnvelopeSimpleIcon />,
      onSelect: () =>
        void navigate(routes.cloudMailAccounts(mailbox.workspaceId, mailbox.accountId)),
    }));
  };
  return (
    <SettingGroup id="konten" title="Verknüpfte Konten">
      {linked.map((row) => (
        <SettingRow
          key={row.key}
          words={row.address}
          label={
            <>
              <span className="truncate">{row.address}</span>
              {row.mailboxes.some((one) => one.signedOut) && (
                <Badge variant="outline">Nicht verbunden</Badge>
              )}
            </>
          }
        >
          <SettingValue>{`${signInLabel(row.signIn)} | ${usesLine(row, severalWorkspaces)}`}</SettingValue>
          <ActionMenu label={`Aktionen für ${row.address}`} actions={actionsFor(row)} />
        </SettingRow>
      ))}
    </SettingGroup>
  );
}
