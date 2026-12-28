import { useNavigate } from 'react-router';
import type { LinkedMailAccount, MailSignIn } from '@slider/shared';
import { useLinkedMailAccounts } from '@/lib/api';
import { routes } from '@/lib/routes';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Badge } from '@/components/ui/badge';
import { SettingAction, SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { CaretRightIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * „Verknüpfte Konten“ in „Einstellungen“ › „Profil“: each address at a mail server once, with
 * what it is linked for here – „Post“, „Kalender“ (in which workspace, where there are several).
 * Both are kept at the mailbox, in Post › Postfächer – the row leads there, a menu where it is
 * linked in several workspaces.
 */

interface Linked {
  key: string;
  address: string;
  signIn: MailSignIn;
  mailboxes: LinkedMailAccount[];
}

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
    ...row.mailboxes
      .filter((one) => one.mail)
      .map((one) => t('Post{{where}}', { where: where(one) })),
    ...row.mailboxes
      .filter((one) => one.calendars)
      .map((one) => t('Kalender{{where}}', { where: where(one) })),
  ].join(' | ');
}

export function LinkedAccountsSection() {
  const navigate = useNavigate();
  const linked = useLinked();
  if (!linked || linked.length === 0) return null;
  const severalWorkspaces =
    new Set(linked.flatMap((row) => row.mailboxes.map((one) => one.workspaceId))).size > 1;
  const manage = (mailbox: LinkedMailAccount) =>
    void navigate(routes.cloudMailAccounts(mailbox.workspaceId, mailbox.accountId));
  const actionsFor = (row: Linked): MenuAction[] => {
    const where = (mailbox: LinkedMailAccount) =>
      severalWorkspaces ? ` (${mailbox.workspaceName})` : '';
    return row.mailboxes.map((mailbox) => ({
      key: mailbox.accountId,
      label: t('In Post verwalten{{where}}', { where: where(mailbox) }),
      icon: <EnvelopeSimpleIcon />,
      onSelect: () => manage(mailbox),
    }));
  };
  return (
    <SettingGroup id="konten" title={t('Verknüpfte Konten')}>
      {linked.map((row) => {
        const name = (
          <>
            <span className="truncate">{row.address}</span>
            {row.mailboxes.some((one) => one.signedOut) && (
              <Badge variant="outline">{t('Nicht verbunden')}</Badge>
            )}
          </>
        );
        const uses = usesLine(row, severalWorkspaces);
        const only = row.mailboxes.length === 1 ? row.mailboxes[0] : undefined;
        return only ? (
          <SettingAction
            key={row.key}
            words={row.address}
            aria-label={t('{{address}} in Post verwalten', { address: row.address })}
            onPress={() => manage(only)}
            end={
              <>
                {uses}
                <CaretRightIcon />
              </>
            }
          >
            {name}
          </SettingAction>
        ) : (
          <SettingRow key={row.key} words={row.address} label={name}>
            <SettingValue>{uses}</SettingValue>
            <ActionMenu
              label={t('Aktionen für {{address}}', { address: row.address })}
              actions={actionsFor(row)}
            />
          </SettingRow>
        );
      })}
    </SettingGroup>
  );
}
