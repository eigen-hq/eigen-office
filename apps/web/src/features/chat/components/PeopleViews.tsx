import type { WorkspacePerson } from '@slider/shared';
import { AreaMark, PictureTile, TILE_CAPTION, TileName } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import type { useColumnSearch } from '@/hooks/use-column-search';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { authorOf, BIRTHDAY_DAYS, type PeopleColumn, type PeopleSort } from '../lib/people';
import { birthdayText, daysToBirthday, longDay, telHref } from '../lib/person';
import { PersonFace } from './PersonFace';
import { Portrait } from './PersonProfile';
import { Link } from '@/components/ui/link';

/** „Kontakte“'s tiles and list (`usePeopleDirectory`). */

/** A person's tile, as a file's: their picture, the name alone under it – the rest is in the list. */
export function PersonTile({
  person,
  me,
  index,
}: {
  person: WorkspacePerson;
  me: boolean;
  index: number;
}) {
  return (
    <PictureTile
      item={{ props: { id: person.userId, textValue: person.name } }}
      index={index}
      picture={<Portrait person={authorOf(person)} />}
      caption={
        <div className={TILE_CAPTION}>
          <TileName name={person.name}>
            {me && <span className="font-normal text-muted-foreground"> (du)</span>}
          </TileName>
        </div>
      }
    />
  );
}

/** „12. März“, and how soon where it is soon. */
function BirthdayText({ birthday }: { birthday: string }) {
  const days = daysToBirthday(birthday);
  const soon =
    days === 0
      ? 'heute'
      : days === 1
        ? 'morgen'
        : days <= BIRTHDAY_DAYS
          ? `in ${days} Tagen`
          : null;
  return (
    <span className="truncate">
      {birthdayText(birthday)}
      {soon && ` | ${soon}`}
    </span>
  );
}

/** Which list's heads sort and search (`usePeopleDirectory`). */
export interface PeopleHeads {
  sortBy: (by: PeopleSort) => { on: boolean; reversed: boolean; onSort: () => void };
  search: ReturnType<typeof useColumnSearch<PeopleColumn>>;
}

/** Narrower (a panel open beside it), the name keeps its room: the least telling column goes first. */
const COLUMNS = {
  name: 'flex w-56 min-w-0 items-center gap-3 @max-xl:w-auto @max-xl:flex-1',
  email: 'flex min-w-0 flex-1 items-center text-sm text-muted-foreground @max-xl:hidden',
  areas: 'flex w-28 shrink-0 items-center text-sm text-muted-foreground @max-3xl:hidden',
  phone:
    'flex w-36 shrink-0 items-center text-sm text-muted-foreground @max-4xl:justify-end @max-lg:w-auto',
  birthday:
    'flex w-44 shrink-0 items-center text-sm text-muted-foreground @max-5xl:justify-end @max-4xl:hidden',
  since:
    'flex w-36 shrink-0 items-center justify-end text-sm text-muted-foreground @max-5xl:hidden',
} as const;

/** An address or a number in a row: a press on it writes or calls, it does not open the row. */
export function RowLink({ href, children }: { href: string; children: string }) {
  return (
    <span {...itemControlProps} className="flex min-w-0">
      <Link href={href} title={children} className="truncate text-muted-foreground">
        {children}
      </Link>
    </span>
  );
}

/** At most so many of a person's areas side by side, then how many more. */
const AREAS_SHOWN = 4;

/** Their areas as shadcn's avatar group: the marks, each saying its name (and their title there). */
function AreasCell({ areas }: { areas: WorkspacePerson['areas'] }) {
  if (areas.length === 0) return null;
  const named = (area: WorkspacePerson['areas'][number]) =>
    area.title ? `${area.name} | ${area.title}` : area.name;
  // A „+1“ would take the place of the one it stands for.
  const shown = areas.length === AREAS_SHOWN + 1 ? areas : areas.slice(0, AREAS_SHOWN);
  const more = areas.slice(shown.length);
  return (
    <AvatarGroup
      role="img"
      aria-label={areas.map((area) => area.name).join(', ')}
      className="items-center"
    >
      {shown.map((area) => (
        // The ring the group draws round an avatar is its frame's, which holds the name.
        <span
          key={area.id}
          title={named(area)}
          className="relative flex rounded-[25%] ring-2 ring-background"
        >
          <AreaMark area={area} />
        </span>
      ))}
      {more.length > 0 && (
        <AvatarGroupCount className="rounded-[25%]" title={more.map(named).join(', ')}>
          +{more.length}
        </AvatarGroupCount>
      )}
    </AvatarGroup>
  );
}

/** „Kontakte“ as a list: rows as every page's (`pageRowClass`), under heads that sort and search. */
export function PeopleList({
  people,
  myId,
  workspaceId,
  heads,
  onOpen,
}: {
  people: readonly WorkspacePerson[];
  myId: string;
  workspaceId: string;
  heads: PeopleHeads;
  onOpen: (person: WorkspacePerson) => void;
}) {
  const { column } = heads.search;
  return (
    <div className="@container">
      <ListHeader className="flex gap-3">
        <ColumnLabel
          label="Name"
          search={column('name')}
          sort={heads.sortBy('name')}
          afterMark
          className={COLUMNS.name}
        />
        <ColumnLabel label="E-Mail" search={column('email')} className={COLUMNS.email} />
        <ColumnLabel label="Bereiche" search={column('areas')} className={COLUMNS.areas} />
        <ColumnLabel
          label="Telefon"
          search={column('phone')}
          className={cn(COLUMNS.phone, '@max-lg:hidden')}
        />
        <ColumnLabel
          label="Geburtstag"
          sort={heads.sortBy('birthday')}
          className={COLUMNS.birthday}
        />
        <ColumnLabel label="Dabei seit" sort={heads.sortBy('joined')} className={COLUMNS.since} />
      </ListHeader>
      {people.length === 0 ? (
        <NoColumnHits />
      ) : (
        <GridList
          aria-label="Kontakte"
          onAction={(key) => {
            const person = people.find((each) => each.userId === key);
            if (person) onOpen(person);
          }}
          className={pageRowsClass}
        >
          {people.map((person) => (
            <GridListItem
              key={person.userId}
              id={person.userId}
              textValue={person.name}
              className={cn(pageRowClass, 'flex gap-3')}
            >
              <span className={COLUMNS.name}>
                <span className={rowMarkClass}>
                  <PersonFace person={authorOf(person)} size="sm" workspaceId={workspaceId} />
                </span>
                <span title={person.name} className="truncate text-sm font-medium text-foreground">
                  {person.name}
                  {person.userId === myId && (
                    <span className="font-normal text-muted-foreground"> (du)</span>
                  )}
                </span>
              </span>
              <span className={COLUMNS.email}>
                {/* Guests see it masked: nothing to write to. */}
                {person.email.includes('…') ? (
                  <span className="truncate">{person.email}</span>
                ) : (
                  <RowLink href={`mailto:${person.email}`}>{person.email}</RowLink>
                )}
              </span>
              <span className={COLUMNS.areas}>
                <AreasCell areas={person.areas} />
              </span>
              <span className={COLUMNS.phone}>
                {person.phone && <RowLink href={telHref(person.phone)}>{person.phone}</RowLink>}
              </span>
              <span className={COLUMNS.birthday}>
                {person.birthday && <BirthdayText birthday={person.birthday} />}
              </span>
              <span className={COLUMNS.since}>
                <span className="truncate">{longDay.format(new Date(person.joinedAt))}</span>
              </span>
            </GridListItem>
          ))}
        </GridList>
      )}
    </div>
  );
}
