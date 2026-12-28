import type { AccountAuthor } from '@slider/shared';
import type { UserRow } from './db/schema';

/** `robert@firma.de` → `r…t@firma.de`: enough to recognise, not enough to harvest. */
/** What stands for the address of a removed account: its own is free for whoever gets it next. */
const RELEASED = '@removed.invalid';
export const releasedEmail = (userId: string) => `${userId}${RELEASED}`;
/** An account's address as people see it; none for a removed one. */
export const shownEmail = (email: string) => (email.endsWith(RELEASED) ? '' : email);

export function maskEmail(email: string): string {
  if (!shownEmail(email)) return '';
  const [local = '', domain = ''] = email.split('@');
  const masked = local.length <= 2 ? `${local[0] ?? ''}…` : `${local[0]}…${local.at(-1)}`;
  return `${masked}@${domain}`;
}

export const ownerAuthor = (user: UserRow): AccountAuthor => ({
  id: user.id,
  name: user.name,
  type: 'owner',
  color: user.color,
});
