import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  mailAutoMatchLine,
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
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { openRowClass } from '@/lib/selection-classes';
import { dayValue } from '@/lib/date-values';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SegmentedControl } from '@/components/segmented-control';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateFieldGroup, DateInput } from '@/components/ui/date-field';
import { DatePicker, DatePickerButton, DatePickerContent } from '@/components/ui/date-picker';
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import { Textarea } from '@/components/ui/textarea';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { useSender } from '../../hooks/useSender';
import { ROW_MENU_CLASS, useRowMenu } from '../../hooks/useRowMenu';
import { dayInput } from '../../lib/later';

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
function stateOf(rule: MailAutoRule, now = Date.now()): { line: string; active: boolean } {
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
  const ui = useSender();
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
      triggerIcon={PlusIcon}
      actions={(['reply', 'forward'] as const).map((action) => {
        const { label, icon: Icon } = ACTIONS[action];
        return { label, icon: <Icon />, onSelect: () => make(action) };
      })}
    />
  );
}

/** Its columns, the head's over the rows': what, which mailbox, for which mails, what it does. */
const COLUMNS = {
  mailbox: 'w-40 min-w-0 truncate',
  match: 'w-48 min-w-0 truncate',
  does: 'min-w-0 flex-1 truncate',
  state: 'w-20 min-w-0 truncate',
};

function AutoRuleHeader() {
  return (
    <ListHeader className="flex gap-3">
      <span aria-hidden className={rowMarkClass} />
      <ColumnLabel label="Postfach" className={COLUMNS.mailbox} />
      <ColumnLabel label="Für" className={COLUMNS.match} />
      <ColumnLabel label="Tut" className={COLUMNS.does} />
      <ColumnLabel label="Status" className={COLUMNS.state} />
      <span aria-hidden className="w-7 shrink-0" />
    </ListHeader>
  );
}

function AutoRuleRow({
  rule,
  mailbox,
  isOpen,
  actions,
}: {
  rule: MailAutoRule;
  mailbox: string;
  isOpen: boolean;
  actions: MenuAction[];
}) {
  const menu = useRowMenu();
  const { label, icon: Icon } = ACTIONS[rule.action];
  const state = stateOf(rule);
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
      <span className={cn('text-sm font-medium', COLUMNS.mailbox)}>{mailbox}</span>
      <span className={cn('text-sm', COLUMNS.match)}>{mailAutoMatchLine(rule)}</span>
      <span className={cn('text-sm', COLUMNS.does, muted)}>{doesLine(rule)}</span>
      <span className={cn('text-sm', COLUMNS.state, !state.active && muted)}>{state.line}</span>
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

/**
 * One rule beside the list: typed where it stands, kept as one leaves the field (no „Speichern“,
 * no toast) – on or off, its mailbox, which mails, then its answer and time or where it goes.
 */
function AutoRuleDetails({
  rule,
  mailboxes,
  labels,
  onClose,
  onDelete,
}: {
  rule: MailAutoRule;
  mailboxes: MailAccount[];
  labels: Map<string, string>;
  onClose: () => void;
  onDelete: () => void;
}) {
  const ui = useSender();
  const update = useUpdateMailAutoRule(ui.workspace.id);
  const switchId = useId();
  const [on, setOn] = useState(rule.on);
  const [match, setMatch] = useState(rule.match);
  const [value, setValue] = useState(rule.value);
  const [text, setText] = useState(rule.text);
  const [to, setTo] = useState(rule.to);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const keep = (patch: Omit<Parameters<typeof update.mutate>[0], 'id'>) =>
    update.mutate({ id: rule.id, ...patch }, { onError: fail });
  const { label, icon: Icon } = ACTIONS[rule.action];
  const mailbox = labels.get(rule.accountId) ?? '';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 items-start gap-3">
        <Avatar size="lg" className={SQUARE_AVATAR}>
          <AvatarFallback>
            <Icon />
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate font-semibold">{label}</h2>
          <span className="truncate text-sm text-muted-foreground">
            {`${mailbox} | ${mailAutoMatchLine({ match, value })}`}
          </span>
        </div>
        <Button variant="ghost" size="icon" aria-label="Löschen" onPress={onDelete}>
          <TrashIcon />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Schließen" onPress={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Regel</CardTitle>
              <CardDescription>
                Gilt für Mails, die neu im Posteingang ankommen – solange Post das Postfach abruft.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>An</FieldTitle>
                  <FieldDescription id={`${switchId}-description`}>
                    Aus, bleibt sie hier und tut nichts.
                  </FieldDescription>
                </FieldContent>
                <Switch
                  id={switchId}
                  aria-label="An"
                  aria-describedby={`${switchId}-description`}
                  isSelected={on}
                  onChange={(next) => {
                    setOn(next);
                    keep({ on: next });
                  }}
                />
              </Field>
              {mailboxes.length > 1 && (
                <Select value={rule.accountId} onChange={(key) => keep({ accountId: String(key) })}>
                  <Label>Postfach</Label>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {mailboxes.map((one) => (
                        <SelectItem key={one.id} id={one.id}>
                          {labels.get(one.id) ?? one.address}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
              <div className="flex flex-col gap-2">
                <Label>Für</Label>
                <SegmentedControl
                  label="Für welche Mails"
                  value={match}
                  onChange={(next) => {
                    setMatch(next);
                    keep({ match: next });
                  }}
                  segments={MATCH_SEGMENTS}
                />
              </div>
              {match !== 'all' && (
                <TextField
                  aria-label={MATCH_SEGMENTS.find((one) => one.value === match)?.label}
                  value={value}
                  onChange={setValue}
                  onBlur={() => {
                    if (value.trim() !== rule.value) keep({ value: value.trim() });
                  }}
                >
                  <Input maxLength={MAX_MAIL_AUTO_VALUE} placeholder={MATCH_PLACEHOLDER[match]} />
                </TextField>
              )}
            </CardContent>
          </Card>
          {rule.action === 'reply' ? (
            <Card>
              <CardHeader>
                <CardTitle>Antwort</CardTitle>
                <CardDescription>
                  Jeder Absender bekommt sie einmal in vier Tagen, darunter die Signatur des
                  Postfachs. Nie an Newsletter, Listen oder andere automatische Antworten. Passen
                  mehrere Antworten, geht die genaueste: Absender vor Domain vor Betreff vor allen.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <TextField
                  value={text}
                  onChange={setText}
                  onBlur={() => {
                    if (text.trim() !== rule.text) keep({ text: text.trim() });
                  }}
                >
                  <Label>Text</Label>
                  <Textarea rows={6} maxLength={MAX_MAIL_AUTO_TEXT} />
                </TextField>
                <div className="flex flex-wrap gap-4">
                  <DatePicker
                    value={dayValue(rule.startsAt ? dayInput(new Date(rule.startsAt)) : null)}
                    onChange={(day) =>
                      keep({
                        startsAt: day ? new Date(`${day.toString()}T00:00`).toISOString() : null,
                      })
                    }
                  >
                    <Label>Von</Label>
                    <DateFieldGroup>
                      <DateInput />
                      <DatePickerButton />
                    </DateFieldGroup>
                    <DatePickerContent />
                  </DatePicker>
                  <DatePicker
                    value={dayValue(rule.endsAt ? dayInput(new Date(rule.endsAt)) : null)}
                    onChange={(day) =>
                      keep({
                        endsAt: day
                          ? new Date(`${day.toString()}T23:59:59.999`).toISOString()
                          : null,
                      })
                    }
                  >
                    <Label>Bis</Label>
                    <DateFieldGroup>
                      <DateInput />
                      <DatePickerButton />
                    </DateFieldGroup>
                    <DatePickerContent />
                  </DatePicker>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Weiterleiten an</CardTitle>
                <CardDescription>
                  Mit Anhängen. Wer darauf antwortet, schreibt dem Absender. Passen mehrere
                  Weiterleitungen, gehen alle.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <TextField
                  aria-label="Adresse"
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
                >
                  <Input placeholder="name@firma.de" />
                </TextField>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Einstellungen › Automatisch (the user, 2026-12-21): what one's mailboxes do by themselves with
 * a mail that comes in – answer it, pass it on – as rows; one opened, its form in the right half.
 */
export function MailAutoRules({ accountId }: { accountId: string | undefined }) {
  const ui = useSender();
  const rules = useMailAutoRules(ui.workspace.id);
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  const remove = useDeleteMailAutoRule(ui.workspace.id);
  const [openId, setOpen] = useOpenRule();
  const [deleting, setDeleting] = useState<MailAutoRule | null>(null);
  if (!rules.data) return null;
  const list = rules.data;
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
    <div className="flex min-h-0 flex-1 gap-4">
      <div
        className={cn(
          'flex min-h-0 min-w-0 flex-col overflow-y-auto',
          open ? 'w-1/2 shrink-0' : 'flex-1',
        )}
        // Esc closes the open one, as a signature's.
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) setOpen(null);
        }}
      >
        {list.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Noch keine Regel
              </EmptyTitle>
              <EmptyDescription>
                Antworte automatisch, wenn du weg bist, oder leite Mails weiter – für alle oder nur
                für bestimmte Absender.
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
                  actions={actionsFor(rule)}
                />
              ))}
            </GridList>
          </>
        )}
      </div>
      {open && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <AutoRuleDetails
            key={open.id}
            rule={open}
            mailboxes={mailboxes}
            labels={labels}
            onClose={() => setOpen(null)}
            onDelete={() => setDeleting(open)}
          />
        </div>
      )}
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
    </div>
  );
}
