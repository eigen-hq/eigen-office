import { AlarmIcon, BellSimpleSlashIcon, CalendarBlankIcon, TrayIcon } from '@phosphor-icons/react';
import { useMailSnooze } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { whenPlanned } from '../lib/later';
import { snoozeChoices } from '../lib/snooze';

/** A mail's row (or the open one): which conversation, which mail of it. */
export interface Snoozable {
  threadId: string;
  /** That mail – only one's own counts (its reminder); else the whole conversation is put off
   * (the user, 2026-12-20: „ganzes Gespräch“). */
  messageId?: string | undefined;
  /** One's own mail: a reminder („Erinnern, wenn keine Antwort kommt“), not put off. */
  outgoing?: boolean | undefined;
  /** Put off (or its reminder set) already: until then – „Rückgängig“ goes back to it. */
  until?: string | undefined;
}

interface Then {
  /** After it went (the open mail: the next one opens). */
  onDone?: (() => void) | undefined;
  /** „Zeit wählen …“: a time typed in (`MailTimeLine`); left out, not offered. */
  onPickTime?: (() => void) | undefined;
}

/**
 * „Später“ (inbox zero, the user, 2026-12-20): out of the Posteingang until a time – back then,
 * unread, on top. In the Posteingang its times as a menu beside; in „Später“ a new time or „In den
 * Posteingang“ now. One's own mail: „Erinnern, wenn keine Antwort kommt“ – no answer by then, it
 * stands in the Posteingang. The toast says when, with „Rückgängig“.
 */
export function useMailSnoozeActions(workspaceId: string, notify: ShowToast) {
  const snooze = useMailSnooze(workspaceId);
  const fail = (error: Error) => notify(error.message, 'danger');
  // One's own: that mail's reminder; else the whole conversation.
  const mailOf = (target: Snoozable) => (target.outgoing ? target.messageId : undefined);
  const takeBack = (target: Snoozable) =>
    snooze.mutate(
      { threadId: target.threadId, messageId: mailOf(target), until: null },
      { onError: fail },
    );
  /** As it was before, exactly the mails that went: their time before (a new one picked), else
   * not put off at all. */
  const restore = (target: Snoozable, moved: readonly string[]) => {
    const before =
      target.until && new Date(target.until).getTime() > Date.now() ? target.until : null;
    snooze.mutate(
      {
        threadId: target.threadId,
        messageIds: moved,
        until: before,
        // Not put off before: one's own reminded of that went along stand there again – a
        // reminder set just now (one's own mail named) goes instead.
        again: !before && !target.outgoing,
      },
      { onError: fail },
    );
  };
  /** Puts it off (or sets its reminder) until `at`. */
  const put = (target: Snoozable, at: Date) =>
    snooze.mutate(
      { threadId: target.threadId, messageId: mailOf(target), until: at.toISOString() },
      {
        onError: fail,
        onSuccess: (done) =>
          // Nothing went: nothing to say, nothing to take back.
          done.moved.length > 0 &&
          notify(
            target.outgoing
              ? `Erinnerung ${whenPlanned(at.toISOString())}, wenn keine Antwort kommt`
              : `Kommt ${whenPlanned(at.toISOString())} wieder`,
            'neutral',
            { label: 'Rückgängig', run: () => restore(target, done.moved) },
          ),
      },
    );
  /** Its times, each putting it off; „Zeit wählen …“ where a time can be typed in. */
  const times = (target: Snoozable, then: Then = {}): MenuAction[] => [
    ...snoozeChoices().map((choice) => ({
      label: choice.label,
      icon: <AlarmIcon />,
      onSelect: () => {
        put(target, choice.at);
        then.onDone?.();
      },
    })),
    ...(then.onPickTime
      ? [
          {
            label: 'Zeit wählen …',
            icon: <CalendarBlankIcon />,
            divider: true,
            onSelect: then.onPickTime,
          },
        ]
      : []),
  ];
  const actions = (
    target: Snoozable,
    folder: string,
    then: Then & { reminderSet?: boolean } = {},
  ): MenuAction[] => {
    if (target.outgoing) {
      // A reminder waiting: away, or another time; none: its times.
      const own: MenuAction = {
        label: then.reminderSet ? 'Andere Zeit' : 'Erinnern, wenn keine Antwort kommt',
        icon: <AlarmIcon />,
        onSelect: () => undefined,
        submenu: times(target, { onPickTime: then.onPickTime }),
      };
      return then.reminderSet
        ? [
            {
              // Its time named: where it is set, one sees when.
              label: target.until
                ? `Erinnerung ${whenPlanned(target.until)} entfernen`
                : 'Erinnerung entfernen',
              icon: <BellSimpleSlashIcon />,
              onSelect: () => {
                takeBack(target);
                then.onDone?.();
              },
            },
            own,
          ]
        : [own];
    }
    if (folder !== 'inbox' && folder !== 'later') return [];
    const later: MenuAction = {
      label: folder === 'later' ? 'Andere Zeit' : 'Später',
      icon: <AlarmIcon />,
      onSelect: () => undefined,
      submenu: times(target, then),
    };
    return folder === 'later'
      ? [
          {
            label: 'In den Posteingang',
            icon: <TrayIcon />,
            onSelect: () => {
              takeBack(target);
              then.onDone?.();
            },
          },
          later,
        ]
      : [later];
  };
  return { actions, times, put };
}
