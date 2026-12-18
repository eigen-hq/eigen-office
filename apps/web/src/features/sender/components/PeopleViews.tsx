import type { WorkspacePerson } from '@slider/shared';
import { AreaDot } from '@/features/cloud';
import { ROLE_LABELS } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { authorOf, BIRTHDAY_DAYS } from '../lib/people';
import { birthdayText, daysToBirthday, longDay, telHref } from '../lib/person';
import { PersonFace } from './PersonFace';
import { Portrait } from './PersonProfile';
import { InlineButton, Link } from '@/components/ui/link';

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
    <InlineButton
      onPress={onOpen}
      title={me ? 'Dein Konto' : `Chat mit ${person.name}`}
      className={cn(
        'truncate text-left outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-focus',
        className,
      )}
    >
      {label}
    </InlineButton>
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
  // As a file's tile on „Dateien“ (`TILE_GRID`), all of one size: the picture over the width
  // (5 : 3), under it name, then role and since when – the rest is in the list.
  return (
    <li className="group relative flex flex-col gap-2.5">
      <Portrait person={authorOf(person)} className="aspect-[5/3]! ring-hairline" />
      <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
        <OpenName
          person={person}
          me={me}
          opens={opens}
          onOpen={onOpen}
          className="text-body font-medium text-fg"
        />
        <p className="truncate text-xs text-fg-muted">
          {ROLE_LABELS[person.role]} | seit {longDay.format(new Date(person.joinedAt))}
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

/** Columns' widths (fixed layout): a narrower window hides some, the rest share their room. */
const COLUMN = {
  name: 'w-[30%]',
  areas: 'w-[23%] max-lg:hidden',
  phone: 'w-[18%]',
  birthday: 'w-[15%] max-sm:hidden',
  since: 'w-[14%] max-lg:hidden',
} as const;

/** „Kontakte“ as a list: React Aria's Table in shadcn's look (`Table`). */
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
    <div className="pb-6">
      <Table aria-label="Kontakte" className="table-fixed text-caption">
        <TableHeader className="text-caption text-fg-subtle [&_tr]:border-0">
          <TableHead isRowHeader className={COLUMN.name}>
            Name
          </TableHead>
          <TableHead className={COLUMN.areas}>Bereiche</TableHead>
          <TableHead className={COLUMN.phone}>Telefon</TableHead>
          <TableHead className={COLUMN.birthday}>Geburtstag</TableHead>
          <TableHead className={COLUMN.since}>Dabei seit</TableHead>
        </TableHeader>
        <TableBody
          items={people}
          // Rows are kept per person: drawn anew when what they show around the person changes.
          dependencies={[opens, myId, workspaceId, onOpen]}
          className="[&_tr]:border-0"
        >
          {(person) => {
            const me = person.userId === myId;
            return (
              <TableRow id={person.userId} className="relative">
                <TableCell className={cn(COLUMN.name, 'whitespace-normal')}>
                  <span className="flex min-w-0 items-center gap-3">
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
                          <Link size="sm" href={`mailto:${person.email}`}>
                            {person.email}
                          </Link>
                        )}
                      </span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className={cn(COLUMN.areas, 'whitespace-normal')}>
                  <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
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
                </TableCell>
                <TableCell className={cn(COLUMN.phone, 'relative z-10 truncate')}>
                  {person.phone && (
                    <Link variant="inline" href={telHref(person.phone)}>
                      {person.phone}
                    </Link>
                  )}
                </TableCell>
                <TableCell className={cn(COLUMN.birthday, 'truncate')}>
                  {person.birthday && <BirthdayText birthday={person.birthday} />}
                </TableCell>
                <TableCell className={cn(COLUMN.since, 'truncate text-fg-muted')}>
                  {longDay.format(new Date(person.joinedAt))}
                </TableCell>
              </TableRow>
            );
          }}
        </TableBody>
      </Table>
    </div>
  );
}
