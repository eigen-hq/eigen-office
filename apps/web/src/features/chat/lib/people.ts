import type { AccountAuthor, WorkspacePerson } from '@slider/shared';

/** „Geburtstag bald“: today or within so many days. */
export const BIRTHDAY_DAYS = 30;

/** A person of „Kontakte“ as an author, for `Avatar` and `Portrait`. */
export const authorOf = (person: WorkspacePerson): AccountAuthor => ({
  id: person.userId,
  name: person.name,
  type: 'owner',
  color: person.color,
});
