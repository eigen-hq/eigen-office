import { useId, useMemo, useState } from 'react';
import type { CloudArea } from '@slider/shared';
import { useCloudHome, useCloudPeople, useMe, useSetCloudAreaMembers } from '@/lib/api';
import { ROLE_LABELS } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { UserAvatar } from '@/components/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';
import { hasPeople } from '../lib/areas';

/**
 * „Personen …“ of an area: tick who belongs to it and say what each does there („Leitung
 * Vertrieb“). Saved as a whole; the people come from the workspace.
 */
export function AreaPeopleDialog({
  workspaceId,
  area,
  onClose,
}: {
  workspaceId: string;
  area: CloudArea;
  onClose: () => void;
}) {
  const people = useCloudPeople(workspaceId);
  const save = useSetCloudAreaMembers(workspaceId);
  const me = useMe().data?.viewer.author?.id;
  const closedAreas = useCloudHome(workspaceId).data?.closedAreas ?? [];
  // A private one an admin is not in: themself only while nobody is.
  const notMyself = area.closed && hasPeople(closedAreas, area);
  const [query, setQuery] = useState('');
  const rowId = useId();
  const [picked, setPicked] = useState(
    () => new Map(area.members.map((member) => [member.id, member.title ?? ''])),
  );
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (people.data ?? []).filter(
      (person) =>
        !words ||
        person.name.toLowerCase().includes(words) ||
        person.email.toLowerCase().includes(words),
    );
  }, [people.data, query]);
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Map(current);
      if (next.has(id)) next.delete(id);
      else next.set(id, '');
      return next;
    });

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Personen in „{{name}}“', { name: area.name })}</DialogTitle>
        <DialogDescription>
          {notMyself
            ? t(
                'Du gehörst nicht dazu. Dich selbst trägst du nur ein, solange niemand im Bereich ist.',
              )
            : area.visibility === 'members'
              ? t(
                  'Nur diese Personen sehen den Bereich. Admins sehen, dass es ihn gibt, nicht hinein.',
                )
              : area.visibility === 'parent'
                ? t('Wer den Bereich darüber sieht, sieht auch diesen – und diese Personen dazu.')
                : t('Alle im Workspace sehen den Bereich. Hier steht, wer dazugehört.')}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t('Person suchen')}
            placeholder={t('Person suchen')}
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </InputGroup>
        <ul className="flex h-80 flex-col gap-0.5 overflow-y-auto">
          {people.isPending
            ? [0, 1, 2].map((row) => (
                <li key={row} className="flex min-h-12 items-center gap-3 px-2">
                  <Skeleton className="size-8 rounded-full" />
                  <Skeleton className="h-4 w-40" />
                </li>
              ))
            : shown.length === 0 && (
                <li className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  {people.isError
                    ? t('Die Personen ließen sich nicht laden.')
                    : query.trim()
                      ? t('Niemand gefunden')
                      : t('Noch niemand im Workspace')}
                </li>
              )}
          {shown.map((person) => {
            const inArea = picked.has(person.id);
            return (
              <li
                key={person.id}
                className={cn(
                  'flex min-h-12 items-center gap-3 rounded-lg px-2',
                  inArea ? 'bg-muted' : '',
                )}
              >
                <Checkbox
                  id={`${rowId}-${person.id}`}
                  isSelected={inArea}
                  isDisabled={notMyself && person.id === me}
                  onChange={() => toggle(person.id)}
                  aria-label={t('{{name}} gehört dazu', { name: person.name })}
                />
                {/* The person beside the box ticks it too. */}
                <label
                  htmlFor={`${rowId}-${person.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 py-1.5"
                >
                  <UserAvatar author={person} size="default" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {person.name}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {ROLE_LABELS[person.role]}
                    </span>
                  </span>
                </label>
                {inArea && (
                  <Input
                    aria-label={t('Was {{name}} im Bereich macht', { name: person.name })}
                    placeholder={t('Aufgabe, z. B. Leitung')}
                    maxLength={80}
                    value={picked.get(person.id) ?? ''}
                    onChange={(event) =>
                      setPicked((current) => new Map(current).set(person.id, event.target.value))
                    }
                    className="w-44 shrink-0"
                  />
                )}
              </li>
            );
          })}
        </ul>
        {save.error && (
          <p role="alert" className="text-sm text-destructive">
            {save.error.message}
          </p>
        )}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" onPress={onClose}>
          {t('Abbrechen')}
        </Button>
        <Button
          isPending={save.isPending}
          onPress={() =>
            save.mutate(
              {
                id: area.id,
                members: [...picked].map(([userId, title]) => ({
                  userId,
                  title: title.trim() || null,
                })),
              },
              { onSuccess: onClose },
            )
          }
        >
          {save.isPending && <Spinner data-icon="inline-start" />}
          {t('Sichern')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
