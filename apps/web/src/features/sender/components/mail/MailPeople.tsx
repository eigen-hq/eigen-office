import { useState } from 'react';
import {
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  ChatCircleIcon,
  CopyIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  UserIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { rowMarkClass } from '@/lib/page-row';
import { useOpenPerson } from '../../hooks/useOpenPerson';
import { useSender } from '../../hooks/useSender';
import { useWriteMailTo } from '../../hooks/useWriteMailTo';
import { mailName } from '../../lib/mail';

type Person = Pick<MailPerson, 'name' | 'address' | 'userId'>;

/**
 * A person on an open mail: shadcn's button (`secondary`, `sm`), seen at rest (the user,
 * 2026-12-19). A click opens what one can do with them (the user, 2026-12-20): write to the
 * address, copy it; a colleague: their chat, their profile beside it.
 */
export function MailPersonChip({
  person,
  picked = false,
}: {
  person: Person;
  /** The mail opened from the list: lit as its row there (`openRowClass`, primary). */
  picked?: boolean;
}) {
  const ui = useSender();
  const writeMailTo = useWriteMailTo();
  const openPerson = useOpenPerson();
  const name = mailName(person);
  const colleague =
    person.userId && person.userId !== ui.me.id
      ? ui.home?.people.find((each) => each.id === person.userId)
      : undefined;
  const actions: MenuAction[] = [
    {
      label: 'Mail schreiben',
      icon: <PencilSimpleIcon />,
      onSelect: () => {
        if (!writeMailTo(person.address)) window.location.href = `mailto:${person.address}`;
      },
    },
    {
      label: 'Adresse kopieren',
      icon: <CopyIcon />,
      onSelect: () =>
        void navigator.clipboard.writeText(person.address).then(
          () => ui.notify('Adresse kopiert'),
          () => ui.notify('Kopieren fehlgeschlagen', 'danger'),
        ),
    },
    ...(colleague
      ? [
          {
            label: 'Nachricht schreiben',
            icon: <ChatCircleIcon />,
            divider: true,
            onSelect: () => openPerson(colleague.id, false),
          },
          {
            label: 'Profil öffnen',
            icon: <UserIcon />,
            onSelect: () => openPerson(colleague.id, true),
          },
        ]
      : []),
  ];
  return (
    <ActionMenu
      label={`${name} | ${person.address}`}
      actions={actions}
      triggerChip={name}
      triggerTitle={person.address}
      triggerVariant={picked ? 'default' : 'secondary'}
      pickFirst
    />
  );
}

interface Group {
  key: string;
  label: string;
  icon: PhosphorIcon;
  people: readonly Person[];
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
  const groups: Group[] = [
    // As a mail's head: An, then Cc, then Bcc (the user, 2026-12-20).
    { key: 'to', label: 'An', icon: AtIcon, people: to },
    { key: 'cc', label: 'Cc', icon: CopyIcon, people: cc },
    { key: 'bcc', label: 'Bcc', icon: EyeSlashIcon, people: bcc },
  ].filter((group) => group.people.length > 0);
  if (groups.length === 0) return null;
  const many = groups.length > 1;
  const toggle = many && (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-expanded={parted}
      aria-label={parted ? 'Empfänger zusammenklappen' : 'Empfänger aufklappen'}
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
      <div className="flex h-8 min-w-0 items-center gap-3">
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
      <div className="flex min-w-0 flex-1 flex-col">
        {groups.map((group) => (
          <div key={group.key} className="flex h-8 min-w-0 items-center gap-3">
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
