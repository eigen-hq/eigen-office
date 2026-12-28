import type { MailMessage, MailThreadSummary } from '@slider/shared';
import { CheckIcon, TagIcon } from '@phosphor-icons/react';
import { useSetSenderLabel } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { MAIL_LABELS } from '../lib/mail-labels';
import { t } from '@/lib/i18n';

/** Whose label a menu sets: a mail's sender (`messageId`), else the conversation's latest. */
interface LabelTarget {
  threadId: string;
  messageId?: string | undefined;
  address: string;
  label: string | null;
  labelSet: boolean;
}

/** A row of the list: none for one's own mail, or where nobody wrote in. */
export const rowLabelTarget = (thread: MailThreadSummary): LabelTarget | null =>
  thread.outgoing || !thread.ruleSender
    ? null
    : {
        threadId: thread.id,
        messageId: thread.messageId,
        address: thread.messageId ? thread.person.address : thread.ruleSender.address,
        label: thread.label ?? null,
        labelSet: !!thread.labelSet,
      };

/** An open mail: none for one's own. */
export const mailLabelTarget = (
  threadId: string,
  mail: MailMessage | undefined,
): LabelTarget | null =>
  !mail || mail.outgoing
    ? null
    : {
        threadId,
        messageId: mail.id,
        address: mail.from.address,
        label: mail.label ?? null,
        labelSet: !!mail.labelSet,
      };

/**
 * „Label“ in a row's menu and the open mail's (the user, 2026-12-20): its sender gets that label,
 * for all its mails – those there are and those to come; „Automatisch“ hands it back to the rules.
 * The one it has carries the check. A refusal toasts.
 */
export function useMailLabelAction(workspaceId: string, notify: ShowToast) {
  const set = useSetSenderLabel(workspaceId);
  const pick = (target: LabelTarget, label: string | null) =>
    set.mutate(
      { threadId: target.threadId, messageId: target.messageId, address: target.address, label },
      { onError: (error) => notify(error.message, 'danger') },
    );
  return (target: LabelTarget | null): MenuAction[] =>
    target
      ? [
          {
            label: t('Label'),
            icon: <TagIcon />,
            onSelect: () => undefined,
            submenu: [
              ...Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, ink, about }]) => ({
                label: name,
                key,
                icon: target.label === key ? <CheckIcon /> : <Icon className={ink} />,
                title: about,
                onSelect: () => pick(target, key),
              })),
              ...(target.labelSet
                ? [
                    {
                      label: t('Automatisch'),
                      icon: <TagIcon />,
                      divider: true,
                      title: t('Das Label wieder aus den Regeln nehmen'),
                      onSelect: () => pick(target, null),
                    },
                  ]
                : []),
            ],
          },
        ]
      : [];
}
