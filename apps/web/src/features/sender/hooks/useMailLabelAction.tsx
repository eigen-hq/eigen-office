import type { MailThreadSummary } from '@slider/shared';
import { CheckIcon, TagIcon } from '@phosphor-icons/react';
import { useSetSenderLabel } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import { MAIL_LABELS } from '../lib/mail-labels';

/**
 * „Label“ in a row's menu (the user, 2026-12-20): its sender gets that label, for all its mails –
 * those there are and those to come; „Automatisch“ hands it back to the rules. The one it has
 * carries the check. None where nobody wrote in (`ruleSender`). A refusal toasts.
 */
export function useMailLabelAction(
  workspaceId: string,
  notify: (message: string, tone?: 'danger') => void,
) {
  const set = useSetSenderLabel(workspaceId);
  const pick = (thread: MailThreadSummary, label: string | null) =>
    set.mutate(
      {
        threadId: thread.id,
        messageId: thread.messageId,
        // A row per mail: its own sender; else the conversation's latest.
        address: thread.messageId ? thread.person.address : thread.ruleSender!.address,
        label,
      },
      { onError: (error) => notify(error.message, 'danger') },
    );
  return (thread: MailThreadSummary): MenuAction[] =>
    thread.ruleSender
      ? [
          {
            label: 'Label',
            icon: <TagIcon />,
            onSelect: () => undefined,
            submenu: [
              ...Object.entries(MAIL_LABELS).map(([key, { name, icon: Icon, about }]) => ({
                label: name,
                key,
                icon: thread.label === key ? <CheckIcon /> : <Icon />,
                title: about,
                onSelect: () => pick(thread, key),
              })),
              ...(thread.labelSet
                ? [
                    {
                      label: 'Automatisch',
                      icon: <TagIcon />,
                      divider: true,
                      title: 'Das Label wieder aus den Regeln nehmen',
                      onSelect: () => pick(thread, null),
                    },
                  ]
                : []),
            ],
          },
        ]
      : [];
}
