import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PAGE_ROW_INSET, rowHeightClass } from '@/lib/page-row';
import { CaretDownIcon, CaretUpIcon, type Icon as PhosphorIcon } from '@phosphor-icons/react';

/**
 * Over a page's rows (`pageRowClass`): what each column is – a plain header, no icons, 32px as a
 * row, 4px over the first as between rows (the side bar's 36px). Laid out as its rows are (`className`: their `grid-cols-…` or `flex` and gap), each label
 * hidden where its column is. Its height is what tiles leave free over them (`TILES_HEAD_ROOM`):
 * switched between rows and tiles, the first thing stands in one place.
 */
export function ListHeader({
  className,
  inset = PAGE_ROW_INSET,
  children,
}: {
  className?: string;
  /** Its inset, as its rows' (`PAGE_ROW_INSET`). */
  inset?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="row"
      className={cn('mb-1 items-center select-none', rowHeightClass, inset, className)}
    >
      {children}
    </div>
  );
}

/** A sort a column header carries: it is on, which way, and its button sorts by it (again: turned). */
interface ColumnSort {
  on: boolean;
  reversed: boolean;
  onSort: () => void;
}

/** A column one can search in: its words, and what typing them does (the list asks anew). */
interface ColumnSearch {
  value: string;
  onChange: (value: string) => void;
}

/** Nothing found in the columns searched: said under their heads, which stay. */
export function NoColumnHits() {
  return (
    <p className={cn('flex items-center px-2 text-sm text-muted-foreground', rowHeightClass)}>
      Keine Treffer
    </p>
  );
}

/**
 * One column's name – a button that turns into a field where the list searches in it (the user,
 * 2026-12-19: Post's „Absender“, „Betreff“, „Inhalt“), else a plain label. Where the list sorts by
 * it, a small button left of the name does (the user, 2026-12-22: one types to the right) – the name
 * itself never sorts. The button hangs in the room before the column: the name stays over its values.
 */
export function ColumnLabel({
  label,
  sort,
  search,
  icon: Icon,
  afterMark = false,
  className,
}: {
  label: string;
  /** Only its icon shows (Post's „Anhang“): the name is what screen readers and the tooltip say. */
  icon?: PhosphorIcon | undefined;
  sort?: ColumnSort | undefined;
  search?: ColumnSearch | undefined;
  /** The first column: over the rows' names, after their mark (`rowMarkClass` and `gap-3`). */
  afterMark?: boolean;
  className?: string;
}) {
  if (Icon)
    return (
      <span
        role="columnheader"
        data-part={label}
        aria-label={label}
        title={label}
        className={cn('flex items-center justify-center text-muted-foreground', className)}
      >
        <Icon className="size-4" aria-hidden />
      </span>
    );
  return (
    <span
      role="columnheader"
      data-part={label}
      aria-sort={
        sort ? (sort.on ? (sort.reversed ? 'descending' : 'ascending') : 'none') : undefined
      }
      className={cn('flex min-w-0 items-center', afterMark && 'pl-9', className)}
    >
      <span className={cn('relative flex min-w-0 items-center', search && 'flex-1')}>
        {sort && <SortButton label={label} sort={sort} />}
        {search ? (
          <ColumnSearchField label={label} search={search} />
        ) : (
          <span className="truncate py-0.5 text-xs text-muted-foreground">{label}</span>
        )}
      </span>
    </span>
  );
}

/** Sorts by its column, again the other way round: the arrow says which way, muted where another sorts. */
function SortButton({ label, sort }: { label: string; sort: ColumnSort }) {
  const Caret = sort.on && sort.reversed ? CaretDownIcon : CaretUpIcon;
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`Nach ${label} sortieren`}
      title={`Nach ${label} sortieren`}
      onPress={sort.onSort}
      className="absolute right-full"
    >
      <Caret className={cn(!sort.on && 'text-muted-foreground/60')} />
    </Button>
  );
}

/**
 * A column head's search: its name as a ghost button until clicked, then shadcn's input group in
 * its place, focused – open while it holds words or the focus. Escape clears it, then closes it.
 */
function ColumnSearchField({ label, search }: { label: string; search: ColumnSearch }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  // Clicked open: the field that takes the name's place gets the focus as it comes.
  const focusNext = useRef(false);
  const open = focused || search.value !== '';
  return (
    <>
      {open ? (
        // As the name it stands for (the user, 2026-12-19): no frame, no icon, the name's size and
        // place – „Betreff durchsuchen …“ greyed until typed into.
        <Input
          ref={(input) => {
            inputRef.current = input;
            if (input && focusNext.current) {
              focusNext.current = false;
              input.focus();
            }
          }}
          type="search"
          aria-label={`${label} durchsuchen`}
          placeholder={`${label} durchsuchen …`}
          value={search.value}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(event) => search.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (search.value !== '') search.onChange('');
            else inputRef.current?.blur();
          }}
          className="-mx-2 h-6 min-w-0 rounded-md border-0 bg-transparent px-2 text-xs shadow-none ring-0 focus-visible:ring-0 md:text-xs dark:bg-transparent"
        />
      ) : (
        <Button
          variant="ghost"
          size="xs"
          title={`${label} durchsuchen`}
          onPress={() => {
            focusNext.current = true;
            setFocused(true);
          }}
          className="-mx-2 min-w-0 justify-start"
        >
          <span className="truncate">{label}</span>
        </Button>
      )}
    </>
  );
}
