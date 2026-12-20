import { CheckIcon, TrayIcon } from '@phosphor-icons/react';
import { useMailArchive } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';

/** A mail's row (or one mail of an open conversation): which conversation, which mail of it. */
interface Archivable {
  threadId: string;
  /** That mail alone; left out, the conversation's mails. */
  messageId?: string | undefined;
  /** One's own answer: archived with what it answers, not alone. */
  outgoing?: boolean | undefined;
}

/**
 * „Erledigt“ (inbox zero, the user, 2026-12-20: ticked off, it goes to the archive): out of the
 * inbox – that mail, and the whole conversation by its own entry, as „Löschen“ and „Verlauf
 * löschen“; in the archive „In den Posteingang“. Gone at once; the toast has „Rückgängig“. A
 * refusal toasts.
 */
export function useMailArchiveActions(workspaceId: string, notify: ShowToast) {
  const archive = useMailArchive(workspaceId);
  const fail = (error: Error) => notify(error.message, 'danger');
  const move = (target: { threadId: string; messageId?: string | undefined }, to: boolean) =>
    archive.mutate(
      { ...target, archive: to },
      {
        onError: fail,
        onSuccess: () =>
          notify(to ? 'Erledigt' : 'Zurück im Posteingang', 'neutral', {
            label: 'Rückgängig',
            run: () => archive.mutate({ ...target, archive: !to }, { onError: fail }),
          }),
      },
    );
  const run = (row: Archivable, folder: string) => {
    if (folder !== 'inbox' && folder !== 'archive') return;
    move(
      // One's own (reminded of, no answer): that mail alone leaves the Posteingang.
      { threadId: row.threadId, messageId: row.messageId },
      folder === 'inbox',
    );
  };
  const actions = (row: Archivable, folder: string): MenuAction[] => {
    if (folder === 'archive')
      return [
        {
          label: 'In den Posteingang',
          icon: <TrayIcon />,
          onSelect: () => move({ threadId: row.threadId, messageId: row.messageId }, false),
        },
      ];
    if (folder !== 'inbox') return [];
    const whole: MenuAction = {
      label: row.messageId ? 'Verlauf erledigt' : 'Erledigt',
      icon: <CheckIcon />,
      onSelect: () => move({ threadId: row.threadId }, true),
    };
    return row.messageId && !row.outgoing
      ? [
          {
            label: 'Erledigt',
            icon: <CheckIcon />,
            onSelect: () => move({ threadId: row.threadId, messageId: row.messageId }, true),
          },
          whole,
        ]
      : [whole];
  };
  return { actions, run };
}
