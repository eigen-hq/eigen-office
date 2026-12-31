import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUUpRightIcon, ChatCircleIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react';
import { forwardSubject, mailPersonLine, type MailMessage, type MailThread } from '@slider/shared';
import { fetchMailThread, isPendingMail } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { draftFor, draftKeys, hasWords, setDraft } from '@/lib/drafts';
import { t } from '@/lib/i18n';
import { ForwardDialog } from '../components/ForwardDialog';
import { NEW_MAIL } from '../lib/mail';
import { forwardedChatText, forwardedText } from '../lib/mail-forward';
import { useChat } from './useChat';

/** A mail and the conversation it is of. */
interface Passed {
  thread: MailThread;
  message: MailMessage;
}

/**
 * „Weiterleiten“, as a mail or into a chat (the user, 2026-12-31) – one way for an open mail and a
 * row of the list. `dialogs` stands in the page of whoever uses it.
 */
export function useMailForward() {
  const ui = useChat();
  const navigate = useNavigate();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  const workspaceId = ui.workspace.id;
  // Over a new mail already begun: asked first, this goes on once yes.
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  // „Per Chat …“: the mail, while one picks where it goes.
  const [toChat, setToChat] = useState<Passed | null>(null);

  /** Who a mail passed on says it is from. */
  const fromOf = (message: MailMessage) =>
    message.outgoing ? ui.me.name : mailPersonLine(message.from);
  /** Takes the place of the new mail begun, if any – once one says so. */
  const askToReplace = (go: () => void) => setReplacing(() => go);
  // A new mail from this mailbox with its words (and its attachments along).
  const byMail = ({ thread, message }: Passed) => {
    const key = draftKeys.newMail(workspaceId);
    const go = () => {
      setDraft(key, forwardedText(message, fromOf(message)), {
        kind: 'mail-new',
        workspaceId,
        accountId: thread.account.id,
        to: '',
        cc: '',
        bcc: '',
        subject: forwardSubject(message.subject || thread.subject),
        forward:
          message.attachments.length > 0 ? { threadId: thread.id, messageId: message.id } : null,
      });
      void navigate(`${ui.mailThreadPath(NEW_MAIL)}${search}`);
    };
    if (hasWords(draftFor(key))) askToReplace(go);
    else go();
  };
  const action = (pass: (go: (passed: Passed) => void) => void): MenuAction => ({
    label: t('Weiterleiten'),
    icon: <ArrowUUpRightIcon />,
    onSelect: () => pass(byMail),
    // F stays the mail.
    submenu: [
      { label: t('Per Mail'), icon: <EnvelopeSimpleIcon />, onSelect: () => pass(byMail) },
      { label: t('Per Chat …'), icon: <ChatCircleIcon />, onSelect: () => pass(setToChat) },
    ],
  });

  return {
    byMail,
    askToReplace,
    /** The menu's entry for a mail there is. */
    actionFor: (passed: Passed) => action((go) => go(passed)),
    /**
     * The menu's entry for a row of the list, which knows its mail only by its id – read once it is
     * picked. A whole conversation's: the latest that came in, else the latest (as its open head).
     */
    actionForRow: (row: { id: string; messageId?: string | undefined }) =>
      action((go) => {
        fetchMailThread(queryClient, workspaceId, row.id).then(
          (thread) => {
            const there = thread.messages.filter((each) => !isPendingMail(each));
            const message = row.messageId
              ? there.find((each) => each.id === row.messageId)
              : (there.findLast((each) => !each.outgoing) ?? there.at(-1));
            if (message) go({ thread, message });
            else ui.notify(t('Diese Mail gibt es nicht.'), 'danger');
          },
          (error: Error) => ui.notify(error.message, 'danger'),
        );
      }),
    dialogs: (
      <>
        {replacing && (
          <ConfirmDialog
            title={t('Neue Mail ersetzen?')}
            description={t(
              'Du hast schon eine neue Mail angefangen. Diese hier tritt an ihre Stelle.',
            )}
            confirmLabel={t('Ersetzen')}
            onClose={() => setReplacing(null)}
            onConfirm={() => {
              setReplacing(null);
              replacing();
            }}
          />
        )}
        {toChat && (
          <ForwardDialog
            mail={{ threadId: toChat.thread.id, messageId: toChat.message.id }}
            text={forwardedChatText(toChat.message, fromOf(toChat.message))}
            onClose={() => setToChat(null)}
          />
        )}
      </>
    ),
  };
}
