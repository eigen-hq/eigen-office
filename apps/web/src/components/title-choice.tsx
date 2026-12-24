import type { ReactNode } from 'react';
import { CaretDownIcon, SquaresFourIcon } from '@phosphor-icons/react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';

/** A word of the title that opens its choice: the words as they stand, shadcn's focus ring. */
export const TITLE_TRIGGER =
  'flex min-w-0 cursor-pointer items-baseline gap-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

/** „Alle“ in a title's choice. */
export function AllMark() {
  return (
    <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
      <AvatarFallback>
        <SquaresFourIcon />
      </AvatarFallback>
    </Avatar>
  );
}

export interface TitleOption {
  key: string;
  label: string;
  /** Said on hover: a mailbox's address. */
  hint?: string;
  mark?: ReactNode;
}

/**
 * A page's title that is its choice: only the open one – a click lists the others, each with its
 * mark („Aufgaben“'s and „Notizen“'s places, Post's mailboxes, the calendar's sources).
 */
export function TitleChoice({
  label,
  groupLabel,
  options,
  current,
  onPick,
  children,
}: {
  /** What is picked here: „Bereich“, „Postfach“. */
  label: string;
  groupLabel: string;
  options: readonly TitleOption[];
  current: string;
  onPick: (key: string) => void;
  /** More of the menu under the choice: what one does with the open one. */
  children?: ReactNode;
}) {
  const open = options.find((each) => each.key === current) ?? options[0];
  return (
    <DropdownMenuTrigger>
      <ButtonPrimitive aria-label={`${label}: ${open?.label ?? ''}`} className={TITLE_TRIGGER}>
        <span className="truncate">{open?.label}</span>
        <CaretDownIcon className="size-4 shrink-0 self-center" />
      </ButtonPrimitive>
      <DropdownMenu className="w-max">
        <DropdownMenuGroup
          aria-label={groupLabel}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[current]}
          onSelectionChange={(keys) => {
            const key = keys === 'all' ? undefined : [...keys][0];
            if (key !== undefined) onPick(String(key));
          }}
        >
          {options.map((each) => (
            <DropdownMenuItem key={each.key} id={each.key} textValue={each.label}>
              {each.mark}
              <span title={each.hint}>{each.label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {children}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
