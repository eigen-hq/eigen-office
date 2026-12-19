import { useState } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import {
  IconAt,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconEyeOff,
  IconMailPlus,
  type TablerIcon,
} from '@tabler/icons-react';
import type { MailPerson } from '@slider/shared';
import { badgeVariants } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HoverCard, HoverCardTrigger } from '@/components/ui/hover-card';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { rowMarkClass } from '@/lib/page-row';
import { useSender } from '../../hooks/useSender';
import { useWriteMailTo } from '../../hooks/useWriteMailTo';
import { mailName } from '../../lib/mail';
import { MailAvatar } from './MailAvatar';

type Person = Pick<MailPerson, 'name' | 'address' | 'userId'>;

/**
 * A person on an open mail as a pill – shadcn's badge (`outline`) on React Aria's button – and on
 * a rest of the pointer, the focus or a press shadcn's hover card: picture, name, address, to
 * write to them or copy the address (the user, 2026-12-19).
 */
export function MailPersonChip({ person, vouched = false }: { person: Person; vouched?: boolean }) {
  const ui = useSender();
  const [open, setOpen] = useState(false);
  const writeMailTo = useWriteMailTo();
  const { copy } = useCopyToClipboard();
  const name = mailName(person);
  return (
    <HoverCardTrigger isOpen={open} onOpenChange={setOpen}>
      <ButtonPrimitive
        onPress={() => setOpen(true)}
        className={badgeVariants({ variant: 'outline' })}
      >
        {name}
      </ButtonPrimitive>
      <HoverCard placement="bottom start" className="flex flex-col gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MailAvatar person={person} vouched={vouched} size="lg" nativeTitle={false} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{name}</span>
            <span className="truncate text-xs text-muted-foreground">{person.address}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onPress={() => {
              setOpen(false);
              if (!writeMailTo(person.address)) window.location.href = `mailto:${person.address}`;
            }}
          >
            <IconMailPlus />
            Mail schreiben
          </Button>
          <Button
            size="sm"
            variant="outline"
            onPress={() =>
              void copy(person.address).then((copied) =>
                copied
                  ? ui.notify('Adresse kopiert')
                  : ui.notify('Adresse ließ sich nicht kopieren', 'danger'),
              )
            }
          >
            <IconCopy />
            Kopieren
          </Button>
        </div>
      </HoverCard>
    </HoverCardTrigger>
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
            <div key={group.key} className="flex shrink-0 items-center gap-1">
              {mark(group)}
              {chips(group)}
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
