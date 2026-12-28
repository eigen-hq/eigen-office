import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type MailContact, type WorkspacePerson } from '@slider/shared';
import { useMailContacts, useOpenChatDirect, useWorkspacePeople } from '@/lib/api';
import { CLOUD_PROFILE_PARAM } from '@/lib/routes';
import { openSettings } from '@/lib/settings-panel';
import { useViewChoice } from '@/lib/view-choice';
import {
  Empty,
  FileBrowserSkeleton,
  ListToolbar,
  LoadFailed,
  SORT_TURNS,
  TILE_GRID,
  useAreaChoices,
  useStoredChoice,
} from '@/features/cloud';
import { ROLE_LABELS, ViewSearch } from '@/features/workspaces';
import { useColumnSearch } from '@/hooks/use-column-search';
import { DAY } from '@/lib/format';
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import { GridList } from '@/components/ui/grid-list';
import { useChatOrNull } from '../hooks/useChat';
import {
  BIRTHDAY_DAYS,
  entryId,
  isPerson,
  nameOf,
  NO_PEOPLE_COLUMNS,
  PEOPLE_SORTS,
  type Entry,
  type PeopleColumn,
  type PeopleSort,
} from '../lib/people';
import { birthdayText, daysToBirthday, longDay } from '../lib/person';
import { PeopleList, PersonTile, type PeopleHeads } from './PeopleViews';
import { ContactList, ContactTile } from './ContactViews';
import { useOpenProfile } from './ProfilePanel';
import {
  AddressBookIcon,
  AddressBookTabsIcon,
  BuildingsIcon,
  CalendarBlankIcon,
  MagnifyingGlassIcon,
  UserPlusIcon,
  UsersFourIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

type Filter = 'all' | 'new' | 'birthday' | 'internal' | 'external';

const VIEWS = ['list', 'tiles'] as const;
/** The area filter's first choice. */
const ALL_AREAS = 'all';
/** „Neu“: in the workspace for at most so many days. */
const NEW_DAYS = 90;

const SORTS: { value: PeopleSort; label: string }[] = [
  { value: 'name', label: t('Name') },
  { value: 'joined', label: t('Neueste zuerst') },
  { value: 'birthday', label: t('Geburtstag') },
];

/** What a person is found by: name, mail, role, areas and titles, birthday, since when. */
const textOf = (person: WorkspacePerson) =>
  searchFold(
    [
      person.name,
      person.email,
      ROLE_LABELS[person.role],
      ...person.areas.flatMap((area) => [area.name, area.title ?? '']),
      person.birthday ? birthdayText(person.birthday) : '',
      longDay.format(new Date(person.joinedAt)),
    ].join(' '),
  );

const digits = (text: string) => text.replace(/\D/g, '');
/** A number as written and as typed without its blanks. */
const phoneText = (phone: string | null) => (phone ? `${phone} ${digits(phone)}` : '');

/** What a row says in a column searched in. */
function personCell(person: WorkspacePerson, column: PeopleColumn): string {
  if (column === 'name') return person.name;
  if (column === 'email') return person.email;
  if (column === 'phone') return phoneText(person.phone);
  if (column === 'areas')
    return person.areas.map((area) => `${area.name} ${area.title ?? ''}`).join(' ');
  return '';
}

function contactCell(contact: MailContact, column: PeopleColumn): string {
  if (column === 'name') return nameOf(contact);
  if (column === 'email') return contact.address;
  if (column === 'phone') return phoneText(contact.phone);
  return column === 'company' ? contact.company : '';
}

const cellOf = (entry: Entry, column: PeopleColumn) =>
  isPerson(entry) ? personCell(entry, column) : contactCell(entry, column);

/**
 * „Kontakte“ – everyone of the workspace („Intern“) and one's own contacts („Extern“), a place of
 * Cloud's side bar (`ContactsPage`): as tiles with their picture or as a list, found by name, mail,
 * phone (its digits), area, title, role or birthday; narrowed to newcomers, coming
 * birthdays or one area; by name, by who came last or by the next birthday. Laid out as „Dateien“
 * (`ListToolbar`, rows under heads that sort and search, tiles). What one sees of each is the server's (`workspacePeople`: guests no phone, birthday, whole address). A click
 * opens the chat with them, their profile beside it (`ProfilePanel`) – oneself: the account.
 * Returns the toolbar and the people, for the page to place.
 */
export function usePeopleDirectory(workspaceId: string, myId: string) {
  const chatUi = useChatOrNull();
  const navigate = useNavigate();
  const openDirect = useOpenChatDirect(workspaceId);
  const query = useWorkspacePeople(workspaceId);
  const everyone = query.data ?? [];
  // One's own contacts – people outside, kept from a mail („Als Kontakt speichern“).
  const contactsQuery = useMailContacts(workspaceId);
  const openProfile = useOpenProfile();
  const areaChoices = useAreaChoices();
  const [filter, setFilter] = useState<Filter>('all');
  const [area, setArea] = useState(ALL_AREAS);
  const [sort, setSort] = useStoredChoice('slider.contacts.sort', PEOPLE_SORTS, 'name');
  const [turn, setTurn] = useStoredChoice('slider.contacts.sort-turn', SORT_TURNS, 'as-is');
  const [words, setWords] = useState('');
  const [view, setView] = useViewChoice('slider.contacts.view', VIEWS, 'tiles');
  const tiles = view === 'tiles';
  const external = filter === 'external';
  const columnSearch = useColumnSearch(NO_PEOPLE_COLUMNS, external ? 'external' : 'people');

  const [now] = useState(() => Date.now());
  const isNew = (person: WorkspacePerson) =>
    now - new Date(person.joinedAt).getTime() <= NEW_DAYS * DAY;
  const birthdaySoon = (person: WorkspacePerson) =>
    !!person.birthday && daysToBirthday(person.birthday) <= BIRTHDAY_DAYS;
  const wanted = searchFold(words.trim());
  const wantedDigits = digits(words);
  const found = (person: WorkspacePerson) =>
    !wanted ||
    textOf(person).includes(wanted) ||
    (wantedDigits.length >= 3 && !!person.phone && digits(person.phone).includes(wantedDigits));

  const areas = [
    ...new Map(everyone.flatMap((person) => person.areas).map((each) => [each.id, each])).values(),
  ];
  const inArea = (person: WorkspacePerson) =>
    area === ALL_AREAS || person.areas.some((each) => each.id === area);
  const narrowed = everyone.filter(inArea).filter(found);
  const foundContacts = (contactsQuery.data ?? []).filter(
    (contact) =>
      !wanted ||
      searchFold([contact.name, contact.address, contact.company, contact.note].join(' ')).includes(
        wanted,
      ) ||
      (wantedDigits.length >= 3 && digits(contact.phone).includes(wantedDigits)),
  );
  // Contacts are in no area.
  const all: Entry[] = area === ALL_AREAS ? [...narrowed, ...foundContacts] : narrowed;
  const filtered: Entry[] = {
    all,
    new: narrowed.filter(isNew),
    birthday: narrowed.filter(birthdaySoon),
    internal: narrowed,
    external: foundContacts,
  }[filter];

  // „Extern“ knows neither birthday nor since when: by name.
  const order = external ? 'name' : sort;
  const way = turn === 'reversed' && order === sort ? -1 : 1;
  const sorted = filtered.toSorted((a, b) => {
    if (order !== 'name') {
      const key = order === 'joined' ? 'joinedAt' : 'birthday';
      const ofA = isPerson(a) ? a[key] : null;
      const ofB = isPerson(b) ? b[key] : null;
      // Without one: last, either way round.
      if (!ofA !== !ofB) return ofA ? -1 : 1;
      if (ofA && ofB) {
        const by =
          order === 'joined' ? ofB.localeCompare(ofA) : daysToBirthday(ofA) - daysToBirthday(ofB);
        if (by !== 0) return way * by;
      }
    }
    return (order === 'name' ? way : 1) * nameOf(a).localeCompare(nameOf(b), 'de');
  });
  const entries = tiles ? sorted : columnSearch.within(sorted, cellOf);

  const segments: Segment<Filter>[] = [
    { value: 'all', label: t('Alle'), icon: UsersIcon, count: all.length },
    {
      value: 'new',
      label: t('Neu'),
      icon: UserPlusIcon,
      count: narrowed.filter(isNew).length,
    },
    {
      value: 'birthday',
      label: t('Geburtstag bald'),
      icon: CalendarBlankIcon,
      count: narrowed.filter(birthdaySoon).length,
    },
    { value: 'internal', label: t('Intern'), icon: BuildingsIcon, count: narrowed.length },
    { value: 'external', label: t('Extern'), icon: AddressBookIcon, count: foundContacts.length },
  ];

  const heads: PeopleHeads = {
    // A column's button sorts by it, pressed again the other way round.
    sortBy: (by) => ({
      on: order === by,
      reversed: way === -1,
      onSort: () => {
        setTurn(by === order && way === 1 ? 'reversed' : 'as-is');
        setSort(by);
      },
    }),
    search: columnSearch,
  };

  const open = (person: Entry) => {
    if (!isPerson(person)) return openProfile('contact', person.id);
    if (person.userId === myId) return openSettings('profil');
    if (!chatUi) return;
    // Their chat, their profile beside it (`ProfilePanel`).
    const go = (path: string) =>
      void navigate(`${path}?${CLOUD_PROFILE_PARAM}=person:${person.userId}`);
    const known = chatUi.home?.direct.find((each) => each.person?.id === person.userId);
    if (known) return go(chatUi.pathOf(known));
    if (openDirect.isPending) return;
    openDirect.mutate(person.userId, {
      onSuccess: (channel) => go(chatUi.pathOf(channel)),
      onError: (error) => chatUi.notify(error.message, 'danger'),
    });
  };

  const toolbar = (
    <ListToolbar
      lead={
        <SegmentedControl
          label={t('Kontakte filtern')}
          segments={segments}
          value={filter}
          onChange={setFilter}
        />
      }
      search={
        <ViewSearch
          label={t('Kontakte durchsuchen')}
          value={words}
          onChange={setWords}
          count={
            wanted
              ? entries.length === 1
                ? t('1 Person')
                : t('{{entries}} Personen', { entries: entries.length })
              : undefined
          }
          fill
        />
      }
      {...(areas.length > 0 &&
        !external && {
          filter: area,
          filters: [
            { value: ALL_AREAS, label: t('Alle Bereiche'), icon: UsersFourIcon },
            ...areaChoices(({ id }) => areas.some((each) => each.id === id)).map(
              ({ key, ...choice }) => ({ value: key, ...choice }),
            ),
          ],
          filterLabel: t('Bereich'),
          onFilterChange: setArea,
        })}
      // As rows, the heads over them sort instead; „Extern“ by name only.
      {...(tiles &&
        !external && {
          sort,
          sorts: SORTS,
          onSortChange: (next: PeopleSort) => {
            setTurn('as-is');
            setSort(next);
          },
        })}
      view={view}
      onViewChange={(next) => setView(next === 'tiles' ? 'tiles' : 'list')}
    />
  );

  const shownQuery = external ? contactsQuery : query;
  // Nothing there, or nothing by the page's own search – a column's leaves its heads standing.
  const none = filtered.length === 0;
  // „Alle“ comes whole, not its contacts a moment later.
  const waits = shownQuery.isPending || (filter === 'all' && contactsQuery.isPending);
  const body: ReactNode = waits ? (
    <FileBrowserSkeleton view={view} />
  ) : shownQuery.isLoadingError ? (
    <LoadFailed message={shownQuery.error.message} onRetry={() => void shownQuery.refetch()} />
  ) : none ? (
    // At the height of every empty list there.
    <div className="m-auto in-data-empty-frame:my-0">
      {wanted ? (
        <Empty
          icon={MagnifyingGlassIcon}
          title={t('Keine Treffer für „{{words}}“', { words: words.trim() })}
          message={t('Gesucht wird in allem, was hier über jemanden steht.')}
        />
      ) : external ? (
        <Empty
          icon={AddressBookIcon}
          title={t('Noch keine externen Kontakte')}
          message={t('An einer Mail: auf den Namen einer Person, dann „Als Kontakt speichern“.')}
        />
      ) : (
        <Empty
          icon={AddressBookTabsIcon}
          title={t('Niemand hier')}
          message={
            filter === 'new'
              ? t('Niemand ist seit weniger als {{newDays}} Tagen dabei.', { newDays: NEW_DAYS })
              : filter === 'birthday'
                ? t('Niemand hat in den nächsten {{birthdayDays}} Tagen Geburtstag.', {
                    birthdayDays: BIRTHDAY_DAYS,
                  })
                : t('Wer in den Workspace kommt, steht hier.')
          }
        />
      )}
    </div>
  ) : tiles ? (
    <GridList
      aria-label={t('Kontakte')}
      layout="grid"
      onAction={(key) => {
        const entry = entries.find((each) => entryId(each) === key);
        if (entry) open(entry);
      }}
      className={TILE_GRID}
    >
      {entries.map((entry, index) =>
        isPerson(entry) ? (
          <PersonTile key={entry.userId} person={entry} me={entry.userId === myId} index={index} />
        ) : (
          <ContactTile key={entry.id} contact={entry} index={index} />
        ),
      )}
    </GridList>
  ) : external ? (
    <ContactList
      contacts={entries.filter((entry): entry is MailContact => !isPerson(entry))}
      heads={heads}
      onOpen={open}
    />
  ) : (
    <PeopleList
      entries={entries}
      myId={myId}
      workspaceId={workspaceId}
      heads={heads}
      onOpen={open}
    />
  );

  /** Which filter's tab shows, and of its people as tiles or rows (`TabSlide`). */
  const tab = {
    of: 'kontakte',
    at: [segments.findIndex((each) => each.value === filter), VIEWS.indexOf(view)],
    waits,
  };

  return { toolbar, body, tab };
}
