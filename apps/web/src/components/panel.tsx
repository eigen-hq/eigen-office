import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { TitleInput } from '@/components/ui/title-input';
import { SegmentedControl, type SegmentedControlProps } from '@/components/segmented-control';
import { SidePanelClose } from '@/components/side-panel';
import {
  PAGE_ROW_INSET,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  rowMinHeightClass,
} from '@/lib/page-row';
import { PORTRAIT_FADE, PORTRAIT_GLOW } from '@/lib/cover-fade';
import { cn } from '@/lib/utils';

/*
 * What stands in a side panel (`SidePanel`), the same in every one (the user, 2026-12-27, by the
 * file's details): on the row grid, each row level with one of the page beside it. First row the
 * thing's own name with the ✕ (`PanelHead`), second its tabs where it has any (`PanelTabs`), then
 * what there is to say, scrolling (`PanelBody`): rows of what it is and what this one has
 * (`PanelFact`), parts under a line that names them (`PanelSection`) with rows of things
 * (`PanelRow`); last row what one does with it, as icons, deleting apart at the right (`PanelFoot`,
 * `PanelTool`). No cards, no lines under the head, no boxes round fields.
 */

/**
 * As high as the panel is wide (a phone's sheet and a low window: less, what is said of them stays in
 * sight), in whole rows of the grid with the room after them, so the rows below stay level with the page's.
 */
const COVER_HEAD =
  'h-[calc(round(down,min(var(--spacing-panel),55dvh),2.25rem)-0.25rem)] pointer-coarse:h-[calc(round(down,min(var(--spacing-panel),40dvh),2.5rem)-0.25rem)]';

/**
 * A face across the whole panel, up to its top edge (under a phone's handle), running out at its foot
 * into its own glow as a page's picture does (`CoverPicture`).
 */
function PanelCover({ url }: { url: string }) {
  const picture = 'absolute inset-0 size-full mask-no-repeat object-cover';
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 -top-6 bottom-0 -z-10 md:-top-(--page-top)"
    >
      <img
        src={url}
        alt=""
        draggable={false}
        className={cn(picture, 'scale-110 blur-2xl brightness-125 saturate-150 dark:brightness-75')}
        style={{ maskImage: PORTRAIT_GLOW }}
      />
      <img
        src={url}
        alt=""
        draggable={false}
        className={picture}
        style={{ maskImage: PORTRAIT_FADE }}
      />
    </div>
  );
}

/**
 * The panel's first row: whose it is – one line, a long one scrolls sideways –, at the end the ✕. With
 * a `cover` as a page's head with a picture (the user, 2026-12-31: a person's): the name floats at its
 * foot, as large as a page's, the ✕ over it in the full ink.
 */
export function PanelHead({
  title,
  id,
  typed,
  mark,
  cover,
  number,
  closeLabel,
  onClose,
  children,
}: {
  /** Its name in words. */
  title: string | undefined;
  /** For the panel named by it (`aria-labelledby`). */
  id?: string | undefined;
  /** In place of the name: the field it is typed into (`PanelTitleInput`). */
  typed?: ReactNode;
  /** In front of the name: a face, 24px. */
  mark?: ReactNode;
  /** A face's picture (its address) across the whole panel, the name on it – in place of the `mark`. */
  cover?: string | undefined;
  /** In front of the name, quieter: what it is counted as („#12“). */
  number?: string;
  closeLabel?: string | undefined;
  onClose: () => void;
  /** Before the ✕: a search. */
  children?: ReactNode;
}) {
  return (
    <header
      className={cn(
        'page-head flex shrink-0 gap-2 pr-3 pl-4',
        cover
          ? cn('relative items-end [--head-ink:var(--foreground)]', COVER_HEAD)
          : cn('items-center', rowHeightClass),
      )}
    >
      {cover && <PanelCover url={cover} />}
      {mark && <span className={rowMarkClass}>{mark}</span>}
      {number && (
        <span className="shrink-0 text-lg font-semibold text-muted-foreground tabular-nums">
          {number}
        </span>
      )}
      {/* „…“ only at its start: scrolled, the browsers leave out what it stood for. */}
      <h2
        // Another one starts at its start.
        key={typed ? 'typed' : title}
        id={id}
        title={typed ? undefined : title}
        onScroll={({ currentTarget }) =>
          currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollLeft > 0)
        }
        className={cn(
          'no-scrollbar min-w-0 overflow-x-auto overflow-y-hidden font-semibold whitespace-nowrap text-foreground not-data-scrolled:text-ellipsis',
          cover ? 'text-2xl tracking-tight' : 'text-lg',
          children ? 'shrink-0' : 'flex-1',
        )}
      >
        {typed ?? title}
      </h2>
      {children}
      <SidePanelClose
        label={closeLabel}
        onPress={onClose}
        className={cover && 'absolute top-0 right-3'}
      />
    </header>
  );
}

/** The name typed where it stands (a to-do's, an event's): as wide as its words, the head scrolls. */
export function PanelTitleInput({ className, ...props }: ComponentProps<typeof TitleInput>) {
  return <TitleInput className={cn('min-w-full max-w-none', className)} {...props} />;
}

/** The panel's second row: what it shows of the thing – from the left, as a page's tabs (the user, 2026-12-27). */
export function PanelTabs<T extends string>(props: SegmentedControlProps<T>) {
  return (
    <div className="mt-1 shrink-0 px-3">
      <SegmentedControl {...props} />
    </div>
  );
}

/** What there is to say, scrolling between head and foot. Another tab's or thing's: another `key`. */
export function PanelBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      className={cn(
        'relative mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3',
        pageRowsClass,
        '*:shrink-0',
        className,
      )}
    />
  );
}

/**
 * A row: what it is, and beside it, all in one column, what this one has – words, or what sets it
 * (a field, a picker, a switch: `control`, its words level with the other rows' words).
 */
export function PanelFact({
  label,
  htmlFor,
  control = false,
  children,
}: {
  label: ReactNode;
  /** The field it names. */
  htmlFor?: string;
  control?: boolean;
  children: ReactNode;
}) {
  const name = 'w-28 shrink-0 text-muted-foreground';
  return (
    <div
      className={cn(
        'flex gap-3 text-sm',
        control ? cn('items-start', rowMinHeightClass) : cn('items-center', rowHeightClass),
        PAGE_ROW_INSET,
      )}
    >
      {htmlFor ? (
        <label htmlFor={htmlFor} className={cn(name, 'flex items-center', rowHeightClass)}>
          {label}
        </label>
      ) : (
        <span className={cn(name, control && cn('flex items-center', rowHeightClass))}>
          {label}
        </span>
      )}
      {control ? (
        // A control's words start inside it: 4px a field's (its line counted), 10px a button's.
        <div
          className={cn(
            'flex min-w-0 flex-1 flex-wrap items-center gap-1 text-foreground *:data-[slot=input]:-ml-[5px] *:data-[slot=textarea]:-ml-[5px] *:data-[slot=select]:-ml-[5px]',
            rowMinHeightClass,
          )}
        >
          {children}
        </div>
      ) : (
        <div className="min-w-0 flex-1 truncate text-foreground">{children}</div>
      )}
    </div>
  );
}

/**
 * Many facts close together (the user, 2026-12-31: a to-do's): two to a row, each led by its mark
 * in place of its name (`PanelMarked`).
 */
export function PanelMarks({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3 gap-y-1">{children}</div>;
}

/** Where such a fact's mark stands: level with the marks of the rows below (`rowMarkClass`). */
export function PanelMark({ children }: { children: ReactNode }) {
  return <span className="flex w-6 shrink-0 items-center justify-center">{children}</span>;
}

/**
 * One of them: its mark, then what this one has – `label` says under the pointer and to a reader
 * what it is. A picker brings its mark in its button. `wide`: the whole row.
 */
export function PanelMarked({
  label,
  mark,
  wide = false,
  children,
}: {
  label: string;
  mark?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      title={label}
      className={cn(
        'flex min-w-0 items-center gap-1.5 text-sm text-foreground',
        rowMinHeightClass,
        PAGE_ROW_INSET,
        wide && 'col-span-2 flex-wrap',
      )}
    >
      {mark && <PanelMark>{mark}</PanelMark>}
      {children}
    </div>
  );
}

/** The line that names a part (`PanelSection`), one row high. */
export function PanelSectionLine({ title, count }: { title: string; count?: ReactNode }) {
  return (
    <div className={cn('flex items-center gap-2', rowHeightClass, PAGE_ROW_INSET)}>
      <Separator className="flex-1" />
      <h3 className="text-sm text-muted-foreground">
        {title}
        {count !== undefined && <span className="ml-2 font-mono tabular-nums">{count}</span>}
      </h3>
      <Separator className="flex-1" />
    </div>
  );
}

/** A part under a line that says what it is – one row high, as over „Weitere Personen“. */
export function PanelSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-label={title} className={pageRowsClass}>
      <PanelSectionLine title={title} count={count} />
      {children}
    </section>
  );
}

/** A row of a part: a mark (24px), its words, what else it says at the end. */
export function PanelRow({
  mark,
  children,
  more,
}: {
  mark?: ReactNode;
  children: ReactNode;
  more?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 text-sm text-foreground',
        rowHeightClass,
        PAGE_ROW_INSET,
      )}
    >
      {mark && <span className={rowMarkClass}>{mark}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {more && <span className="shrink-0 text-xs text-muted-foreground">{more}</span>}
    </div>
  );
}

/** Nothing there, or words that are no row. */
export function PanelNote({ children }: { children: ReactNode }) {
  return (
    <p
      className={cn(
        'flex items-center text-sm text-muted-foreground',
        rowMinHeightClass,
        PAGE_ROW_INSET,
      )}
    >
      {children}
    </p>
  );
}

/** The panel's last row: what one does with the thing. */
export function PanelFoot({ children }: { children: ReactNode }) {
  return <footer className="flex shrink-0 items-center gap-1 px-3 pb-2">{children}</footer>;
}

/** One of its tools: an icon, its name said on hover. `apart`: at the right edge – what deletes it. */
export function PanelTool({
  label,
  apart = false,
  children,
  ...button
}: {
  label: string;
  apart?: boolean;
  children: ReactNode;
} & Pick<ComponentProps<typeof Button>, 'onPress' | 'isDisabled' | 'aria-pressed'>) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className={apart ? 'ml-auto' : undefined}
      {...button}
    >
      {children}
    </Button>
  );
}
