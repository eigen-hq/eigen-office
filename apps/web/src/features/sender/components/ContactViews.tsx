import type { MailContact } from '@slider/shared';
import { TILE_CAPTION, TILE_LAYOUT, TILE_PICTURE, TILE_WORDS } from '@/features/cloud';
import { cn } from '@/lib/utils';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { InlineButton, Link } from '@/components/ui/link';
import { UserAvatar } from '@/components/user-avatar';
import { mailAuthor } from '../lib/mail';
import { telHref } from '../lib/person';
import { Portrait } from './PersonProfile';

/** „Kontakte“ › „Von außen“: one's own contacts as tiles and as a list, as the workspace's people. */

const nameOf = (contact: MailContact) => contact.name || contact.address;

/** The name as the row's or tile's button: the whole of it opens (`after:inset-0`). */
function OpenName({
  contact,
  onOpen,
  className,
}: {
  contact: MailContact;
  onOpen: () => void;
  className?: string;
}) {
  return (
    <InlineButton
      onPress={onOpen}
      title={`Kontakt ${nameOf(contact)}`}
      className={cn(
        'truncate text-left outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-ring/50',
        className,
      )}
    >
      {nameOf(contact)}
    </InlineButton>
  );
}

export function ContactTile({ contact, onOpen }: { contact: MailContact; onOpen: () => void }) {
  // As a person's tile (`PersonTile`): the picture over the width, name, then firm or address.
  return (
    <li className={cn('group', TILE_LAYOUT)}>
      <Portrait person={mailAuthor(contact, [])} className={cn('aspect-auto', TILE_PICTURE)} />
      <div className={TILE_CAPTION}>
        <div className={TILE_WORDS}>
          <OpenName
            contact={contact}
            onOpen={onOpen}
            className="text-sm font-medium text-foreground"
          />
          <p className="truncate text-xs text-muted-foreground">
            {contact.company || contact.address}
          </p>
        </div>
      </div>
    </li>
  );
}

const COLUMN = {
  name: 'w-[40%]',
  company: 'w-[35%] max-sm:hidden',
  phone: 'w-[25%]',
} as const;

/** As a list: React Aria's Table in shadcn's look, as the people's (`PeopleList`). */
export function ContactList({
  contacts,
  onOpen,
}: {
  contacts: MailContact[];
  onOpen: (contact: MailContact) => void;
}) {
  return (
    <div className="pb-6">
      <Table aria-label="Kontakte von außen" className="table-fixed">
        <TableHeader>
          <TableHead isRowHeader className={COLUMN.name}>
            Name
          </TableHead>
          <TableHead className={COLUMN.company}>Firma</TableHead>
          <TableHead className={COLUMN.phone}>Telefon</TableHead>
        </TableHeader>
        <TableBody items={contacts} dependencies={[onOpen]}>
          {(contact) => (
            <TableRow id={contact.id} className="relative">
              <TableCell className={cn(COLUMN.name, 'whitespace-normal')}>
                <span className="flex min-w-0 items-center gap-3">
                  <UserAvatar author={mailAuthor(contact, [])} size="default" />
                  <span className="flex min-w-0 flex-col">
                    <OpenName contact={contact} onOpen={() => onOpen(contact)} />
                    <span className="relative z-10 truncate">
                      <Link href={`mailto:${contact.address}`}>{contact.address}</Link>
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className={cn(COLUMN.company, 'truncate')}>{contact.company}</TableCell>
              <TableCell className={cn(COLUMN.phone, 'relative z-10 truncate')}>
                {contact.phone && <Link href={telHref(contact.phone)}>{contact.phone}</Link>}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
