import { createContext, use, type ComponentProps, type ReactNode } from 'react';
import { searchFold } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel, FieldTitle } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { PanelNote, PanelSectionLine } from '@/components/panel';
import { PictureChange } from '@/components/picture-change';
import {
  PAGE_ROW_INSET,
  pageRowsClass,
  rowHeightClass,
  rowMinHeightClass,
  twoRowsMinHeightClass,
} from '@/lib/page-row';

/*
 * What the settings' side panels are made of, on the rows of every side panel (`components/panel`,
 * the user, 2026-12-27): groups under a line that names them, one setting a row, no cards, no icons
 * at the names, nothing to fold; at the right one edge, the controls without a box of their own.
 * What is no setting has its own shape – who one is (`SettingHero`), people, the storage.
 */

/** What the settings are searched for, folded (`searchFold`); empty: all of them show. */
const SettingSearchContext = createContext('');
/** The view shown (`SettingView`), where a panel has several. */
const SettingViewContext = createContext<string | null>(null);
/** The names of the view and the group a row stands in: searched for one, all its rows show. */
const SettingGroupContext = createContext('');

export function SettingScope({
  query,
  view,
  children,
}: {
  query: string;
  view: string | null;
  children: ReactNode;
}) {
  return (
    <SettingSearchContext value={searchFold(query.trim())}>
      <SettingViewContext value={view}>{children}</SettingViewContext>
    </SettingSearchContext>
  );
}

/** Whether something called `words` is meant by the search – or by its group's name. */
export function useSettingHit(words: string): boolean {
  const search = use(SettingSearchContext);
  const group = use(SettingGroupContext);
  return [words, group].some((text) => searchFold(text).includes(search));
}

/** Groups under each other, row by row: the line that names one parts it from the last. */
export const SETTING_GROUPS = pageRowsClass;

/**
 * One of a panel's views (its tabs, `SettingPanel`). Searched, all of them show. The others stay
 * there unseen: what one had begun in them is kept.
 */
export function SettingView({
  id,
  title = '',
  children,
}: {
  id: string;
  /** Its tab's name: searched for it, all that is in it shows. */
  title?: string;
  children: ReactNode;
}) {
  const search = use(SettingSearchContext);
  const shown = use(SettingViewContext);
  return (
    <div
      className={cn(
        SETTING_GROUPS,
        // As high as the panel: a group may reach down to its last row (`fill`).
        search === '' ? cn('grow', shown !== id && 'hidden') : 'not-has-data-setting-row:hidden',
      )}
    >
      <SettingGroupContext value={title}>{children}</SettingGroupContext>
    </div>
  );
}

/**
 * Every setting two rows of the grid, with a hint or without: so all are the same step apart, their
 * names each level with every other row of the side bar.
 */
const SPACED = cn(pageRowsClass, '*:not-data-hint:mb-9 pointer-coarse:*:not-data-hint:mb-10');

/** Settings that belong together. */
export function SettingGroup({
  id,
  title,
  note,
  named = true,
  spaced = false,
  fill = false,
  foot,
  children,
}: {
  id: string;
  title: string;
  /** One line under the name, for all of the group. */
  note?: string;
  /** `false`: the tab over it says its name already; searched, it says it itself. */
  named?: boolean;
  /** Things one sets (switches, choices): two rows each (`SPACED`). Facts and lists stay close. */
  spaced?: boolean;
  /** Down to the panel's last row: what stands there is pushed to it (`mt-auto`). */
  fill?: boolean;
  /** What is done with all of the group, in the panel's last row (with `fill`). */
  foot?: ReactNode;
  children: ReactNode;
}) {
  const search = use(SettingSearchContext);
  const view = use(SettingGroupContext);
  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        pageRowsClass,
        fill && search === '' && 'grow',
        search && 'not-has-data-setting-row:hidden',
      )}
    >
      {(named || search !== '') && <PanelSectionLine title={title} />}
      {note && search === '' && <PanelNote>{note}</PanelNote>}
      <SettingGroupContext value={`${view} ${title}`}>
        {spaced ? (
          <div className={search === '' ? SPACED : pageRowsClass}>{children}</div>
        ) : (
          children
        )}
        {foot && <div className="mt-auto empty:hidden">{foot}</div>}
      </SettingGroupContext>
    </section>
  );
}

/**
 * One setting: its name, at the right what one sets. One row; with a `hint` – only what the name
 * does not say – two, the hint close under the name as a chat's last message (`ChatLines`; the user,
 * 2026-12-28). The control keeps its place at the end, a long name is cut.
 */
export function SettingRow({
  label,
  words = typeof label === 'string' ? label : '',
  labelId,
  controlId,
  hint,
  hintId,
  wrap = false,
  sample,
  children,
}: {
  label: ReactNode;
  /** Its name in words, for the search – and what else it may be called. */
  words?: string;
  /** The name's id, for a control named by it (`aria-labelledby`). */
  labelId?: string;
  /** The switch the name belongs to: a press on the name turns it. */
  controlId?: string;
  hint?: string;
  hintId?: string;
  /** A wide control: in a row of its own where the panel is narrow. */
  wrap?: boolean;
  /** What the choice does, to look at: one row high, over the whole width under all else. */
  sample?: ReactNode;
  children?: ReactNode;
}) {
  if (!useSettingHit(`${words} ${hint ?? ''}`)) return null;
  return (
    <Field
      data-setting-row=""
      data-hint={hint || sample ? '' : undefined}
      orientation="horizontal"
      className={cn(
        'items-start gap-x-4 gap-y-1',
        PAGE_ROW_INSET,
        wrap && 'max-sm:flex-wrap',
        sample && 'flex-wrap',
      )}
    >
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          // The name in the middle of the grid's first row, as without a hint; both lines as one.
          hint && cn('gap-1 pt-1.5 pointer-coarse:pt-2', twoRowsMinHeightClass),
          wrap && 'max-sm:basis-full',
        )}
      >
        <div className={cn('flex items-center', hint ? 'min-h-5' : rowMinHeightClass)}>
          {controlId ? (
            <FieldLabel htmlFor={controlId} className="font-normal">
              {label}
            </FieldLabel>
          ) : (
            <FieldTitle id={labelId} className="w-full min-w-0 font-normal">
              {label}
            </FieldTitle>
          )}
        </div>
        {hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      {children && (
        <div
          className={cn(
            'flex shrink-0 items-center gap-2',
            rowMinHeightClass,
            wrap && 'max-sm:w-full max-sm:justify-end',
          )}
        >
          {children}
        </div>
      )}
      {sample && <div className="basis-full">{sample}</div>}
    </Field>
  );
}

/** What a row says instead of offering a choice: a number, a name one may not change. */
export function SettingValue({ children }: { children: ReactNode }) {
  return <span className="text-sm text-muted-foreground tabular-nums">{children}</span>;
}

/** The value stands at the edge all values share, its caret on it: out by a field's own 5px there. */
export const SETTING_EDGE = '-mr-[5px]';

/** One of several, picked from a list: the value at the row's end. */
export function SettingSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Select
      aria-label={label}
      className={SETTING_EDGE}
      value={value}
      onChange={(key) => {
        if (key !== value) onChange(key as T);
      }}
    >
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent placement="bottom end">
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} id={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** A whole row that does something: goes somewhere, signs out. `end`: what it says at its right. */
export function SettingAction({
  words,
  end,
  children,
  ...button
}: {
  words: string;
  end?: ReactNode;
  children: ReactNode;
} & Pick<ComponentProps<typeof Button>, 'onPress' | 'isDisabled' | 'aria-label'>) {
  if (!useSettingHit(words)) return null;
  return (
    <Button data-setting-row="" variant="ghost" className={SETTING_ACTION} {...button}>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-left">{children}</span>
      {end && <span className="flex items-center gap-2 text-muted-foreground">{end}</span>}
    </Button>
  );
}
/** Its border counts: the words flush with the rows' (4px). */
export const SETTING_ACTION = cn(
  'w-full justify-between gap-4 px-[3px] font-normal',
  rowHeightClass,
);

/**
 * Whose settings these are, at the panel's top: the picture three rows high, changed on it
 * (`PictureChange`), beside it the name and a line about it.
 */
export function SettingHero({
  words,
  src,
  change,
  name,
  line,
}: {
  words: string;
  src: string;
  /** What changes the picture; none: it is not one's to change. */
  change?: Omit<ComponentProps<typeof PictureChange>, 'className'>;
  name: ReactNode;
  line: ReactNode;
}) {
  const hit = useSettingHit(words);
  return (
    <div
      data-setting-row={hit ? '' : undefined}
      className={cn('flex gap-4', PAGE_ROW_INSET, !hit && 'hidden')}
    >
      <div className="relative size-26 shrink-0">
        <img src={src} alt="" draggable={false} className="size-full rounded-[25%] object-cover" />
        {change && <PictureChange {...change} className="rounded-[25%]" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center text-xl font-semibold">
          {name}
        </div>
        <p className="flex h-8 pointer-coarse:h-9 min-w-0 items-center text-sm text-muted-foreground">
          <span className="truncate">{line}</span>
        </p>
      </div>
    </div>
  );
}
