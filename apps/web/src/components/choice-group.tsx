import type { ReactNode } from 'react';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { CheckIcon } from '@phosphor-icons/react';

export interface ChoiceOption {
  key: string;
  label: string;
  /** Said on hover: a mailbox's address. */
  hint?: string;
  mark?: ReactNode;
  /**
   * The key of the option it lies under (an Unterbereich: its area's) – listed in that one's sub
   * menu. Not among the options: it stands at the top.
   */
  within?: string | null;
  /** `false`: only the way to those under it, not in its own sub menu. */
  pickable?: boolean;
}

/**
 * One picked of several in a dropdown menu (a title's places, a filter, a to-do's place). What
 * lies under an option (`within`) is a level deeper, in shadcn's sub menu. A row that opens one
 * cannot be picked itself (React Aria), so the sub menu starts with it, then those under it.
 */
export function ChoiceGroup({
  label,
  heading,
  options,
  current,
  onPick,
  leftwards = false,
}: {
  label: string;
  /** The label shown over the group. */
  heading?: string;
  options: readonly ChoiceOption[];
  current: string;
  onPick: (key: string) => void;
  /** The menu hangs leftwards from its trigger (`bottom end`): its sub menus open to the left. */
  leftwards?: boolean;
}) {
  const known = new Set(options.map((each) => each.key));
  const under = (key: string | null) =>
    options.filter(
      (each) => (each.within != null && known.has(each.within) ? each.within : null) === key,
    );
  const holdsCurrent = (option: ChoiceOption): boolean =>
    option.key === current || under(option.key).some(holdsCurrent);

  const words = (option: ChoiceOption) => (
    <>
      {option.mark}
      <span title={option.hint}>{option.label}</span>
    </>
  );
  const item = (option: ChoiceOption) => (
    <DropdownMenuItem key={option.key} id={option.key} textValue={option.label}>
      {words(option)}
    </DropdownMenuItem>
  );
  const group = (name: string, rows: ReactNode, title?: string) => (
    <DropdownMenuGroup
      aria-label={name}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[current]}
      onSelectionChange={(keys) => {
        const key = keys === 'all' ? undefined : [...keys][0];
        if (key !== undefined) onPick(String(key));
      }}
    >
      {title && <DropdownMenuLabel>{title}</DropdownMenuLabel>}
      {rows}
    </DropdownMenuGroup>
  );
  const row = (option: ChoiceOption): ReactNode => {
    const deeper = under(option.key);
    if (deeper.length === 0) return item(option);
    return (
      <DropdownMenuSub key={option.key}>
        <DropdownMenuSubTrigger
          id={option.key}
          textValue={option.label}
          className={cn(leftwards && '[&>svg:last-child]:rotate-180')}
        >
          {words(option)}
          {/* The picked one is in there: ticked here too, as its own row is. */}
          {holdsCurrent(option) && (
            <span className="flex flex-1 justify-end">
              <CheckIcon />
            </span>
          )}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent
          aria-label={option.label}
          className="w-max"
          {...(leftwards && { placement: 'start top' as const })}
        >
          {option.pickable !== false && (
            <>
              {group(option.label, item(option))}
              <DropdownMenuSeparator />
            </>
          )}
          {group(`Unter „${option.label}“`, deeper.map(row))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  };
  return group(label, under(null).map(row), heading);
}
