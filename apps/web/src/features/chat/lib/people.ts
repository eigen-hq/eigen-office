import type { AccountAuthor, MailContact, WorkspacePerson } from '@slider/shared';

/** „Geburtstag bald“: today or within so many days. */
export const BIRTHDAY_DAYS = 30;

/** A person of „Kontakte“ as an author, for `Avatar` and `Portrait`. */
export const authorOf = (person: WorkspacePerson): AccountAuthor => ({
  id: person.userId,
  name: person.name,
  type: 'owner',
  color: person.color,
});

/** Who „Kontakte“ lists: „Intern“ the workspace's people, „Extern“ one's own contacts, „Alle“ both. */
export type Entry = WorkspacePerson | MailContact;
export const isPerson = (entry: Entry): entry is WorkspacePerson => 'userId' in entry;
export const entryId = (entry: Entry) => (isPerson(entry) ? entry.userId : entry.id);

/** By name, a contact without one by address. */
export const nameOf = (entry: Entry) =>
  isPerson(entry) ? entry.name : entry.name || entry.address;

/** What „Kontakte“ is ordered by: a list's head, or over tiles the select. */
export const PEOPLE_SORTS = ['name', 'joined', 'birthday'] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number];

/** The columns of „Kontakte“ one can search in, by their head: empty, none. */
export const NO_PEOPLE_COLUMNS = { name: '', email: '', areas: '', company: '', phone: '' };
export type PeopleColumn = keyof typeof NO_PEOPLE_COLUMNS;
