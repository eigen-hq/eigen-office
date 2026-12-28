import { AlarmIcon, BellSimpleSlashIcon, CalendarBlankIcon, TrayIcon } from '@phosphor-icons/react';
import { useMailSnooze } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { whenPlanned } from '../lib/later';
import { snoozeChoices } from '../lib/snooze';
import { t } from '@/lib/i18n';

/** A mail's row (or the open one): which conversation, which mail of it. */
export interface Snoozable {
  threadId: string;
  /** That mail – only one's own counts (its reminder); else the whole conversation is put off
   * (the user, 2026-12-20: „ganzes Gespräch“). */
  messageId?: string | undefined;
  /** One's own mail: a reminder („Erinnern, wenn keine Antwort kommt“), not put off. */
  outgoing?: boolean | undefined;
  /** Put off (or its reminder set) already: until then. */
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
 * stands in the Posteingang.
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
  /** Puts it off (or sets its reminder) until `at`. */
  const put = (target: Snoozable, at: Date) =>
    snooze.mutate(
      { threadId: target.threadId, messageId: mailOf(target), until: at.toISOString() },
      { onError: fail },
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
            label: t('Zeit wählen …'),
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
        label: then.reminderSet ? t('Andere Zeit') : t('Erinnern, wenn keine Antwort kommt'),
        icon: <AlarmIcon />,
        onSelect: () => undefined,
        submenu: times(target, { onPickTime: then.onPickTime }),
      };
      return then.reminderSet
        ? [
            {
              // Its time named: where it is set, one sees when.
              label: target.until
                ? t('Erinnerung {{whenPlanned}} entfernen', {
                    whenPlanned: whenPlanned(target.until),
                  })
                : t('Erinnerung entfernen'),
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
      label: folder === 'later' ? t('Andere Zeit') : t('Später'),
      icon: <AlarmIcon />,
      onSelect: () => undefined,
      submenu: times(target, then),
    };
    return folder === 'later'
      ? [
          {
            label: t('In den Posteingang'),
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
