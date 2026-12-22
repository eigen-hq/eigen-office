import { useNavigate } from 'react-router';
import { useMailAccounts } from '@/lib/api';
import { draftFor, draftKeys, setDraft } from '@/lib/drafts';
import { NEW_MAIL } from '../lib/mail';
import { useSender } from './useSender';

/**
 * Writing to an address: „Neue Mail“ with it in „An“ (beside whom it already has), where the
 * workspace has a mailbox – `false` without one (the caller leaves it to `mailto:`). One way for
 * an address in a text (`LinkedText`) and a person on a mail (`MailPersonChip`).
 */
export function useWriteMailTo() {
  const ui = useSender();
  const navigate = useNavigate();
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  return (address: string): boolean => {
    if (mailboxes.length === 0) return false;
    const key = draftKeys.newMail(ui.workspace.id);
    const kept = draftFor(key);
    const target = kept?.target?.kind === 'mail-new' ? kept.target : null;
    const others = (target?.to ?? '').split(/[\s,;]+/).filter(Boolean);
    const to = others.includes(address) ? others : [...others, address];
    setDraft(
      key,
      kept?.text ?? '',
      {
        accountId: '',
        subject: '',
        // One begun: its copies, files, signature and words as they are.
        ...target,
        kind: 'mail-new',
        workspaceId: ui.workspace.id,
        to: to.join(', '),
      },
      kept?.html,
    );
    void navigate(ui.mailThreadPath(NEW_MAIL));
    return true;
  };
}
