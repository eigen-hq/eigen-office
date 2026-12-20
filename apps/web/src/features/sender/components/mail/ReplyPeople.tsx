import { useId, useState } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { PlusIcon } from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import type { MailRecipients } from '@/lib/api';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';
import { useSender } from '../../hooks/useSender';
import { mailAuthor } from '../../lib/mail';
import { AddressField } from './AddressField';
import { RECIPIENT_KINDS, RecipientSign } from './MailPeople';

/** shadcn's focus ring, as its button's. */
const FOCUS = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

/**
 * Whom a mail shown as a chat is answered to, in its field's row (the user, 2026-12-20): An, Cc
 * and Bcc side by side, each its people as small pictures – one pressed takes them off – and a
 * picture with a plus: pressed, a field where it stood to type a name or an address, the people
 * one wrote with offered above it, the best at the foot and picked; Enter takes it, or the address
 * as typed.
 */
export function ReplyPeople({
  recipients,
  onChange,
  names,
  book,
  onBook,
}: {
  recipients: MailRecipients;
  onChange: (recipients: MailRecipients) => void;
  /** Known names by address (lower case). */
  names: ReadonlyMap<string, string>;
  /** Whom one wrote with (`useMailAddressBook`), offered as one types. */
  book?: readonly MailPerson[];
  /** The address book is wanted (a field opened). */
  onBook: () => void;
}) {
  const ui = useSender();
  const [adding, setAdding] = useState<keyof MailRecipients | null>(null);
  const fieldId = useId();
  const personOf = (address: string) =>
    mailAuthor(
      {
        address,
        name:
          names.get(address.toLowerCase()) ||
          book?.find((one) => one.address.toLowerCase() === address.toLowerCase())?.name ||
          '',
      },
      ui.home?.people ?? [],
    );
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 text-xs text-muted-foreground">
      {RECIPIENT_KINDS.map((kind) => {
        const { key, label } = kind;
        const addresses = recipients[key];
        const set = (next: string[]) => onChange({ ...recipients, [key]: next });
        return (
          <span
            key={key}
            className={cn('flex items-center gap-1.5', adding === key && 'min-w-0 flex-1')}
          >
            {/* Each kind its sign, as on the mails (the user, 2026-12-21). */}
            <RecipientSign kind={kind} />
            <AvatarGroup className="items-center">
              {addresses.map((address) => {
                const person = personOf(address);
                return (
                  <TooltipTrigger key={address}>
                    <ButtonPrimitive
                      aria-label={`${person.name} entfernen`}
                      onPress={() => set(addresses.filter((one) => one !== address))}
                      className={cn('flex', SQUARE_AVATAR, FOCUS)}
                    >
                      <UserAvatar
                        author={person}
                        size="sm"
                        nativeTitle={false}
                        className="ring-2 ring-background dark:ring-transparent"
                      />
                    </ButtonPrimitive>
                    <Tooltip>{`${person.name} entfernen`}</Tooltip>
                  </TooltipTrigger>
                );
              })}
              {adding !== key && (
                <TooltipTrigger>
                  <ButtonPrimitive
                    aria-label={`Zu ${label} hinzufügen`}
                    onPress={() => {
                      onBook();
                      setAdding(key);
                    }}
                    className={cn('flex', SQUARE_AVATAR, FOCUS)}
                  >
                    <Avatar
                      size="sm"
                      className={cn('ring-2 ring-background dark:ring-transparent', SQUARE_AVATAR)}
                    >
                      <AvatarFallback>
                        <PlusIcon />
                      </AvatarFallback>
                    </Avatar>
                  </ButtonPrimitive>
                  <Tooltip>{`Zu ${label} hinzufügen`}</Tooltip>
                </TooltipTrigger>
              )}
            </AvatarGroup>
            {adding === key && (
              <AddressField
                id={fieldId}
                label={`Zu ${label} hinzufügen`}
                placeholder="Name oder Adresse"
                value={addresses}
                onChange={set}
                names={names}
                book={book}
                autoFocus
                chipless
                listAbove
                onLeave={() => setAdding(null)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setAdding(null);
                }}
                // Typed into where it stands, no field's frame (as the reply's draft).
                className="border-0 px-0 focus-within:ring-0 dark:bg-transparent"
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
