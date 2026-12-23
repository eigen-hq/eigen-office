import type { AccountAuthor } from '@slider/shared';
import type { UserRow } from './db/schema';

/** `robert@firma.de` → `r…t@firma.de`: enough to recognise, not enough to harvest. */
export function maskEmail(email: string): string {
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
