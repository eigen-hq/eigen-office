import { AlarmIcon, TrayIcon } from '@phosphor-icons/react';
import { useMailSnooze } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { whenPlanned } from '../lib/later';
import { snoozeChoices } from '../lib/snooze';

/** A mail's row (or the open one): which conversation, which mail of it. */
interface Snoozable {
  threadId: string;
  /** That mail alone; left out, the conversation's mails in the Posteingang. */
  messageId?: string | undefined;
}

/**
 * „Später“ (inbox zero, the user, 2026-12-20): out of the Posteingang until a time – back then,
 * unread, on top. In the Posteingang its times as a menu beside; in „Später“ a new time or „In den
 * Posteingang“ now. Gone at once; the toast says when it comes back, with „Rückgängig“.
 */
export function useMailSnoozeActions(workspaceId: string, notify: ShowToast) {
  const snooze = useMailSnooze(workspaceId);
  const fail = (error: Error) => notify(error.message, 'danger');
  const put = (target: Snoozable, at: Date, from: string) =>
    snooze.mutate(
      { ...target, until: at.toISOString() },
      {
        onError: fail,
        onSuccess: () =>
          from === 'inbox'
            ? notify(`Kommt ${whenPlanned(at.toISOString())} wieder`, 'neutral', {
                label: 'Rückgängig',
                run: () => snooze.mutate({ ...target, until: null }, { onError: fail }),
              })
            : undefined,
      },
    );
  /** Its times, each putting it off – `onDone` after (the open mail: the next one opens). */
  const times = (target: Snoozable, folder: string, onDone?: () => void): MenuAction[] =>
    snoozeChoices().map((choice) => ({
      label: choice.label,
      icon: <AlarmIcon />,
      onSelect: () => {
        put(target, choice.at, folder);
        onDone?.();
      },
    }));
  const actions = (target: Snoozable, folder: string, onDone?: () => void): MenuAction[] => {
    if (folder !== 'inbox' && folder !== 'later') return [];
    const later: MenuAction = {
      label: folder === 'later' ? 'Andere Zeit' : 'Später',
      icon: <AlarmIcon />,
      onSelect: () => undefined,
      submenu: times(target, folder, onDone),
    };
    return folder === 'later'
      ? [
          {
            label: 'In den Posteingang',
            icon: <TrayIcon />,
            onSelect: () => {
              snooze.mutate({ ...target, until: null }, { onError: fail });
              onDone?.();
            },
          },
          later,
        ]
      : [later];
  };
  return { actions, times };
}
