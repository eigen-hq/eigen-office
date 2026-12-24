import type { MailContact } from '@slider/shared';
import { TILE_CAPTION, TILE_LAYOUT, TILE_PICTURE, TILE_WORDS } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { InlineButton } from '@/components/ui/link';
import { UserAvatar } from '@/components/user-avatar';
import { mailAuthor } from '../lib/mail';
import { nameOf } from '../lib/people';
import { telHref } from '../lib/person';
import { RowLink, type PeopleHeads } from './PeopleViews';
import { Portrait } from './PersonProfile';

/** „Kontakte“ › „Von außen“: one's own contacts as tiles and as a list, as the workspace's people. */

/** The name as the tile's button: the whole of it opens (`after:inset-0`). */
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

const COLUMNS = {
  name: 'flex w-56 min-w-0 items-center gap-3 @max-xl:w-auto @max-xl:flex-1',
  email: 'flex min-w-0 flex-1 items-center text-sm text-muted-foreground @max-xl:hidden',
  company: 'flex w-56 min-w-0 items-center text-sm text-muted-foreground @max-3xl:hidden',
  phone: 'flex w-36 shrink-0 items-center text-sm text-muted-foreground @max-lg:w-auto',
} as const;

/** As a list: rows as the people's (`PeopleList`). */
export function ContactList({
  contacts,
  heads,
  onOpen,
}: {
  contacts: readonly MailContact[];
  heads: PeopleHeads;
  onOpen: (contact: MailContact) => void;
}) {
  const { column } = heads.search;
  return (
    <div className="@container">
      <ListHeader className="flex gap-3">
        <ColumnLabel
          label="Name"
          search={column('name')}
          sort={heads.sortBy('name')}
          afterMark
          className={COLUMNS.name}
        />
        <ColumnLabel label="E-Mail" search={column('email')} className={COLUMNS.email} />
        <ColumnLabel label="Firma" search={column('company')} className={COLUMNS.company} />
        <ColumnLabel
          label="Telefon"
          search={column('phone')}
          className={cn(COLUMNS.phone, '@max-lg:hidden')}
        />
      </ListHeader>
      {contacts.length === 0 ? (
        <NoColumnHits />
      ) : (
        <GridList
          aria-label="Kontakte von außen"
          onAction={(key) => {
            const contact = contacts.find((each) => each.id === key);
            if (contact) onOpen(contact);
          }}
          className={pageRowsClass}
        >
          {contacts.map((contact) => (
            <GridListItem
              key={contact.id}
              id={contact.id}
              textValue={nameOf(contact)}
              className={cn(pageRowClass, 'flex gap-3')}
            >
              <span className={COLUMNS.name}>
                <span className={rowMarkClass}>
                  <UserAvatar author={mailAuthor(contact, [])} />
                </span>
                <span
                  title={nameOf(contact)}
                  className="truncate text-sm font-medium text-foreground"
                >
                  {nameOf(contact)}
                </span>
              </span>
              <span className={COLUMNS.email}>
                <RowLink href={`mailto:${contact.address}`}>{contact.address}</RowLink>
              </span>
              <span className={COLUMNS.company}>
                <span className="truncate">{contact.company}</span>
              </span>
              <span className={COLUMNS.phone}>
                {contact.phone && <RowLink href={telHref(contact.phone)}>{contact.phone}</RowLink>}
              </span>
            </GridListItem>
          ))}
        </GridList>
      )}
    </div>
  );
}
