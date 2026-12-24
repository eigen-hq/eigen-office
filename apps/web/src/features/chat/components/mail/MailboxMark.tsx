import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { initialsOf } from './MailAccounts';

/** A mailbox by its name's letters, as its row under „Postfächer“. */
export function MailboxMark({ label }: { label: string }) {
  return (
    <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
      <AvatarFallback>{initialsOf(label)}</AvatarFallback>
    </Avatar>
  );
}
