import type { MailContact } from '@slider/shared';
import { PictureTile, TILE_CAPTION, TileName } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { UserAvatar } from '@/components/user-avatar';
import { mailAuthor } from '../lib/mail';
import { nameOf } from '../lib/people';
import { telHref } from '../lib/person';
import { RowLink, type PeopleHeads } from './PeopleViews';
import { Portrait } from './PersonProfile';
import { t } from '@/lib/i18n';

/** „Kontakte“ › „Extern“: one's own contacts as tiles and as a list, as the workspace's people. */

/** As a person's tile (`PersonTile`). */
export function ContactTile({ contact, index }: { contact: MailContact; index: number }) {
  const name = nameOf(contact);
  return (
    <PictureTile
      item={{ props: { id: contact.id, textValue: name } }}
      index={index}
      picture={<Portrait person={mailAuthor(contact, [])} />}
      caption={
        <div className={TILE_CAPTION}>
          <TileName name={name} />
        </div>
      }
    />
  );
}

const COLUMNS = {
  name: 'flex w-56 min-w-0 items-center gap-3 @max-xl:w-auto @max-xl:flex-1',
  email: 'flex min-w-0 flex-1 items-center text-sm text-muted-foreground @max-xl:hidden',
  company: 'flex w-56 min-w-0 items-center text-sm text-muted-foreground @max-3xl:hidden',
  phone: 'flex w-36 shrink-0 items-center justify-end text-sm text-muted-foreground @max-lg:w-auto',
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
          label={t('Name')}
          search={column('name')}
          sort={heads.sortBy('name')}
          afterMark
          className={COLUMNS.name}
        />
        <ColumnLabel label={t('E-Mail')} search={column('email')} className={COLUMNS.email} />
        <ColumnLabel label={t('Firma')} search={column('company')} className={COLUMNS.company} />
        <ColumnLabel
          label={t('Telefon')}
          search={column('phone')}
          className={cn(COLUMNS.phone, '@max-lg:hidden')}
        />
      </ListHeader>
      {contacts.length === 0 ? (
        <NoColumnHits />
      ) : (
        <GridList
          aria-label={t('Externe Kontakte')}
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
