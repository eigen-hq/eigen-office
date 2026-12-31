import { useState, type ReactNode } from 'react';
import {
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  AddressBookIcon,
  ChatCircleIcon,
  CopyIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  UserPlusIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import { useAddMailContact, useMailAccounts } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { AvatarGroup } from '@/components/ui/avatar';
import { UserAvatar } from '@/components/user-avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { rowMarkClass } from '@/lib/page-row';
import { useOpenPerson } from '../../hooks/useOpenPerson';
import { useOpenProfile } from '../ProfilePanel';
import { useChat } from '../../hooks/useChat';
import { knownAs, useKnownPeople } from '../../hooks/useKnownPeople';
import { useWriteMailTo } from '../../hooks/useWriteMailTo';
import { mailAuthor, mailName } from '../../lib/mail';
import { t } from '@/lib/i18n';

type Person = Pick<MailPerson, 'name' | 'address' | 'userId'>;

/**
 * A person on an open mail: shadcn's button (`secondary`, `sm`), seen at rest (the user,
 * 2026-12-19). A click opens what one can do with them (the user, 2026-12-20): write to the
 * address, copy it; a colleague: their chat, their profile beside it.
 */
export function MailPersonChip({
  person,
  plain,
  face,
  tip = face ? undefined : person.address,
}: {
  person: Person;
  /** Plain words in this look, not a button (a mail's sender); a click still opens the menu. */
  plain?: string;
  /** What stands for them instead of the name, e.g. their picture (`MailPeopleAvatars`). */
  face?: ReactNode;
  /**
   * On hover: a name's address. A picture says nothing – its name stands beside it (the user,
   * 2026-12-26); alone, the name (`MailPeopleAvatars`).
   */
  tip?: string;
}) {
  const known = knownAs(useKnownPeople(), person.address);
  // No name on the mail: as „Kontakte“ calls the address – not a sender's, who may be anyone.
  const name = mailName(
    plain === undefined && !person.name?.trim() && known?.name
      ? { ...person, name: known.name }
      : person,
  );
  const actions = usePersonActions(person);
  return (
    <ActionMenu
      label={`${name} | ${person.address}`}
      actions={actions}
      triggerChip={face ?? name}
      triggerTitle={tip}
      triggerVariant="secondary"
      {...(plain !== undefined && { triggerPlain: true, triggerClassName: plain })}
      pickFirst
    />
  );
}

/**
 * The same menu on a person a mail being written goes to (`AddressField`'s chips, the user
 * 2026-12-21): under the chip pressed, at `at`.
 */
export function MailPersonMenu({
  person,
  at,
  onClose,
}: {
  person: Person;
  at: { x: number; y: number };
  onClose: () => void;
}) {
  const actions = usePersonActions(person);
  return (
    <ActionContextMenu
      label={`${mailName(person)} | ${person.address}`}
      actions={actions}
      at={at}
      onClose={onClose}
    />
  );
}

/** What one can do with a person of a mail: write to them, copy the address, their chat, contact. */
function usePersonActions(person: Person): MenuAction[] {
  const ui = useChat();
  const writeMailTo = useWriteMailTo();
  const openPerson = useOpenPerson();
  const openProfile = useOpenProfile();
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  const addContact = useAddMailContact(ui.workspace.id);
  const address = person.address.trim().toLowerCase();
  // In „Kontakte“ already, by the address where the mail does not say who it is (the user,
  // 2026-12-31: then „Als Kontakt speichern“ makes no sense).
  const known = knownAs(useKnownPeople(), address);
  const userId = person.userId ?? known?.userId;
  const colleague =
    userId && userId !== ui.me.id ? ui.home?.people.find((each) => each.id === userId) : undefined;
  const contactId = known?.contactId;
  // One's own contact – open it, or keep them as one (the user, 2026-12-20).
  const contactAction: MenuAction = contactId
    ? {
        label: t('Kontakt öffnen'),
        icon: <AddressBookIcon />,
        onSelect: () => openProfile('contact', contactId),
      }
    : {
        label: t('Als Kontakt speichern'),
        icon: <UserPlusIcon />,
        onSelect: () =>
          addContact.mutate(
            { name: person.name ?? '', address },
            {
              onSuccess: (made) => openProfile('contact', made.id),
              onError: (error) => ui.notify(error.message, 'danger'),
            },
          ),
      };
  const actions: MenuAction[] = [
    {
      label: t('Mail schreiben'),
      icon: <PencilSimpleIcon />,
      onSelect: () => {
        if (!writeMailTo(person.address)) window.location.href = `mailto:${person.address}`;
      },
    },
    {
      label: t('Adresse kopieren'),
      icon: <CopyIcon />,
      onSelect: () =>
        void navigator.clipboard
          .writeText(person.address)
          .catch(() => ui.notify(t('Kopieren fehlgeschlagen'), 'danger')),
    },
    ...(colleague
      ? [
          {
            label: t('Nachricht schreiben'),
            icon: <ChatCircleIcon />,
            divider: true,
            onSelect: () => openPerson(colleague.id),
          },
          // One wording for both: a colleague's profile, one's own contact.
          {
            label: t('Kontakt öffnen'),
            icon: <AddressBookIcon />,
            onSelect: () => openProfile('person', colleague.id),
          },
        ]
      : // Oneself: no contact of one's own (one's id, or one's mailbox's address).
        userId === ui.me.id ||
          mailboxes.some((each) => each.address.trim().toLowerCase() === address)
        ? []
        : [{ ...contactAction, divider: true }]),
  ];
  return actions;
}

interface Group {
  key: string;
  label: string;
  icon: PhosphorIcon;
  people: readonly Person[];
}

/**
 * People of a mail as shadcn's overlapping group of pictures – each one's menu on a click, as on
 * every name (the user, 2026-12-21). The ring as the ground's (`ring-background`; a ground of its
 * own sets it on `[data-slot=avatar]`).
 */
export function MailPeopleAvatars({ people }: { people: readonly Person[] }) {
  const ui = useChat();
  return (
    <AvatarGroup className="items-center">
      {people.map((person) => (
        <MailPersonChip
          key={person.address}
          person={person}
          plain={cn('flex', SQUARE_AVATAR)}
          // Who it is – the name, else the address (the user, 2026-12-21).
          tip={person.name?.trim() || person.address}
          face={
            <UserAvatar
              author={mailAuthor(person, ui.home?.people ?? [])}
              size="sm"
              className="ring-2 ring-background"
            />
          }
        />
      ))}
    </AvatarGroup>
  );
}

/** To whom, Cc and Bcc: each kind's sign, the same wherever people of a mail are shown. */
export const RECIPIENT_KINDS = [
  { key: 'to', label: t('An', { context: 'to' }), icon: AtIcon },
  { key: 'cc', label: t('Cc'), icon: CopyIcon },
  { key: 'bcc', label: t('Bcc'), icon: EyeSlashIcon },
] as const;

/** A kind's sign before its people's pictures (`RECIPIENT_KINDS`), one look and gap everywhere. */
export function RecipientSign({ kind }: { kind: (typeof RECIPIENT_KINDS)[number] }) {
  return <kind.icon role="img" aria-label={kind.label} className="size-4 shrink-0" />;
}

/**
 * Cc, Bcc and to whom on an open mail: side by side on one line, scrolled sideways where it is
 * longer (each line too, parted); more than one of them, the
 * chevron at its right end parts them into a line each and back (the user, 2026-12-19).
 */
export function MailRecipientLines({
  to,
  cc,
  bcc,
}: {
  to: readonly Person[];
  cc: readonly Person[];
  bcc: readonly Person[];
}) {
  const [parted, setParted] = useState(false);
  // As a mail's head: An, then Cc, then Bcc (the user, 2026-12-20).
  const groups: Group[] = RECIPIENT_KINDS.map((kind) => ({
    ...kind,
    people: { to, cc, bcc }[kind.key],
  })).filter((group) => group.people.length > 0);
  if (groups.length === 0) return null;
  const many = groups.length > 1;
  const toggle = many && (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-expanded={parted}
      aria-label={parted ? t('Empfänger zusammenklappen') : t('Empfänger aufklappen')}
      onPress={() => setParted(!parted)}
      className="ml-auto"
    >
      {parted ? <CaretUpIcon /> : <CaretDownIcon />}
    </Button>
  );
  const mark = (group: Group) => (
    <span className={rowMarkClass} role="img" aria-label={group.label} title={group.label}>
      <group.icon className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
  const chips = (group: Group) =>
    group.people.map((person) => <MailPersonChip key={person.address} person={person} />);
  if (!parted || !many)
    return (
      <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-3 overflow-x-auto">
          {groups.map((group) => (
            // Its sign as far from its first pill as a picture from its name (`gap-3`).
            <div key={group.key} className="flex shrink-0 items-center gap-3">
              {mark(group)}
              <div className="flex items-center gap-1">{chips(group)}</div>
            </div>
          ))}
        </div>
        {toggle}
      </div>
    );
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {groups.map((group) => (
          <div key={group.key} className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
            {mark(group)}
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {chips(group)}
            </div>
          </div>
        ))}
      </div>
      {toggle}
    </div>
  );
}
