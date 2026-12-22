import { createContext, use, useState, type ReactNode } from 'react';
import { searchFold } from '@slider/shared';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Field, FieldDescription, FieldLabel, FieldTitle } from '@/components/ui/field';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import {
  BellIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  ChartBarIcon,
  DotsSixIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  FoldersIcon,
  GearSixIcon,
  InfoIcon,
  KeyIcon,
  MailboxIcon,
  PaletteIcon,
  PersonSimpleTaiChiIcon,
  PhoneIcon,
  SignInIcon,
  SmileyIcon,
  SparkleIcon,
  UserGearIcon,
  UserIcon,
  UsersFourIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { pageRowClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';

/*
 * „Einstellungen“ as rows (the user, 2026-12-22): on the row grid as every list – 32px, 4px apart,
 * no cards, no lines between them: a group's name on its line and the room hold it together.
 */

/**
 * Each group's icon at its name and where the groups are listed (`SectionNav`, `SectionTabs`).
 * A place of the side bar has its icon there (`CloudSidebar`: „Dateien“, „Post“, „Agenten“ …).
 */
export const SETTING_ICONS = {
  // „Einstellungen“
  darstellung: PaletteIcon,
  anrufe: PhoneIcon,
  benachrichtigungen: BellIcon,
  apps: DotsSixIcon,
  dateien: FoldersIcon,
  kalender: CalendarBlankIcon,
  mail: MailboxIcon,
  version: InfoIcon,
  // „Konto & Anmeldung“
  profil: UserIcon,
  anmeldung: SignInIcon,
  konten: EnvelopeSimpleIcon,
  daten: DownloadSimpleIcon,
  // The workspace's
  nutzung: ChartBarIcon,
  allgemein: GearSixIcon,
  bereiche: UsersFourIcon,
  agenten: PersonSimpleTaiChiIcon,
  ki: SparkleIcon,
  emoji: SmileyIcon,
  mitglieder: UserGearIcon,
  rollen: KeyIcon,
} as const satisfies Record<string, PhosphorIcon>;

/** What the settings are searched for, folded (`searchFold`); empty: all of them show. */
const SettingSearchContext = createContext('');

/** The settings in it show only where they match `query`, their groups open. */
export function SettingSearch({ query, children }: { query: string; children: ReactNode }) {
  return <SettingSearchContext value={searchFold(query.trim())}>{children}</SettingSearchContext>;
}

export const useSettingSearch = () => use(SettingSearchContext);

/** The name of the group a row stands in: searched for it, all its rows show. */
const SettingGroupContext = createContext('');

/**
 * A group of settings: its name one row high – its icon flush with the rows under it, the name in the
 * middle of a line (the user, 2026-12-22) – and one row free to the next
 * group. A press on the name folds them, the free row too, the caret at its end
 * (the user, 2026-12-22): folded, the names follow as rows do. Open at first. `id` is what the
 * page's side nav and `#…` go to.
 */
export function SettingGroup({
  id,
  title,
  children,
}: {
  id: keyof typeof SETTING_ICONS;
  title: string;
  children: ReactNode;
}) {
  const Icon = SETTING_ICONS[id];
  const [shut, setShut] = useState(false);
  const search = useSettingSearch();
  // Searched: open, whatever is folded – a hit is seen.
  const open = !shut || search !== '';
  return (
    <section
      id={id}
      aria-label={title}
      className={cn(
        'flex scroll-mt-4 flex-col gap-1',
        // Neither its name nor one of its rows is meant.
        !searchFold(title).includes(search) && 'not-has-data-setting-row:hidden',
      )}
    >
      <Collapsible
        isExpanded={open}
        isDisabled={search !== ''}
        onExpandedChange={(next) => setShut(!next)}
        // Searched, there is nothing to fold: no caret, no ground under the pointer.
        className={cn(search === '' ? pageRowClass : 'h-8', 'flex px-2')}
      >
        <h2 className="flex h-full min-w-0 flex-1">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none">
            <Icon className="size-4 shrink-0" />
            {/* As shadcn's `FieldSeparator`, whose name has a white ground: a patch on a panel's glass. */}
            <Separator className="flex-1" />
            <span className="truncate text-sm text-muted-foreground">{title}</span>
            <Separator className="flex-1" />
            {search === '' && (
              <CaretRightIcon
                className={cn('size-4 shrink-0 text-muted-foreground', open && 'rotate-90')}
              />
            )}
          </CollapsibleTrigger>
        </h2>
      </Collapsible>
      <Fold open={open} className="flex flex-col gap-1 px-2">
        <SettingGroupContext value={title}>{children}</SettingGroupContext>
        <div aria-hidden className="h-8" />
      </Fold>
    </section>
  );
}

/** The groups under each other, on the row grid; the row free between them is the group's own. */
export const SETTING_GROUPS = 'flex flex-col gap-1';

/**
 * One setting, one row: its name and, at the row's end, what one picks or switches. Without the
 * room for both, the control stands in the next row. `hint` only where the name and the choices do
 * not say what follows from it: behind an info button at the name (`SettingInfo`). Searched, it
 * shows where its name, its hint or its group's name match.
 */
export function SettingRow({
  label,
  words = typeof label === 'string' ? label : '',
  labelId,
  controlId,
  hint,
  hintId,
  children,
}: {
  label: ReactNode;
  /** Its name in words, for the search, where `label` is not just text. */
  words?: string;
  /** The name's id, for a control named by it (`aria-labelledby`). */
  labelId?: string;
  /** The switch the name belongs to: a press on the name turns it. */
  controlId?: string;
  hint?: string;
  hintId?: string;
  children?: ReactNode;
}) {
  const search = useSettingSearch();
  const group = use(SettingGroupContext);
  if (![words, hint ?? '', group].some((text) => searchFold(text).includes(search))) return null;
  return (
    <Field
      data-setting-row=""
      orientation="horizontal"
      className="min-h-8 flex-wrap gap-x-4 gap-y-1"
    >
      <div className="flex min-w-0 flex-auto items-center gap-1">
        {controlId ? (
          <FieldLabel htmlFor={controlId} className="min-h-8 items-center">
            {label}
          </FieldLabel>
        ) : (
          <FieldTitle id={labelId} className="min-h-8 min-w-0">
            {label}
          </FieldTitle>
        )}
        {hint && <SettingInfo id={hintId}>{hint}</SettingInfo>}
      </div>
      {children}
    </Field>
  );
}

/**
 * What is no single row (a list): searched, it shows whole where `words` or its group's name match.
 */
export function SettingPart({
  words,
  children,
}: {
  words: readonly string[];
  children: ReactNode;
}) {
  const search = useSettingSearch();
  const group = use(SettingGroupContext);
  if (![...words, group].some((text) => searchFold(text).includes(search))) return null;
  return <div data-setting-row="">{children}</div>;
}

/** What a row says instead of offering a choice: a number, a name one may not change. */
export function SettingValue({ children }: { children: ReactNode }) {
  return <span className="min-w-0 text-sm text-muted-foreground tabular-nums">{children}</span>;
}

/**
 * What a setting's name does not say, in the tooltip of an info button beside it (the user,
 * 2026-12-22) – no row of words under it. A finger has no hover: a tap opens and closes it.
 */
function SettingInfo({ id, children }: { id?: string | undefined; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <TooltipTrigger isOpen={open} onOpenChange={setOpen} shouldCloseOnPress={false}>
      <Button
        id={id}
        variant="ghost"
        size="icon-xs"
        aria-label={children}
        onPress={(event) => {
          if (event.pointerType === 'touch') setOpen(!open);
        }}
      >
        <InfoIcon />
      </Button>
      <Tooltip>{children}</Tooltip>
    </TooltipTrigger>
  );
}

/** A row of words under a group's title. */
export function SettingHint({ children }: { children: ReactNode }) {
  return <FieldDescription className="flex min-h-8 items-center">{children}</FieldDescription>;
}
