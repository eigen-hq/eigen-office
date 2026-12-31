import { FIELD_BARE, FIELD_GROUND_RING } from '@/lib/field-ground';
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
import { useMediaQuery } from '@/hooks/use-media-query';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { useChat } from '../../hooks/useChat';
import { knownAs, useKnownPeople } from '../../hooks/useKnownPeople';
import { mailAuthor } from '../../lib/mail';
import { AddressField } from './AddressField';
import { RECIPIENT_KINDS, RecipientSign } from './MailPeople';
import { t } from '@/lib/i18n';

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
  const ui = useChat();
  const known = useKnownPeople();
  // The field's own ground between the pictures (the user, 2026-12-31) – on a phone it is the bar's.
  const ring = useMediaQuery(NARROW_QUERY) ? 'ring-2 ring-popover' : FIELD_GROUND_RING;
  const [adding, setAdding] = useState<keyof MailRecipients | null>(null);
  const fieldId = useId();
  const personOf = (address: string) => {
    const person = knownAs(known, address);
    return mailAuthor(
      {
        address,
        name:
          names.get(address.toLowerCase()) ||
          person?.name ||
          book?.find((one) => one.address.toLowerCase() === address.toLowerCase())?.name ||
          '',
        userId: person?.userId,
      },
      ui.home?.people ?? [],
    );
  };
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
                      aria-label={t('{{name}} entfernen', { name: person.name })}
                      onPress={() => set(addresses.filter((one) => one !== address))}
                      className={cn('flex', SQUARE_AVATAR, FOCUS)}
                    >
                      <UserAvatar author={person} size="sm" className={ring} />
                    </ButtonPrimitive>
                    <Tooltip>{t('{{name}} entfernen', { name: person.name })}</Tooltip>
                  </TooltipTrigger>
                );
              })}
              {adding !== key && (
                <TooltipTrigger>
                  <ButtonPrimitive
                    aria-label={t('Zu {{label}} hinzufügen', { label })}
                    onPress={() => {
                      onBook();
                      setAdding(key);
                    }}
                    className={cn('flex', SQUARE_AVATAR, FOCUS)}
                  >
                    <Avatar size="sm" className={cn(ring, SQUARE_AVATAR)}>
                      <AvatarFallback>
                        <PlusIcon />
                      </AvatarFallback>
                    </Avatar>
                  </ButtonPrimitive>
                  <Tooltip>{t('Zu {{label}} hinzufügen', { label })}</Tooltip>
                </TooltipTrigger>
              )}
            </AvatarGroup>
            {adding === key && (
              <AddressField
                id={fieldId}
                label={t('Zu {{label}} hinzufügen', { label })}
                placeholder={t('Name oder Adresse')}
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
                className={cn(FIELD_BARE, 'px-0 focus-within:ring-0')}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
