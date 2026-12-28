import { useState } from 'react';
import type { AccountAuthor, ChatChannel } from '@slider/shared';
import { useAddToChatGroup, useRemoveFromChatGroup } from '@/lib/api';
import { useChat } from '../hooks/useChat';
import { PeoplePicker } from './PeoplePicker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';
import { XIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * A group's „Personen …“: under its header, in the page – who is in it (who manages it takes
 * someone out: „Entfernen“, they stay in the workspace), and more to add.
 */
export function AddPeople({ channel, onDone }: { channel: ChatChannel; onDone: () => void }) {
  const ui = useChat();
  const add = useAddToChatGroup(ui.workspace.id, channel.id);
  const remove = useRemoveFromChatGroup(ui.workspace.id, channel.id);
  const inside = new Set(channel.members.map((person) => person.id));
  const people = (ui.home?.people ?? []).filter((person) => !inside.has(person.id));
  const [picked, setPicked] = useState<AccountAuthor[]>([]);
  const ids = new Set(picked.map((person) => person.id));
  return (
    // shadcn's card as it ships.
    <Card
      role="region"
      aria-label={t('Personen')}
      className="shrink-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
    >
      <CardContent className="flex flex-col gap-3">
        <ul aria-label={t('In der Gruppe')} className="flex flex-wrap gap-1.5">
          {channel.members.map((person) => (
            <li key={person.id} className="flex items-center gap-2">
              <UserAvatar author={person} size="sm" />
              <span className="max-w-40 truncate text-sm">
                {person.id === ui.me.id ? t('Du') : person.name}
              </span>
              {channel.canManage && person.id !== ui.me.id && (
                <Button
                  aria-label={t('{{name}} entfernen', { name: person.name })}
                  size="icon-xs"
                  variant="ghost"
                  isDisabled={remove.isPending}
                  onPress={() =>
                    remove.mutate(person.id, {
                      onError: (error) => ui.notify(error.message, 'danger'),
                    })
                  }
                  title={t('{{name}} entfernen', { name: person.name })}
                >
                  <XIcon />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <PeoplePicker
          people={people}
          picked={ids}
          onPick={(person) =>
            setPicked((now) =>
              ids.has(person.id) ? now.filter((each) => each.id !== person.id) : [...now, person],
            )
          }
          onEscape={onDone}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onPress={onDone} size="lg">
            {t('Abbrechen')}
          </Button>
          <Button
            isDisabled={picked.length === 0}
            isPending={add.isPending}
            onPress={() =>
              add.mutate(
                picked.map((person) => person.id),
                {
                  onSuccess: onDone,
                  onError: (error) => ui.notify(error.message, 'danger'),
                },
              )
            }
            size="lg"
          >
            {add.isPending && <Spinner data-icon="inline-start" />}
            {t('Hinzufügen')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
