import { ChecksIcon, TrayIcon } from '@phosphor-icons/react';
import { useMailArchive } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';

/** A mail's row (or one mail of an open conversation): which conversation, which mail of it. */
interface Archivable {
  threadId: string;
  /** That mail – in the archive, „In den Posteingang“ brings it alone back. */
  messageId?: string | undefined;
  outgoing?: boolean | undefined;
}

/**
 * „Erledigt“ (inbox zero, the user, 2026-12-20: ticked off, it goes to the archive): the whole
 * conversation – every mail of it in the Posteingang, one's own reminded of too (the user,
 * 2026-12-20: „ganzes Gespräch“); in the archive „In den Posteingang“, that mail. Gone at once; the
 * toast's „Rückgängig“ brings back exactly what went. A refusal toasts.
 */
export function useMailArchiveActions(workspaceId: string, notify: ShowToast) {
  const archive = useMailArchive(workspaceId);
  const fail = (error: Error) => notify(error.message, 'danger');
  const move = (target: { threadId: string; messageId?: string | undefined }, to: boolean) =>
    archive.mutate(
      { ...target, archive: to },
      {
        onError: fail,
        onSuccess: (done) =>
          // Nothing went (already where it goes): nothing to say, nothing to take back.
          done.moved.length > 0 &&
          notify(to ? 'Erledigt' : 'Zurück im Posteingang', 'neutral', {
            label: 'Rückgängig',
            run: () =>
              archive.mutate(
                { threadId: target.threadId, messageIds: done.moved, archive: !to },
                { onError: fail },
              ),
          }),
      },
    );
  const run = (row: Archivable, folder: string) => {
    if (folder === 'inbox') move({ threadId: row.threadId }, true);
    else if (folder === 'archive')
      move({ threadId: row.threadId, messageId: row.messageId }, false);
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
    return [{ label: 'Erledigt', icon: <ChecksIcon />, onSelect: () => run(row, folder) }];
  };
  return { actions, run };
}
