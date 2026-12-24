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
import { rowHeightClass, rowMinHeightClass } from '@/lib/page-row';

/*
 * What the settings' side panels are made of (the user, 2026-12-22: „komplett neu“, all rules put
 * aside but the row grid): open groups under a strong name at the left, no cards, no lines, no icons
 * at the names, nothing to fold; at the right one edge, the controls without a box of their own.
 * What is no setting has its own shape – who one is (`SettingHero`), people, the storage.
 */

/** What the settings are searched for, folded (`searchFold`); empty: all of them show. */
const SettingSearchContext = createContext('');
/** The view shown (`SettingView`), where a panel has several. */
const SettingViewContext = createContext<string | null>(null);
/** The name of the group a row stands in: searched for it, all its rows show. */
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

/** Groups under each other: one row of the grid free between them. */
export const SETTING_GROUPS = 'flex flex-col gap-10';

/**
 * One of a panel's views (its tabs, `SettingPanel`). Searched, all of them show. The others stay
 * there unseen: what one had begun in them is kept.
 */
export function SettingView({ id, children }: { id: string; children: ReactNode }) {
  const search = use(SettingSearchContext);
  const shown = use(SettingViewContext);
  return (
    <div
      className={cn(
        SETTING_GROUPS,
        search === '' ? shown !== id && 'hidden' : 'not-has-data-setting-row:hidden',
      )}
    >
      {children}
    </div>
  );
}

/** Settings that belong together. `id`: where `openSettings` leads. */
export function SettingGroup({
  id,
  title,
  note,
  named = true,
  children,
}: {
  id: string;
  title: string;
  /** One line under the name, for all of the group. */
  note?: string;
  /** `false`: the tab over it says its name already; searched, it says it itself. */
  named?: boolean;
  children: ReactNode;
}) {
  const search = use(SettingSearchContext);
  return (
    <section
      id={id}
      aria-label={title}
      className={cn('flex flex-col gap-1', search && 'not-has-data-setting-row:hidden')}
    >
      {(named || search !== '') && (
        <h3 className={cn('flex items-center px-2 text-base font-semibold', rowHeightClass)}>
          {title}
        </h3>
      )}
      {note && search === '' && (
        <p
          className={cn('flex items-center px-2 text-sm text-muted-foreground', rowMinHeightClass)}
        >
          {note}
        </p>
      )}
      <SettingGroupContext value={title}>{children}</SettingGroupContext>
    </section>
  );
}

/**
 * One setting: its name, at the right what one sets. One row; with a `hint` – only what the name
 * does not say – two. The control keeps its place at the end, a long name is cut.
 */
export function SettingRow({
  label,
  words = typeof label === 'string' ? label : '',
  labelId,
  controlId,
  hint,
  hintId,
  wrap = false,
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
  children?: ReactNode;
}) {
  if (!useSettingHit(`${words} ${hint ?? ''}`)) return null;
  return (
    <Field
      data-setting-row=""
      orientation="horizontal"
      className={cn(
        'gap-x-4 gap-y-1 px-2',
        hint ? 'min-h-17 pointer-coarse:min-h-19' : rowMinHeightClass,
        wrap && 'max-sm:flex-wrap',
      )}
    >
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          wrap && 'max-sm:min-h-8 bar-over:min-h-9 max-sm:basis-full max-sm:justify-center',
        )}
      >
        {controlId ? (
          <FieldLabel htmlFor={controlId} className="font-normal">
            {label}
          </FieldLabel>
        ) : (
          <FieldTitle id={labelId} className="w-full min-w-0 font-normal">
            {label}
          </FieldTitle>
        )}
        {hint && (
          <p id={hintId} className="text-sm text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      {children && (
        <div
          className={cn(
            'flex shrink-0 items-center gap-2',
            wrap && 'max-sm:w-full max-sm:justify-end',
          )}
        >
          {children}
        </div>
      )}
    </Field>
  );
}

/** What a row says instead of offering a choice: a number, a name one may not change. */
export function SettingValue({ children }: { children: ReactNode }) {
  return <span className="text-sm text-muted-foreground tabular-nums">{children}</span>;
}

/** No box: the value stands at the edge all values share, its caret on it. */
export const SETTING_TRIGGER = 'border-transparent bg-transparent dark:bg-transparent';
export const SETTING_EDGE = '-mr-2';

/** One of several, picked from a list: the value at the row's end. */
export function SettingSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  isDisabled = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  isDisabled?: boolean;
}) {
  return (
    <Select
      aria-label={label}
      className={SETTING_EDGE}
      isDisabled={isDisabled}
      value={value}
      onChange={(key) => {
        if (key !== value) onChange(key as T);
      }}
    >
      <SelectTrigger className={SETTING_TRIGGER}>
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
} & Pick<ComponentProps<typeof Button>, 'onPress' | 'aria-label'>) {
  if (!useSettingHit(words)) return null;
  return (
    <Button data-setting-row="" variant="ghost" className={SETTING_ACTION} {...button}>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-left">{children}</span>
      {end && <span className="flex items-center gap-2 text-muted-foreground">{end}</span>}
    </Button>
  );
}
/** Its border counts: the words flush with the rows' (8px). */
export const SETTING_ACTION = cn(
  'w-full justify-between gap-4 px-[7px] font-normal',
  rowHeightClass,
);

/**
 * Whose settings these are, at the panel's top: the picture three rows high – a press on it changes
 * it –, beside it the name, a line about it, and what is done with the picture.
 */
export function SettingHero({
  words,
  src,
  onPicture,
  name,
  line,
  children,
}: {
  words: string;
  src: string;
  /** A press on the picture; its button says the same to the keyboard. */
  onPicture?: (() => void) | undefined;
  name: ReactNode;
  line: ReactNode;
  children?: ReactNode;
}) {
  const hit = useSettingHit(words);
  const view = use(SettingViewContext);
  const search = use(SettingSearchContext);
  return (
    <div
      data-setting-row={hit ? '' : undefined}
      // Under tabs one row free over it; without them the panel leaves it (`SettingPanel`).
      className={cn(
        'flex gap-4 px-2',
        view && search === '' && 'pt-9 pointer-coarse:pt-10',
        !hit && 'hidden',
      )}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        onClick={onPicture}
        className={cn(
          'size-26 shrink-0 rounded-[25%] object-cover',
          onPicture && 'cursor-pointer hover:opacity-80',
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center text-xl font-semibold">
          {name}
        </div>
        <p className="flex h-8 pointer-coarse:h-9 min-w-0 items-center text-sm text-muted-foreground">
          <span className="truncate">{line}</span>
        </p>
        <div className="flex min-h-8 pointer-coarse:min-h-9 flex-wrap items-center gap-1">
          {children}
        </div>
      </div>
    </div>
  );
}
