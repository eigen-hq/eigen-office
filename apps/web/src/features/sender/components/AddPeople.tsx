import { useState } from 'react';
import type { AccountAuthor, SenderChannel } from '@slider/shared';
import { useAddToSenderGroup, useRemoveFromSenderGroup } from '@/lib/api';
import { useSender } from '../hooks/useSender';
import { PeoplePicker } from './PeoplePicker';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';
import { UserAvatar } from '@/components/user-avatar';

/**
 * A group's „Personen …“: under its header, in the page – who is in it (who manages it takes
 * someone out: „Entfernen“, they stay in the workspace), and more to add.
 */
export function AddPeople({ channel, onDone }: { channel: SenderChannel; onDone: () => void }) {
  const ui = useSender();
  const add = useAddToSenderGroup(ui.workspace.id, channel.id);
  const remove = useRemoveFromSenderGroup(ui.workspace.id, channel.id);
  const inside = new Set(channel.members.map((person) => person.id));
  const people = (ui.home?.people ?? []).filter((person) => !inside.has(person.id));
  const [picked, setPicked] = useState<AccountAuthor[]>([]);
  const ids = new Set(picked.map((person) => person.id));
  return (
    <section
      aria-label="Personen"
      className="glass flex shrink-0 flex-col gap-3 rounded-panel p-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
    >
      <ul aria-label="In der Gruppe" className="flex flex-wrap gap-1.5">
        {channel.members.map((person) => (
          <li
            key={person.id}
            className="flex h-8 items-center gap-2 rounded-full bg-surface-2 pr-1 pl-1"
          >
            <UserAvatar author={person} size={24} nativeTitle={false} />
            <span className="max-w-40 truncate pr-1.5 text-sm text-fg">
              {person.id === ui.me.id ? 'Du' : person.name}
            </span>
            {channel.canManage && person.id !== ui.me.id && (
              <Button
                aria-label={`${person.name} entfernen`}
                size="icon-xs"
                variant="ghost"
                isDisabled={remove.isPending}
                onPress={() =>
                  remove.mutate(person.id, {
                    onError: (error) => ui.notify(error.message, 'danger'),
                  })
                }
                title={`${person.name} entfernen`}
                className="text-muted-foreground"
              >
                <Icon name="close" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <PeoplePicker
        people={people}
        picked={ids}
        multiple
        onPick={(person) =>
          setPicked((now) =>
            ids.has(person.id) ? now.filter((each) => each.id !== person.id) : [...now, person],
          )
        }
        onEscape={onDone}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onPress={onDone} size="lg">
          Abbrechen
        </Button>
        <Button
          isDisabled={picked.length === 0}
          isPending={add.isPending}
          onPress={() =>
            add.mutate(
              picked.map((person) => person.id),
              {
                onSuccess: () => {
                  onDone();
                  ui.notify(
                    picked.length === 1
                      ? `${picked[0]?.name ?? ''} hinzugefügt`
                      : `${picked.length} Personen hinzugefügt`,
                  );
                },
                onError: (error) => ui.notify(error.message, 'danger'),
              },
            )
          }
          size="lg"
        >
          {add.isPending && <Spinner data-icon="inline-start" />}
          Hinzufügen
        </Button>
      </div>
    </section>
  );
}
