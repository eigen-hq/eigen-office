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

/** A contact from outside by name, else by address. */
export const nameOf = (contact: MailContact) => contact.name || contact.address;

/** What „Kontakte“ is ordered by: a list's head, or over tiles the select. */
export const PEOPLE_SORTS = ['name', 'joined', 'birthday'] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number];

/** The columns of „Kontakte“ and „Von außen“ one can search in, by their head: empty, none. */
export const NO_PEOPLE_COLUMNS = { name: '', email: '', areas: '', company: '', phone: '' };
export type PeopleColumn = keyof typeof NO_PEOPLE_COLUMNS;
