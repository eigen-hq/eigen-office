import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { searchFold, type WorkspacePerson } from '@slider/shared';
import { useMailContacts, useOpenChatDirect, useWorkspacePeople } from '@/lib/api';
import { CLOUD_PROFILE_PARAM } from '@/lib/routes';
import { openSettings } from '@/lib/settings-panel';
import { useViewChoice } from '@/lib/view-choice';
import { Empty, TILE_GRID, TILES_HEAD_ROOM } from '@/features/cloud';
import { ROLE_LABELS, ViewSearch, ViewToolbar } from '@/features/workspaces';
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useChatOrNull } from '../hooks/useChat';
import { BIRTHDAY_DAYS } from '../lib/people';
import { birthdayText, daysToBirthday, longDay } from '../lib/person';
import { PeopleList, PersonTile } from './PeopleViews';
import { ContactList, ContactTile } from './ContactViews';
import { useOpenProfile } from './ProfilePanel';
import {
  AddressBookIcon,
  CalendarBlankIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
} from '@phosphor-icons/react';

type Filter = 'all' | 'new' | 'birthday' | 'outside';
type Sort = 'name' | 'joined' | 'birthday';

const VIEWS = ['grid', 'list'] as const;
/** „Neu dabei“: in the workspace for at most so many days. */
const NEW_DAYS = 90;
const DAY = 86_400_000;

const SORTS: { value: Sort; label: string }[] = [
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

/**
 * „Kontakte“ – everyone of the workspace, in the chats (a place of its side bar, on at first) and in
 * Cloud (off at first, „Anpassen“): as tiles with their picture or as a list, found by name,
 * mail, phone (its digits), area, title, role or birthday; narrowed to newcomers, coming
 * birthdays or one area; by name, by who came last or by the next birthday. What one sees of
 * each is the server's (`workspacePeople`: guests no phone, birthday, whole address). A click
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
  const [filter, setFilter] = useState<Filter>('all');
  const [area, setArea] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [words, setWords] = useState('');
  const [view, setView] = useViewChoice('slider.contacts.view', VIEWS, 'grid');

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
    !area || person.areas.some((each) => each.id === area);
  const narrowed = everyone.filter(inArea).filter(found);
  const people = narrowed
    .filter((person) =>
      filter === 'new' ? isNew(person) : filter === 'birthday' ? birthdaySoon(person) : true,
    )
    .sort((a, b) => {
      if (sort === 'joined') return b.joinedAt.localeCompare(a.joinedAt);
      if (sort === 'birthday') {
        const next = (person: WorkspacePerson) =>
          person.birthday ? daysToBirthday(person.birthday) : Infinity;
        const by = next(a) - next(b);
        if (by !== 0 && !Number.isNaN(by)) return by;
      }
      return a.name.localeCompare(b.name, 'de');
    });

  const contacts = (contactsQuery.data ?? []).filter(
    (contact) =>
      !wanted ||
      searchFold([contact.name, contact.address, contact.company, contact.note].join(' ')).includes(
        wanted,
      ) ||
      (wantedDigits.length >= 3 && digits(contact.phone).includes(wantedDigits)),
  );
  const outside = filter === 'outside';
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
    { value: 'outside', label: 'Von außen', icon: AddressBookIcon, count: contacts.length },
  ];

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
    <ViewToolbar
      filter={
        <SegmentedControl
          label="Kontakte filtern"
          segments={segments}
          value={filter}
          onChange={setFilter}
        />
      }
      action={
        areas.length > 0 && !outside ? (
          <Select aria-label="Bereich" value={area} onChange={(key) => setArea(key as typeof area)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem id="">Alle Bereiche</SelectItem>
                {areas.map((each) => (
                  <SelectItem key={each.id} id={each.id}>
                    {each.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : undefined
      }
      search={
        <ViewSearch
          label="Kontakte durchsuchen"
          value={words}
          onChange={setWords}
          count={wanted ? (shownCount === 1 ? '1 Person' : `${shownCount} Personen`) : undefined}
        />
      }
      sort={
        // „Von außen“: by name only.
        outside ? undefined : (
          <Select
            aria-label="Sortieren nach"
            value={sort}
            onChange={(key) => setSort(key as typeof sort)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SORTS.map((option) => (
                  <SelectItem key={option.value} id={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )
      }
      view={view}
      onViewChange={setView}
    />
  );

  const body: ReactNode = outside ? (
    contactsQuery.isPending ? (
      <div className="flex-1" aria-busy />
    ) : contactsQuery.isError ? (
      <Empty
        icon={AddressBookIcon}
        title="Kontakte konnten nicht geladen werden"
        message={contactsQuery.error.message}
      />
    ) : contacts.length === 0 ? (
      <Empty
        icon={AddressBookIcon}
        title={wanted ? 'Niemand gefunden' : 'Noch keine Kontakte von außen'}
        message={
          wanted
            ? `Niemand passt zu „${words.trim()}“.`
            : 'An einer Mail: auf den Namen einer Person, dann „Als Kontakt speichern“.'
        }
      />
    ) : view === 'grid' ? (
      <ul aria-label="Kontakte von außen" className={`${TILE_GRID} pb-6 ${TILES_HEAD_ROOM}`}>
        {contacts.map((contact) => (
          <ContactTile
            key={contact.id}
            contact={contact}
            onOpen={() => openProfile('contact', contact.id)}
          />
        ))}
      </ul>
    ) : (
      <ContactList contacts={contacts} onOpen={(contact) => openProfile('contact', contact.id)} />
    )
  ) : query.isPending ? (
    <div className="flex-1" aria-busy />
  ) : query.isError ? (
    <Empty
      icon={UserIcon}
      title="Kontakte konnten nicht geladen werden"
      message={query.error.message}
    />
  ) : people.length === 0 ? (
    <Empty
      icon={UserIcon}
      title={wanted ? 'Niemand gefunden' : 'Niemand hier'}
      message={
        wanted
          ? `Niemand passt zu „${words.trim()}“.`
          : filter === 'new'
            ? `Niemand ist seit weniger als ${NEW_DAYS} Tagen dabei.`
            : filter === 'birthday'
              ? `Niemand hat in den nächsten ${BIRTHDAY_DAYS} Tagen Geburtstag.`
              : 'Wer in den Workspace kommt, steht hier.'
      }
    />
  ) : view === 'grid' ? (
    <ul
      aria-label="Kontakte"
      // Not a list: as tiles on „Dateien“, the first row left free.
      className={`${TILE_GRID} pb-6 ${TILES_HEAD_ROOM}`}
    >
      {people.map((person) => (
        <PersonTile
          key={person.userId}
          person={person}
          me={person.userId === myId}
          opens={!!chatUi || person.userId === myId}
          onOpen={() => open(person)}
        />
      ))}
    </ul>
  ) : (
    <PeopleList
      people={people}
      myId={myId}
      workspaceId={workspaceId}
      opens={!!chatUi}
      onOpen={open}
    />
  );

  /** Which filter's tab shows, and of its people as tiles or rows (`TabSlide`). */
  const tab = {
    of: 'kontakte',
    at: [segments.findIndex((each) => each.value === filter), VIEWS.indexOf(view)],
  };

  return { toolbar, body, tab };
}
