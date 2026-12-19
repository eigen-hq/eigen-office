import { useState, type MouseEvent } from 'react';
import {
  IconAt,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconEyeOff,
  type TablerIcon,
} from '@tabler/icons-react';
import type { MailPerson } from '@slider/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { rowMarkClass } from '@/lib/page-row';
import { useWriteMailTo } from '../../hooks/useWriteMailTo';
import { mailName } from '../../lib/mail';

type Person = Pick<MailPerson, 'name' | 'address' | 'userId'>;

/** A plain click – not one that asks for a new tab or a copy of the link. */
const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * A person on an open mail as a pill – shadcn's badge (`secondary`), seen as such at rest; a link
 * to write to them, so its own hover is shadcn's (`[a]:hover`). A click: „Neue Mail“ to them, as an
 * address in a text (`LinkedText`); ⌘ or a middle click, `mailto:` (the user, 2026-12-19).
 */
export function MailPersonChip({ person }: { person: Person }) {
  const writeMailTo = useWriteMailTo();
  return (
    <Badge
      variant="secondary"
      render={(props) => (
        <a
          {...props}
          href={`mailto:${person.address}`}
          title={person.address}
          onClick={(event) => {
            if (plainClick(event) && writeMailTo(person.address)) event.preventDefault();
          }}
        />
      )}
    >
      {mailName(person)}
    </Badge>
  );
}

interface Group {
  key: string;
  label: string;
  icon: TablerIcon;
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
    { key: 'cc', label: 'Cc', icon: IconCopy, people: cc },
    { key: 'bcc', label: 'Bcc', icon: IconEyeOff, people: bcc },
    { key: 'to', label: 'An', icon: IconAt, people: to },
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
      {parted ? <IconChevronUp /> : <IconChevronDown />}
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
