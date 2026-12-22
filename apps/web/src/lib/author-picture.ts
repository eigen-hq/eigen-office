import type { Author } from '@slider/shared';
import { generatedAvatar, generatedInitials } from '@slider/shared/avatars';

/**
 * The picture of someone who chose none: seeded by the name – someone of a mail, not of the
 * workspace (`mailAuthor`: `mail:` and the address), has their initials, as Post's mail view
 * shows them (`MailAvatar`), in its chat and groups alike.
 */
export function authorPicture(author: Pick<Author, 'name'> & { id?: string }): string {
  return author.id?.startsWith('mail:')
    ? generatedInitials(author.name, author.id.slice('mail:'.length))
    : generatedAvatar(author.name);
}
