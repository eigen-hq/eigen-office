import type { WorkspacePerson } from '@slider/shared';
import { AreaMark, PictureTile, TILE_CAPTION, TileName } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import type { useColumnSearch } from '@/hooks/use-column-search';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { AvatarMore } from '@/components/avatar-more';
import { AvatarGroup } from '@/components/ui/avatar';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { mailAuthor } from '../lib/mail';
import {
  authorOf,
  BIRTHDAY_DAYS,
  entryId,
  isPerson,
  nameOf,
  type Entry,
  type PeopleColumn,
  type PeopleSort,
} from '../lib/people';
import { birthdayText, daysToBirthday, longDay, telHref } from '../lib/person';
import { PersonFace } from './PersonFace';
import { Portrait } from './PersonProfile';
import { Link } from '@/components/ui/link';
import { pluralize } from '@/lib/format';
import { t } from '@/lib/i18n';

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
            {me && <span className="font-normal text-muted-foreground"> {t('(du)')}</span>}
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
      ? t('heute')
      : days === 1
        ? t('morgen')
        : days <= BIRTHDAY_DAYS
          ? t('in {{days}} Tagen', { days })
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

/** Avatars at most, the count („+2“) among them – as a mail's files (`MailFiles`). */
const AREAS_SHOWN = 3;
/** Their rings in the row's own ground, not seen as a frame – as the files' (`FILE_RINGS`). */
const AREA_RINGS =
  'group-hover:[&_[data-slot=avatar]]:ring-muted group-hover:[&_[data-slot=avatar-group-count]]:ring-muted group-data-focus-visible:[&_[data-slot=avatar]]:ring-muted group-data-focus-visible:[&_[data-slot=avatar-group-count]]:ring-muted';

/** Their areas as a mail's files: the marks, each one's name (and their title there) in a tooltip. */
function AreasCell({ areas }: { areas: WorkspacePerson['areas'] }) {
  if (areas.length === 0) return null;
  const named = (area: WorkspacePerson['areas'][number]) =>
    area.title ? `${area.name} | ${area.title}` : area.name;
  const shown = areas.length > AREAS_SHOWN ? areas.slice(0, AREAS_SHOWN - 1) : areas;
  const next = areas[shown.length];
  return (
    <AvatarGroup
      aria-label={pluralize(areas.length, t('Bereich'), t('Bereiche'))}
      className={AREA_RINGS}
    >
      {shown.map((area) => (
        <TooltipTrigger key={area.id}>
          {/* The avatar the group draws its ring round is this frame, which holds the name. */}
          <span
            data-slot="avatar"
            role="img"
            aria-label={named(area)}
            className="relative flex rounded-[25%]"
          >
            <AreaMark area={area} />
          </span>
          <Tooltip>{named(area)}</Tooltip>
        </TooltipTrigger>
      ))}
      <AvatarMore more={areas.length - shown.length} next={next && named(next)} />
    </AvatarGroup>
  );
}

/**
 * „Kontakte“ as a list: rows as every page's (`pageRowClass`), under heads that sort and search. A
 * contact from outside (under „Alle“) has no areas, birthday or since when.
 */
export function PeopleList({
  entries,
  myId,
  workspaceId,
  heads,
  onOpen,
}: {
  entries: readonly Entry[];
  myId: string;
  workspaceId: string;
  heads: PeopleHeads;
  onOpen: (entry: Entry) => void;
}) {
  const { column } = heads.search;
  return (
    <div className="@container">
      <ListHeader className="flex gap-3">
        <ColumnLabel
          label={t('Name')}
          search={column('name')}
          sort={heads.sortBy('name')}
          afterMark
          className={COLUMNS.name}
        />
        <ColumnLabel label={t('E-Mail')} search={column('email')} className={COLUMNS.email} />
        <ColumnLabel label={t('Bereiche')} search={column('areas')} className={COLUMNS.areas} />
        <ColumnLabel
          label={t('Telefon')}
          search={column('phone')}
          className={cn(COLUMNS.phone, '@max-lg:hidden')}
        />
        <ColumnLabel
          label={t('Geburtstag')}
          sort={heads.sortBy('birthday')}
          className={COLUMNS.birthday}
        />
        <ColumnLabel
          label={t('Dabei seit')}
          sort={heads.sortBy('joined')}
          className={COLUMNS.since}
        />
      </ListHeader>
      {entries.length === 0 ? (
        <NoColumnHits />
      ) : (
        <GridList
          aria-label={t('Kontakte')}
          onAction={(key) => {
            const entry = entries.find((each) => entryId(each) === key);
            if (entry) onOpen(entry);
          }}
          className={pageRowsClass}
        >
          {entries.map((entry) => {
            const person = isPerson(entry) ? entry : null;
            const name = nameOf(entry);
            const email = isPerson(entry) ? entry.email : entry.address;
            return (
              <GridListItem
                key={entryId(entry)}
                id={entryId(entry)}
                textValue={name}
                className={cn(pageRowClass, 'flex gap-3')}
              >
                <span className={COLUMNS.name}>
                  <span className={rowMarkClass}>
                    {isPerson(entry) ? (
                      <PersonFace person={authorOf(entry)} size="sm" workspaceId={workspaceId} />
                    ) : (
                      <UserAvatar author={mailAuthor(entry, [])} />
                    )}
                  </span>
                  <span title={name} className="truncate text-sm font-medium text-foreground">
                    {name}
                    {person?.userId === myId && (
                      <span className="font-normal text-muted-foreground"> {t('(du)')}</span>
                    )}
                  </span>
                </span>
                <span className={COLUMNS.email}>
                  {/* Guests see it masked: nothing to write to. */}
                  {email.includes('…') ? (
                    <span className="truncate">{email}</span>
                  ) : (
                    <RowLink href={`mailto:${email}`}>{email}</RowLink>
                  )}
                </span>
                <span className={COLUMNS.areas}>
                  {person && <AreasCell areas={person.areas} />}
                </span>
                <span className={COLUMNS.phone}>
                  {entry.phone && <RowLink href={telHref(entry.phone)}>{entry.phone}</RowLink>}
                </span>
                <span className={COLUMNS.birthday}>
                  {person?.birthday && <BirthdayText birthday={person.birthday} />}
                </span>
                <span className={COLUMNS.since}>
                  {person && (
                    <span className="truncate">{longDay.format(new Date(person.joinedAt))}</span>
                  )}
                </span>
              </GridListItem>
            );
          })}
        </GridList>
      )}
    </div>
  );
}
