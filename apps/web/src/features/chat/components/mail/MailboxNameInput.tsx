import { useState } from 'react';
import { MAX_MAILBOX_LABEL, mailboxDefaultLabel, type MailAccount } from '@slider/shared';
import { useChangeMailAccount } from '@/lib/api';
import { useRenameField } from '@/hooks/use-rename-field';
import { useChat } from '../../hooks/useChat';
import { TitleInput } from '@/components/ui/title-input';
import { t } from '@/lib/i18n';

/**
 * „Umbenennen“ a mailbox in place, as a folder's name in Cloud: the name itself – the title of
 * the mail page, its row under „Postfächer“ – turns into a field. Enter or leaving it saves,
 * Escape cancels; emptied it is called by its default again (the provider or the domain), shown
 * as the hint. Every list shows the new name at once; a refusal toasts and the old one is back.
 */
export function MailboxNameInput({
  account,
  shown,
  onDone,
  className,
}: {
  account: MailAccount;
  /** The name it shows now (its own, or its default – maybe its address beside a namesake). */
  shown: string;
  onDone: () => void;
  className?: string;
}) {
  const ui = useChat();
  const rename = useChangeMailAccount(ui.workspace.id);
  const [name, setName] = useState(account.label ?? shown);
  const field = useRenameField(() => {
    const trimmed = name.trim();
    if (trimmed === (account.label ?? '') || (!account.label && trimmed === shown)) return;
    rename.mutate(
      { id: account.id, label: trimmed },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  }, onDone);

  return (
    <TitleInput
      {...field}
      value={name}
      onChange={(event) => setName(event.target.value)}
      maxLength={MAX_MAILBOX_LABEL}
      placeholder={mailboxDefaultLabel(account)}
      aria-label={t('Name des Postfachs')}
      className={className}
    />
  );
}
