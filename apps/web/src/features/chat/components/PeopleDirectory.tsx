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
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import { GridList } from '@/components/ui/grid-list';
import { useChatOrNull } from '../hooks/useChat';
import {
  BIRTHDAY_DAYS,
  nameOf,
  NO_PEOPLE_COLUMNS,
  PEOPLE_SORTS,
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
  CalendarBlankIcon,
  MagnifyingGlassIcon,
  UserPlusIcon,
  UsersFourIcon,
  UsersIcon,
} from '@phosphor-icons/react';

type Filter = 'all' | 'new' | 'birthday' | 'outside';

const VIEWS = ['list', 'tiles'] as const;
/** The area filter's first choice. */
const ALL_AREAS = 'all';
/** „Neu dabei“: in the workspace for at most so many days. */
const NEW_DAYS = 90;
const DAY = 86_400_000;

const SORTS: { value: PeopleSort; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'joined', label: 'Neueste zuerst' },
  { value: 'birthday', label: 'Geburtstag' },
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

/**
 * „Kontakte“ – everyone of the workspace, in the chats (a place of its side bar, on at first) and in
 * Cloud (off at first, „Anpassen“): as tiles with their picture or as a list, found by name,
 * mail, phone (its digits), area, title, role or birthday; narrowed to newcomers, coming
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
  const outside = filter === 'outside';
  const columnSearch = useColumnSearch(NO_PEOPLE_COLUMNS, outside ? 'outside' : 'people');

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
  // „Von außen“ knows neither birthday nor since when: by name.
  const order = outside ? 'name' : sort;
  const way = turn === 'reversed' && order === sort ? -1 : 1;
  const filtered = narrowed
    .filter((person) =>
      filter === 'new' ? isNew(person) : filter === 'birthday' ? birthdaySoon(person) : true,
    )
    .sort((a, b) => {
      if (order === 'joined') return way * b.joinedAt.localeCompare(a.joinedAt);
      if (order === 'birthday' && (a.birthday || b.birthday)) {
        // Without one: last, either way round.
        if (!a.birthday || !b.birthday) return a.birthday ? -1 : 1;
        const by = daysToBirthday(a.birthday) - daysToBirthday(b.birthday);
        if (by !== 0) return way * by;
      }
      return (order === 'name' ? way : 1) * a.name.localeCompare(b.name, 'de');
    });
  const people = tiles ? filtered : columnSearch.within(filtered, personCell);

  const foundContacts = (contactsQuery.data ?? []).filter(
    (contact) =>
      !wanted ||
      searchFold([contact.name, contact.address, contact.company, contact.note].join(' ')).includes(
        wanted,
      ) ||
      (wantedDigits.length >= 3 && digits(contact.phone).includes(wantedDigits)),
  );
  const contacts = (
    tiles ? foundContacts : columnSearch.within(foundContacts, contactCell)
  ).toSorted((a, b) => way * nameOf(a).localeCompare(nameOf(b), 'de'));
  const shownCount = outside ? contacts.length : people.length;

  const segments: Segment<Filter>[] = [
    { value: 'all', label: 'Alle', icon: UsersIcon, count: narrowed.length },
    {
      value: 'new',
      label: 'Neu dabei',
      icon: UserPlusIcon,
      count: narrowed.filter(isNew).length,
    },
    {
      value: 'birthday',
      label: 'Geburtstag bald',
      icon: CalendarBlankIcon,
      count: narrowed.filter(birthdaySoon).length,
    },
    { value: 'outside', label: 'Von außen', icon: AddressBookIcon, count: foundContacts.length },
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

  const open = (person: WorkspacePerson) => {
    if (person.userId === myId) return openSettings('account');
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
          label="Kontakte filtern"
          segments={segments}
          value={filter}
          onChange={setFilter}
        />
      }
      search={
        <ViewSearch
          label="Kontakte durchsuchen"
          value={words}
          onChange={setWords}
          count={wanted ? (shownCount === 1 ? '1 Person' : `${shownCount} Personen`) : undefined}
          fill
        />
      }
      {...(areas.length > 0 &&
        !outside && {
          filter: area,
          filters: [
            { value: ALL_AREAS, label: 'Alle Bereiche', icon: UsersFourIcon },
            ...areaChoices(({ id }) => areas.some((each) => each.id === id)).map(
              ({ key, ...choice }) => ({ value: key, ...choice }),
            ),
          ],
          filterLabel: 'Bereich',
          onFilterChange: setArea,
        })}
      // As rows, the heads over them sort instead; „Von außen“ by name only.
      {...(tiles &&
        !outside && {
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

  const shownQuery = outside ? contactsQuery : query;
  // Nothing there, or nothing by the page's own search – a column's leaves its heads standing.
  const none = outside ? foundContacts.length === 0 : filtered.length === 0;
  const body: ReactNode = shownQuery.isPending ? (
    <FileBrowserSkeleton view={view} />
  ) : shownQuery.isLoadingError ? (
    <LoadFailed message={shownQuery.error.message} onRetry={() => void shownQuery.refetch()} />
  ) : none ? (
    // At the height of every empty list there.
    <div className="m-auto in-data-empty-frame:my-0">
      {wanted ? (
        <Empty
          icon={MagnifyingGlassIcon}
          title={`Keine Treffer für „${words.trim()}“`}
          message="Gesucht wird in allem, was hier über jemanden steht."
        />
      ) : outside ? (
        <Empty
          icon={AddressBookIcon}
          title="Noch keine Kontakte von außen"
          message="An einer Mail: auf den Namen einer Person, dann „Als Kontakt speichern“."
        />
      ) : (
        <Empty
          icon={AddressBookTabsIcon}
          title="Niemand hier"
          message={
            filter === 'new'
              ? `Niemand ist seit weniger als ${NEW_DAYS} Tagen dabei.`
              : filter === 'birthday'
                ? `Niemand hat in den nächsten ${BIRTHDAY_DAYS} Tagen Geburtstag.`
                : 'Wer in den Workspace kommt, steht hier.'
          }
        />
      )}
    </div>
  ) : outside ? (
    tiles ? (
      <GridList
        aria-label="Kontakte von außen"
        layout="grid"
        onAction={(key) => openProfile('contact', String(key))}
        className={TILE_GRID}
      >
        {contacts.map((contact, index) => (
          <ContactTile key={contact.id} contact={contact} index={index} />
        ))}
      </GridList>
    ) : (
      <ContactList
        contacts={contacts}
        heads={heads}
        onOpen={(contact) => openProfile('contact', contact.id)}
      />
    )
  ) : tiles ? (
    <GridList
      aria-label="Kontakte"
      layout="grid"
      onAction={(key) => {
        const person = people.find((each) => each.userId === key);
        if (person) open(person);
      }}
      className={TILE_GRID}
    >
      {people.map((person, index) => (
        <PersonTile key={person.userId} person={person} me={person.userId === myId} index={index} />
      ))}
    </GridList>
  ) : (
    <PeopleList people={people} myId={myId} workspaceId={workspaceId} heads={heads} onOpen={open} />
  );

  /** Which filter's tab shows, and of its people as tiles or rows (`TabSlide`). */
  const tab = {
    of: 'kontakte',
    at: [segments.findIndex((each) => each.value === filter), VIEWS.indexOf(view)],
    waits: shownQuery.isPending,
  };

  return { toolbar, body, tab };
}
