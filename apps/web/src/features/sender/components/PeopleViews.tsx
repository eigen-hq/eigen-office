import type { WorkspacePerson } from '@slider/shared';
import { AreaDot } from '@/features/cloud';
import { ROLE_LABELS } from '@/features/workspaces';
import { cn, TextLink } from '@/ui';
import { authorOf, BIRTHDAY_DAYS } from '../lib/people';
import { birthdayText, daysToBirthday, longDay, telHref } from '../lib/person';
import { PersonFace } from './PersonFace';
import { Portrait } from './PersonProfile';

/** „Kontakte“'s tiles and list (`usePeopleDirectory`). */

/** The name as the row's or tile's button: the whole of it opens (`after:inset-0`). */
function OpenName({
  person,
  me,
  opens,
  onOpen,
  className,
}: {
  person: WorkspacePerson;
  me: boolean;
  opens: boolean;
  onOpen: () => void;
  className?: string;
}) {
  const label = (
    <>
      {person.name}
      {me && <span className="font-normal text-fg-muted"> (du)</span>}
    </>
  );
  if (!opens) return <span className={cn('truncate', className)}>{label}</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={me ? 'Dein Konto' : `Chat mit ${person.name}`}
      className={cn(
        'truncate text-left outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-focus',
        className,
      )}
    >
      {label}
    </button>
  );
}

export function PersonTile({
  person,
  me,
  opens,
  onOpen,
}: {
  person: WorkspacePerson;
  me: boolean;
  opens: boolean;
  onOpen: () => void;
}) {
  // A business card, all of one size (2 : 1, whatever is known of them): the picture first, over
  // the card's height, beside it name, role and since when – the rest is in the list.
  return (
    <li className="group glass relative flex aspect-[2/1] gap-4 overflow-hidden rounded-panel p-4 transition-colors hover:bg-glass-hover">
      <div className="aspect-square h-full shrink-0">
        <Portrait person={authorOf(person)} className="h-full rounded-control" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
        <OpenName
          person={person}
          me={me}
          opens={opens}
          onOpen={onOpen}
          className="text-base font-semibold text-fg"
        />
        <p className="truncate text-xs text-fg-muted">{ROLE_LABELS[person.role]}</p>
        <p className="mt-auto truncate text-xs text-fg-muted">
          Seit {longDay.format(new Date(person.joinedAt))}
        </p>
      </div>
    </li>
  );
}

function BirthdayText({ birthday }: { birthday: string }) {
  const days = daysToBirthday(birthday);
  return (
    <span className="text-fg">
      {birthdayText(birthday)}
      {days === 0 ? (
        <span className="text-fg-muted"> | heute</span>
      ) : days === 1 ? (
        <span className="text-fg-muted"> | morgen</span>
      ) : days <= BIRTHDAY_DAYS ? (
        <span className="text-fg-muted"> | in {days} Tagen</span>
      ) : null}
    </span>
  );
}

const LIST_COLUMNS =
  'grid grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-4 max-lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)] max-sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]';

export function PeopleList({
  people,
  myId,
  workspaceId,
  opens,
  onOpen,
}: {
  people: WorkspacePerson[];
  myId: string;
  workspaceId: string;
  opens: boolean;
  onOpen: (person: WorkspacePerson) => void;
}) {
  return (
    <div role="table" aria-label="Kontakte" className="-mx-2 flex flex-col pb-6">
      <div
        role="row"
        className={cn(LIST_COLUMNS, 'px-2 pb-2 text-caption font-medium text-fg-subtle')}
      >
        <span role="columnheader">Name</span>
        <span role="columnheader" className="max-lg:hidden">
          Bereiche
        </span>
        <span role="columnheader">Telefon</span>
        <span role="columnheader" className="max-sm:hidden">
          Geburtstag
        </span>
        <span role="columnheader" className="max-lg:hidden">
          Dabei seit
        </span>
      </div>
      {people.map((person) => {
        const me = person.userId === myId;
        return (
          <div
            key={person.userId}
            role="row"
            className={cn(
              LIST_COLUMNS,
              'relative rounded-control px-2 py-2 text-caption transition-colors hover:bg-surface-1',
            )}
          >
            <span role="cell" className="flex min-w-0 items-center gap-3">
              <PersonFace person={authorOf(person)} size={32} workspaceId={workspaceId} />
              <span className="flex min-w-0 flex-col">
                <OpenName
                  person={person}
                  me={me}
                  opens={opens || me}
                  onOpen={() => onOpen(person)}
                  className="text-body font-medium text-fg"
                />
                <span className="relative z-10 truncate">
                  {person.email.includes('…') ? (
                    <span className="text-fg-muted">{person.email}</span>
                  ) : (
                    <TextLink variant="quiet" size="sm" href={`mailto:${person.email}`}>
                      {person.email}
                    </TextLink>
                  )}
                </span>
              </span>
            </span>
            <span role="cell" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 max-lg:hidden">
              {person.areas.map((area) => (
                <span
                  key={area.id}
                  title={area.title ?? undefined}
                  className="flex min-w-0 items-center gap-1.5"
                >
                  <AreaDot color={area.color} size="sm" />
                  <span className="truncate text-fg">{area.name}</span>
                </span>
              ))}
            </span>
            <span role="cell" className="relative z-10 truncate">
              {person.phone && (
                <TextLink variant="inline" href={telHref(person.phone)}>
                  {person.phone}
                </TextLink>
              )}
            </span>
            <span role="cell" className="truncate max-sm:hidden">
              {person.birthday && <BirthdayText birthday={person.birthday} />}
            </span>
            <span role="cell" className="truncate text-fg-muted max-lg:hidden">
              {longDay.format(new Date(person.joinedAt))}
            </span>
          </div>
        );
      })}
    </div>
  );
}
