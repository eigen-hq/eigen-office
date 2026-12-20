import { useState, type MouseEvent } from 'react';
import {
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  CopyIcon,
  EyeSlashIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { rowMarkClass } from '@/lib/page-row';
import { useWriteMailTo } from '../../hooks/useWriteMailTo';
import { mailName } from '../../lib/mail';

type Person = Pick<MailPerson, 'name' | 'address' | 'userId'>;

/** A plain click – not one that asks for a new tab or a copy of the link. */
const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * A person on an open mail: shadcn's button (`secondary`, `sm`) as a link to write to them – seen
 * at rest, its hover shadcn's (the user, 2026-12-19). A click: „Neue Mail“ to them, as an
 * address in a text (`LinkedText`); ⌘ or a middle click, `mailto:` (the user, 2026-12-19).
 */
export function MailPersonChip({
  person,
  picked = false,
}: {
  person: Person;
  /** The mail opened from the list: lit as its row there (`openRowClass`, primary). */
  picked?: boolean;
}) {
  const writeMailTo = useWriteMailTo();
  return (
    <a
      href={`mailto:${person.address}`}
      title={person.address}
      onClick={(event) => {
        if (plainClick(event) && writeMailTo(person.address)) event.preventDefault();
      }}
      className={buttonVariants({ variant: picked ? 'default' : 'secondary', size: 'sm' })}
    >
      {mailName(person)}
    </a>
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
