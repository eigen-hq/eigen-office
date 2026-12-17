import type { AccountAuthor } from '@slider/shared';
import type { UserRow } from './db/schema';

export const ownerAuthor = (user: UserRow): AccountAuthor => ({
  id: user.id,
  name: user.name,
  type: 'owner',
  color: user.color,
});
