import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  AtIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  ClockCounterClockwiseIcon,
  FunnelSimpleIcon,
  GlobeIcon,
  InfoIcon,
  MailboxIcon,
  PlusIcon,
  TextAlignLeftIcon,
  TextTIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import {
  MAIL_AUTO_AGAIN_DAYS,
  mailAutoMatchLine,
  mailAutoRuleCoveredBy,
  mailboxLabels,
  MAX_MAIL_AUTO_TEXT,
  MAX_MAIL_AUTO_VALUE,
  type MailAccount,
  type MailAutoAction,
  type MailAutoMatch,
  type MailAutoRule,
} from '@slider/shared';
import {
  useAddMailAutoRule,
  useDeleteMailAutoRule,
  useMailAccounts,
  useMailAutoRules,
  useUpdateMailAutoRule,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { pageRowClass, pageRowsClass, rowMarkClass, rowMinHeightClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { dayValue } from '@/lib/date-values';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ValueChoice } from '@/components/value-choice';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog } from 'react-aria-components';
import { Calendar } from '@/components/ui/calendar';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import {
  Popover,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { DropdownMenu, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { InputGroup } from '@/components/ui/input-group';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { useChat } from '../../hooks/useChat';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { dayInput } from '../../lib/later';
import { MAIL_SUBJECT, PAGE_HEADER } from '../../lib/title';
import { ListSplit } from '../ListSplit';
import { SETTINGS_WIDTH } from '../../lib/settings-width';
import { RichField } from '../LazyRichField';
import type { RichFieldHandle } from '../RichField';

/** How soon the same sender is answered again (`againDays`), as segments. */
const AGAIN_LABEL: Record<(typeof MAIL_AUTO_AGAIN_DAYS)[number], string> = {
  0: 'Einmal',
  1: '1 Tag',
  4: '4 Tage',
  7: '1 Woche',
};
const AGAIN_SEGMENTS = MAIL_AUTO_AGAIN_DAYS.map((days) => ({
  value: String(days),
  label: AGAIN_LABEL[days],
}));

/** Which rule stands open beside the list (`?offen=`), as a signature in its tab. */
const OPEN_PARAM = 'offen';

const ACTIONS: Record<MailAutoAction, { label: string; icon: typeof ArrowBendUpLeftIcon }> = {
  reply: { label: 'Automatische Antwort', icon: ArrowBendUpLeftIcon },
  forward: { label: 'Weiterleitung', icon: ArrowBendUpRightIcon },
};

const MATCH_SEGMENTS: { value: MailAutoMatch; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'from', label: 'Absender' },
  { value: 'domain', label: 'Domain' },
  { value: 'subject', label: 'Betreff' },
];

const MATCH_PLACEHOLDER: Record<Exclude<MailAutoMatch, 'all'>, string> = {
  from: 'name@firma.de',
  domain: 'firma.de',
  subject: 'Rechnung',
};

/** Its words in one line, for its row. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' | ').trim();

const shortDay = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

/** On, off, waiting for its time or past it – as its row says. */
function stateOf(
  rule: MailAutoRule,
  covered = false,
  now = Date.now(),
): { line: string; active: boolean } {
  // Another rule of its mailbox does the same: this one does nothing (`mailAutoRuleCoveredBy`).
  if (covered) return { line: 'Abgedeckt', active: false };
  if (!rule.on) return { line: 'Aus', active: false };
  const starts = rule.startsAt ? new Date(rule.startsAt) : null;
  const ends = rule.endsAt ? new Date(rule.endsAt) : null;
  if (ends && ends.getTime() < now) return { line: 'Vorbei', active: false };
  if (starts && starts.getTime() > now)
    return { line: `ab ${shortDay.format(starts)}`, active: false };
  if (ends) return { line: `bis ${shortDay.format(ends)}`, active: true };
  return { line: 'An', active: true };
}

/** What it does, in one line: an answer's words, a forward's address. */
const doesLine = (rule: MailAutoRule) =>
  rule.action === 'reply'
    ? oneLine(rule.text) || 'Noch ohne Text'
    : rule.to
      ? `An ${rule.to}`
      : 'Noch ohne Adresse';

/** The open rule, set from anywhere on the tab (its row, „Neue Regel“). */
function useOpenRule() {
  const [params, setParams] = useSearchParams();
  const openId = params.get(OPEN_PARAM);
  const setOpen = (id: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (id) next.set(OPEN_PARAM, id);
        else next.delete(OPEN_PARAM);
        return next;
      },
      { replace: true },
    );
  return [openId, setOpen] as const;
}

/**
 * „Neue Regel“ at the head of Einstellungen › Automatisch: an answer or a forward for the
 * mailbox open in Post (else the first), opened at once to be filled in – it shows in the list.
 */
export function NewAutoRuleButton({ accountId }: { accountId: string | undefined }) {
  const ui = useChat();
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  const add = useAddMailAutoRule(ui.workspace.id);
  const [, setOpen] = useOpenRule();
  const target = (accountId && mailboxes.find((one) => one.id === accountId)) || mailboxes[0];
  if (!target) return null;
  const make = (action: MailAutoAction) =>
    add.mutate(
      { accountId: target.id, action },
      {
        onSuccess: (made) => setOpen(made.id),
        onError: (error) => ui.notify(error.message, 'danger'),
      },
    );
  return (
    <ActionMenu
      label="Neue Regel"
      triggerText="Neue Regel"
      // Full, as „Neue Mail“ (the user, 2026-12-21: more contrast).
      triggerVariant="default"
      triggerIcon={PlusIcon}
      actions={(['reply', 'forward'] as const).map((action) => {
        const { label, icon: Icon } = ACTIONS[action];
        return { label, icon: <Icon />, onSelect: () => make(action) };
      })}
    />
  );
}

/** Its columns, the head's over the rows': its state, which mailbox, for which mails, what it does. */
const COLUMNS = {
  mailbox: 'w-40 min-w-0 truncate',
  match: 'w-48 min-w-0 truncate',
  does: 'min-w-0 flex-1 justify-end truncate text-right',
  state: 'w-20 min-w-0 truncate',
};

function AutoRuleHeader() {
  return (
    <ListHeader className="flex gap-3">
      <span aria-hidden className={rowMarkClass} />
      {/* Its state first, after its sign (the user, 2026-12-21). */}
      <ColumnLabel label="Status" className={COLUMNS.state} />
      <ColumnLabel label="Postfach" className={COLUMNS.mailbox} />
      <ColumnLabel label="Für" className={COLUMNS.match} />
      <ColumnLabel label="Tut" className={COLUMNS.does} />
      <span aria-hidden className="w-7 shrink-0" />
    </ListHeader>
  );
}

function AutoRuleRow({
  rule,
  mailbox,
  isOpen,
  covered,
  actions,
}: {
  rule: MailAutoRule;
  mailbox: string;
  isOpen: boolean;
  covered: boolean;
  actions: MenuAction[];
}) {
  const menu = useRowMenu();
  const { label, icon: Icon } = ACTIONS[rule.action];
  const state = stateOf(rule, covered);
  const muted = !isOpen && 'text-muted-foreground';
  return (
    <GridListItem
      id={rule.id}
      textValue={`${label} ${mailbox}`}
      {...menu.props}
      className={cn(
        pageRowClass,
        'flex cursor-pointer gap-3',
        ROW_MENU_CLASS,
        isOpen && openRowClass,
      )}
    >
      <span className={rowMarkClass}>
        <Icon aria-label={label} className="size-4 shrink-0 text-muted-foreground" />
      </span>
      <span className={cn('text-sm', COLUMNS.state, !state.active && muted)}>{state.line}</span>
      <span className={cn('text-sm font-medium', COLUMNS.mailbox)}>{mailbox}</span>
      <span className={cn('text-sm', COLUMNS.match)}>{mailAutoMatchLine(rule)}</span>
      <span className={cn('text-sm', COLUMNS.does, muted)}>{doesLine(rule)}</span>
      <ActionMenu label={`Aktionen für „${label}“`} actions={actions} triggerSize="icon-sm" />
      {menu.at && (
        <ActionContextMenu
          label={`Aktionen für „${label}“`}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </GridListItem>
  );
}

/** A row's sign in the column of marks (`rowMarkClass`), as the reply's (`ReplyRecipients`). */
function Mark({ label, icon: Icon }: { label: string; icon: PhosphorIcon }) {
  return (
    <span className={rowMarkClass} role="img" aria-label={label} title={label}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
}

/** A row of the open rule: its mark, then what it holds – 32px, 4px to the next (the row grid). */
const ROW = cn('flex min-w-0 items-center gap-3', rowMinHeightClass);

/** Typed where it stands, no field's frame – as the reply's subject (`MailThreadView`). */
const BARE_FIELD =
  'min-w-0 flex-1 border-0 px-0 shadow-none focus-visible:ring-0 dark:bg-transparent';

const MATCH_ICON: Record<Exclude<MailAutoMatch, 'all'>, PhosphorIcon> = {
  from: AtIcon,
  domain: GlobeIcon,
  subject: TextTIcon,
};

/** „Ab jetzt“ / „Für immer“'s key in a period's list – no day. */
const NO_DAY = ':kein';

const periodDay = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * One end of a rule's period (the user, 2026-12-21): never empty – „Ab jetzt“ / „Für immer“ or a
 * day, picked from a list over the month (as a to-do's `DueCalendar`); picked, it closes.
 */
function PeriodPicker({
  label,
  none,
  value,
  onPick,
}: {
  label: string;
  /** What no day means here: „Ab jetzt“, „Für immer“. */
  none: string;
  /** The day, `YYYY-MM-DD`; `null`: `none`. */
  value: string | null;
  onPick: (day: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = value ? periodDay.format(new Date(`${value}T12:00:00`)) : none;
  const pick = (day: string | null) => {
    setOpen(false);
    if (day !== value) onPick(day);
  };
  return (
    <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" aria-label={`${label}: ${shown}`}>
        {shown}
      </Button>
      <Popover placement="bottom start" className="w-auto">
        <Dialog aria-label={label} className="flex flex-col gap-2.5 outline-hidden">
          <ListBox
            aria-label={label}
            selectionMode="single"
            selectedKeys={value ? [] : [NO_DAY]}
            onSelectionChange={(keys) => {
              if (keys !== 'all' && [...keys][0] === NO_DAY) pick(null);
            }}
          >
            <ListBoxItem id={NO_DAY} textValue={none}>
              {none}
            </ListBoxItem>
          </ListBox>
          <Separator />
          <Calendar value={dayValue(value)} onChange={(day) => pick(day.toString())} />
        </Dialog>
      </Popover>
    </PopoverTrigger>
  );
}

/** What „Wieder antworten“ means, behind an info button at its row's end. */
function AgainInfo() {
  return (
    <PopoverTrigger>
      <Button variant="ghost" size="icon" aria-label="Was heißt das?" className="ml-auto">
        <InfoIcon />
      </Button>
      <Popover placement="bottom end">
        <Dialog aria-label="Wieder antworten" className="flex flex-col gap-2.5 outline-hidden">
          <PopoverHeader>
            <PopoverTitle slot="title">Wie oft antworten?</PopoverTitle>
            <PopoverDescription>
              Schreibt dir dieselbe Person mehrmals, bekommt sie die automatische Antwort nicht auf
              jede Mail, sondern einmal in der gewählten Zeit. Schreibt sie danach wieder, kommt die
              Antwort noch einmal, als Erinnerung, dass du noch weg bist.
            </PopoverDescription>
          </PopoverHeader>
          <PopoverDescription>
            „Einmal“: Jede Person bekommt sie nur ein einziges Mal, bis du die Regel aus- und wieder
            einschaltest oder den Text änderst.
          </PopoverDescription>
          <PopoverDescription>
            Newsletter, Verteiler und andere automatische Antworten bekommen nie eine.
          </PopoverDescription>
        </Dialog>
      </Popover>
    </PopoverTrigger>
  );
}

/**
 * One rule beside the list, in the look of a mail's reply (the user, 2026-12-21): a head with its
 * kind, on/off, delete and close; then a row each – its mailbox, which mails, when, its words or
 * where it goes – a mark before each, no boxes, no sentences. Typed where it stands, kept as one
 * leaves the field (no „Speichern“, no toast).
 */
function AutoRuleDetails({
  rule,
  mailboxes,
  labels,
  coveredBy,
  onSwitch,
  onDiscard,
  onClose,
  onDelete,
}: {
  /** The older rule of its mailbox doing the same: a blocker over its form (the user, 2026-12-21). */
  coveredBy: MailAutoRule | null;
  /** To that rule, this one left as it is. */
  onSwitch: (id: string) => void;
  /** This one gone, at once – it does nothing anyway. */
  onDiscard: () => void;
  rule: MailAutoRule;
  mailboxes: MailAccount[];
  labels: Map<string, string>;
  onClose: () => void;
  onDelete: () => void;
}) {
  const ui = useChat();
  const update = useUpdateMailAutoRule(ui.workspace.id);
  const [on, setOn] = useState(rule.on);
  const [match, setMatch] = useState(rule.match);
  const [value, setValue] = useState(rule.value);
  const [text, setText] = useState(rule.text);
  const [html, setHtml] = useState(rule.html);
  const textRef = useRef<RichFieldHandle>(null);
  // The format bar's place: at the column's foot, as a reply's (`MailCompose`).
  const [formatBar, setFormatBar] = useState<HTMLElement | null>(null);
  const [to, setTo] = useState(rule.to);
  const [againDays, setAgainDays] = useState(rule.againDays);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // Refused: which mails back as they were, the toast says why.
  const keep = (patch: Omit<Parameters<typeof update.mutate>[0], 'id'>) =>
    update.mutate(
      { id: rule.id, ...patch },
      {
        onError: (error) => {
          setMatch(rule.match);
          setValue(rule.value);
          fail(error);
        },
      },
    );
  const { label, icon: Icon } = ACTIONS[rule.action];
  const mailbox = labels.get(rule.accountId) ?? '';
  const MatchIcon = match === 'all' ? null : MATCH_ICON[match];
  return (
    <section aria-label={label} className="flex min-h-0 flex-1 flex-col">
      <header className={PAGE_HEADER}>
        <span className={rowMarkClass}>
          <Icon className="size-4 shrink-0 text-muted-foreground" />
        </span>
        <h2 className={cn(MAIL_SUBJECT, 'flex-1')}>{label}</h2>
        <Switch
          aria-label="An"
          isSelected={on}
          onChange={(next) => {
            setOn(next);
            keep({ on: next });
          }}
        />
        <Button variant="ghost" size="icon" aria-label="Löschen" title="Löschen" onPress={onDelete}>
          <TrashIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Schließen"
          title="Schließen (Esc)"
          onPress={onClose}
        >
          <XIcon />
        </Button>
      </header>
      {coveredBy && (
        // Never doubled (the user, 2026-12-21): said where one sees it, the way out beside it.
        <Alert>
          <WarningCircleIcon />
          <AlertTitle>Eine andere Regel deckt das bereits ab</AlertTitle>
          <AlertDescription>
            {`${ACTIONS[coveredBy.action].label} | ${mailAutoMatchLine(coveredBy)}${
              coveredBy.action === 'forward' ? ` | an ${coveredBy.to}` : ''
            }${coveredBy.on ? '' : ' | Aus'}`}
            <div className="flex gap-2 pt-2">
              <Button variant="outline" size="sm" onPress={onDiscard}>
                Verwerfen
              </Button>
              <Button size="sm" onPress={() => onSwitch(coveredBy.id)}>
                Zur Regel wechseln
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      <div className="mt-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pb-4">
        {/* Its mailbox: Post's sign as the mark (the user, 2026-12-21), its name a pill – a menu where there are more. */}
        <div className={ROW}>
          <Mark label="Postfach" icon={MailboxIcon} />
          {mailboxes.length > 1 ? (
            <DropdownMenuTrigger>
              <Button variant="secondary" size="sm" aria-label={`Postfach: ${mailbox}`}>
                {mailbox}
                <CaretDownIcon data-icon="inline-end" />
              </Button>
              <DropdownMenu aria-label="Postfach" placement="bottom start" className="w-max">
                {mailboxes.map((one) => (
                  <DropdownMenuItem
                    key={one.id}
                    id={one.id}
                    textValue={labels.get(one.id) ?? one.address}
                    onAction={() => keep({ accountId: one.id })}
                  >
                    {labels.get(one.id) ?? one.address}
                  </DropdownMenuItem>
                ))}
              </DropdownMenu>
            </DropdownMenuTrigger>
          ) : (
            <span className={buttonVariants({ variant: 'secondary', size: 'sm' })}>{mailbox}</span>
          )}
        </div>
        <div className={ROW}>
          <Mark label="Für" icon={FunnelSimpleIcon} />
          <ValueChoice
            label="Für welche Mails"
            value={match}
            onChange={(next) => {
              setMatch(next);
              keep({ match: next });
            }}
            segments={MATCH_SEGMENTS}
          />
        </div>
        {match !== 'all' && MatchIcon && (
          <div className={ROW}>
            <Mark
              label={MATCH_SEGMENTS.find((one) => one.value === match)!.label}
              icon={MatchIcon}
            />
            <TextField
              aria-label={MATCH_SEGMENTS.find((one) => one.value === match)?.label}
              value={value}
              onChange={setValue}
              onBlur={() => {
                if (value.trim() !== rule.value) keep({ value: value.trim() });
              }}
              className="min-w-0 flex-1"
            >
              <Input
                maxLength={MAX_MAIL_AUTO_VALUE}
                placeholder={MATCH_PLACEHOLDER[match]}
                className={BARE_FIELD}
              />
            </TextField>
          </div>
        )}
        {rule.action === 'reply' ? (
          <>
            <div className={ROW}>
              <Mark label="Zeitraum" icon={CalendarBlankIcon} />
              <PeriodPicker
                label="Von"
                none="Ab jetzt"
                value={rule.startsAt ? dayInput(new Date(rule.startsAt)) : null}
                onPick={(day) =>
                  keep({ startsAt: day ? new Date(`${day}T00:00`).toISOString() : null })
                }
              />
              <span className="text-sm text-muted-foreground">bis</span>
              <PeriodPicker
                label="Bis"
                none="Für immer"
                value={rule.endsAt ? dayInput(new Date(rule.endsAt)) : null}
                onPick={(day) =>
                  keep({ endsAt: day ? new Date(`${day}T23:59:59.999`).toISOString() : null })
                }
              />
            </div>
            {/* How soon the same sender gets it again (the user, 2026-12-21), what it means
                behind the info at its end. */}
            <div className={ROW}>
              <Mark label="Wieder antworten" icon={ClockCounterClockwiseIcon} />
              <ValueChoice
                label="Wieder antworten nach"
                value={String(againDays)}
                onChange={(next) => {
                  setAgainDays(Number(next));
                  keep({ againDays: Number(next) });
                }}
                segments={AGAIN_SEGMENTS}
              />
              <AgainInfo />
            </div>
            {/* Its words in a reply's own field (the user, 2026-12-21): fonts, colours, places,
                the format bar at the column's foot, the page's dots behind them – the rest of
                the column. Kept as one leaves it. */}
            <div
              className={cn(ROW, 'min-h-0 flex-1 cursor-text items-start')}
              onClick={(event) => {
                if (event.target === event.currentTarget) textRef.current?.focus();
              }}
            >
              <Mark label="Antwort" icon={TextAlignLeftIcon} />
              <InputGroup className="h-auto min-h-0 flex-1 flex-col self-stretch rounded-none border-0 dark:bg-transparent">
                <RichField
                  ref={textRef}
                  label="Antwort"
                  placeholder="Text der Antwort"
                  maxLength={MAX_MAIL_AUTO_TEXT}
                  value={text}
                  html={html}
                  styled
                  onChange={(next, written) => {
                    setText(next);
                    setHtml(written);
                  }}
                  onBlur={() => {
                    if (text.trim() !== rule.text || html !== rule.html)
                      keep({ text: text.trim(), html });
                  }}
                  barOpen
                  barTarget={formatBar}
                  fill
                />
              </InputGroup>
            </div>
          </>
        ) : (
          <div className={ROW}>
            <Mark label="Weiterleiten an" icon={ArrowBendUpRightIcon} />
            <TextField
              aria-label="Weiterleiten an"
              type="email"
              value={to}
              onChange={setTo}
              onBlur={() => {
                const next = to.trim().toLowerCase();
                if (next !== rule.to)
                  update.mutate(
                    { id: rule.id, to: next },
                    {
                      onError: (error) => {
                        setTo(rule.to);
                        fail(error);
                      },
                    },
                  );
              }}
              className="min-w-0 flex-1"
            >
              <Input placeholder="name@firma.de" className={BARE_FIELD} />
            </TextField>
          </div>
        )}
      </div>
      {/* The format bar's rows: at the column's foot whatever its height (`formatBar`). */}
      <div ref={setFormatBar} className="shrink-0" />
    </section>
  );
}

/**
 * Einstellungen › Automatisch (the user, 2026-12-21): what one's mailboxes do by themselves with
 * a mail that comes in – answer it, pass it on – as rows; one opened, its form in the right half.
 */
export function MailAutoRules({ accountId }: { accountId: string | undefined }) {
  const ui = useChat();
  const rules = useMailAutoRules(ui.workspace.id);
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  const remove = useDeleteMailAutoRule(ui.workspace.id);
  const [openId, setOpen] = useOpenRule();
  const [deleting, setDeleting] = useState<MailAutoRule | null>(null);
  if (!rules.data) return null;
  // On one mailbox (`?postfach=`, the head's „Postfach“ or its details' „Automatisch“): its own.
  const list = accountId ? rules.data.filter((rule) => rule.accountId === accountId) : rules.data;
  const labels = mailboxLabels(mailboxes);
  const open = list.find((each) => each.id === openId) ?? null;
  const actionsFor = (rule: MailAutoRule): MenuAction[] => [
    {
      label: 'Löschen',
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting(rule),
    },
  ];
  return (
    <>
      <ListSplit
        widthKey={SETTINGS_WIDTH}
        // Esc closes the open one, as a signature's.
        onListKeyDown={(event) => {
          if (event.key === 'Escape' && open) setOpen(null);
        }}
        list={
          list.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle role="heading" aria-level={2}>
                  Noch keine Regel
                </EmptyTitle>
                <EmptyDescription>
                  Antworte automatisch, wenn du weg bist, oder leite Mails weiter – für alle oder
                  nur für bestimmte Absender.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <NewAutoRuleButton accountId={accountId} />
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <AutoRuleHeader />
              <GridList
                aria-label="Regeln"
                className={pageRowsClass}
                onAction={(key) => setOpen(open?.id === key ? null : String(key))}
              >
                {list.map((rule) => (
                  <AutoRuleRow
                    key={rule.id}
                    rule={rule}
                    mailbox={labels.get(rule.accountId) ?? ''}
                    isOpen={rule.id === open?.id}
                    covered={!!mailAutoRuleCoveredBy(rule, rules.data)}
                    actions={actionsFor(rule)}
                  />
                ))}
              </GridList>
            </>
          )
        }
        detail={
          open && (
            <AutoRuleDetails
              key={open.id}
              rule={open}
              mailboxes={mailboxes}
              labels={labels}
              coveredBy={mailAutoRuleCoveredBy(open, rules.data)}
              onSwitch={setOpen}
              onDiscard={() =>
                remove.mutate(open.id, {
                  onSuccess: () => setOpen(null),
                  onError: (error) => ui.notify(error.message, 'danger'),
                })
              }
              onClose={() => setOpen(null)}
              onDelete={() => setDeleting(open)}
            />
          )
        }
      />
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`„${ACTIONS[deleting.action].label}“ löschen?`}
          description={`${labels.get(deleting.accountId) ?? ''} | ${mailAutoMatchLine(deleting)}`}
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => {
                if (deleting.id === openId) setOpen(null);
                setDeleting(null);
              },
              onError: (error) => ui.notify(error.message, 'danger'),
            })
          }
        />
      )}
    </>
  );
}
