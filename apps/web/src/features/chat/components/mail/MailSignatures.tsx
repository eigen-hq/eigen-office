import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  mailboxLabels,
  MAX_MAIL_SIGNATURE,
  MAX_MAIL_SIGNATURE_NAME,
  type MailAccount,
  type MailSignature,
} from '@slider/shared';
import {
  useAddMailSignature,
  useDeleteMailSignature,
  useMailAccounts,
  useMailSignatures,
  useUpdateMailAccount,
  useUpdateMailSignature,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import { openRowClass } from '@/lib/selection-classes';
import { useChat } from '../../hooks/useChat';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Avatar, AvatarFallback, AvatarGroup } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { initialsOf } from './MailAccounts';
import { ListSplit } from '../ListSplit';
import { SETTINGS_WIDTH } from '../../lib/settings-width';
import { HeadButton } from '@/components/head-button';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TextField } from '@/components/ui/text-field';
import { Textarea } from '@/components/ui/textarea';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { PlusIcon, SignatureIcon, TrashIcon, XIcon } from '@phosphor-icons/react';

/** Which signature stands open beside the list (`?offen=`), as a mailbox in its tab. */
const OPEN_PARAM = 'offen';

/** Its words in one line, for its row. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' | ').trim();

/** The open signature, set from anywhere on the tab (its row, „Neue Signatur“). */
function useOpenSignature() {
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
 * „Neue Signatur“ at the head of Einstellungen › Signaturen: one more, opened at once to be
 * written – it shows in the list, no toast.
 */
export function NewSignatureButton() {
  const ui = useChat();
  const add = useAddMailSignature(ui.workspace.id);
  const [, setOpen] = useOpenSignature();
  return (
    <HeadButton
      label="Neue Signatur"
      icon={PlusIcon}
      onPress={() =>
        add.mutate(
          { name: 'Neue Signatur', text: '' },
          {
            onSuccess: (made) => setOpen(made.id),
            onError: (error) => ui.notify(error.message, 'danger'),
          },
        )
      }
    />
  );
}

/** Its columns, the head's over the rows' (the user, 2026-12-20): name, where it is the own, its words. */
const COLUMNS = {
  name: 'w-48 min-w-0 truncate',
  mailboxes: 'w-56 min-w-0 truncate',
  text: 'min-w-0 flex-1 justify-end truncate text-right',
};

/** „Name“, „Standard bei“, „Inhalt“ over the rows, as Post's list. */
function SignatureHeader() {
  return (
    <ListHeader className="flex gap-3">
      {/* Over the rows' mark, so each name stands over its column. */}
      <span aria-hidden className={rowMarkClass} />
      <ColumnLabel label="Name" className={COLUMNS.name} />
      <ColumnLabel label="Standard bei" className={COLUMNS.mailboxes} />
      <ColumnLabel label="Inhalt" className={COLUMNS.text} />
      <span aria-hidden className="w-7 shrink-0" />
    </ListHeader>
  );
}

/** A signature as a page row (32px, level with Post's): its name, where it is the own, its words. */
function SignatureRow({
  signature,
  mailboxes,
  text,
  isOpen,
  actions,
}: {
  signature: MailSignature;
  /** The mailboxes taking it as their own: their names. */
  mailboxes: string[];
  text: string;
  isOpen: boolean;
  actions: MenuAction[];
}) {
  const menu = useRowMenu();
  return (
    <GridListItem
      id={signature.id}
      textValue={signature.name}
      {...menu.props}
      className={cn(
        pageRowClass,
        'flex cursor-pointer gap-3',
        ROW_MENU_CLASS,
        isOpen && openRowClass,
      )}
    >
      <span className={rowMarkClass}>
        <SignatureIcon className="size-4 shrink-0 text-muted-foreground" />
      </span>
      <span className={cn('text-sm font-medium', COLUMNS.name)}>{signature.name}</span>
      {/* Each mailbox's picture, as in „Postfächer“; its whole name on hover (the user). */}
      <span className={cn('flex items-center', COLUMNS.mailboxes)}>
        {mailboxes.length === 0 ? (
          <span className={cn('truncate text-sm', !isOpen && 'text-muted-foreground')}>
            Keinem Postfach
          </span>
        ) : (
          <AvatarGroup>
            {mailboxes.map((name) => (
              <TooltipTrigger key={name}>
                <Avatar size="sm" role="img" aria-label={name} className={SQUARE_AVATAR}>
                  <AvatarFallback>{initialsOf(name)}</AvatarFallback>
                </Avatar>
                <Tooltip>{name}</Tooltip>
              </TooltipTrigger>
            ))}
          </AvatarGroup>
        )}
      </span>
      <span className={cn('text-sm', COLUMNS.text, !isOpen && 'text-muted-foreground')}>
        {text}
      </span>
      <ActionMenu
        label={`Aktionen für „${signature.name}“`}
        actions={actions}
        triggerSize="icon-sm"
      />
      {menu.at && (
        <ActionContextMenu
          label={`Aktionen für „${signature.name}“`}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </GridListItem>
  );
}

/**
 * One signature beside the list: its name and words typed where they stand, kept as one leaves
 * the field (no „Speichern“, no toast); below, the mailboxes it is the own of – ticked here, it is
 * that mailbox's (the one it had before goes).
 */
function SignatureDetails({
  signature,
  mailboxes,
  labels,
  onClose,
  onDelete,
}: {
  signature: MailSignature;
  mailboxes: MailAccount[];
  labels: Map<string, string>;
  onClose: () => void;
  onDelete: () => void;
}) {
  const ui = useChat();
  const update = useUpdateMailSignature(ui.workspace.id);
  const setMailbox = useUpdateMailAccount(ui.workspace.id);
  const boxId = useId();
  const [name, setName] = useState(signature.name);
  const [text, setText] = useState(signature.text);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const keep = (patch: { name?: string; text?: string }) =>
    update.mutate({ id: signature.id, ...patch }, { onError: fail });
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 items-start gap-3">
        <Avatar size="lg" className={SQUARE_AVATAR}>
          <AvatarFallback>
            <SignatureIcon />
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate font-semibold">{signature.name}</h2>
          <span className="truncate text-sm text-muted-foreground">
            {signature.mailboxes.length === 0
              ? 'Bei keinem Postfach Standard'
              : `Standard bei ${signature.mailboxes.map((id) => labels.get(id) ?? id).join(', ')}`}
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
              <CardTitle>Signatur</CardTitle>
              <CardDescription>Steht unter jeder Mail, die mit ihr hinausgeht.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <TextField
                value={name}
                onChange={setName}
                onBlur={() => {
                  const next = name.trim();
                  if (!next) return setName(signature.name);
                  if (next !== signature.name) keep({ name: next });
                }}
              >
                <Label>Name</Label>
                <Input maxLength={MAX_MAIL_SIGNATURE_NAME} />
              </TextField>
              <TextField
                value={text}
                onChange={setText}
                onBlur={() => {
                  if (text.trim() !== signature.text) keep({ text: text.trim() });
                }}
              >
                <Label>Text</Label>
                <Textarea
                  rows={5}
                  maxLength={MAX_MAIL_SIGNATURE}
                  placeholder={'Viele Grüße\nName, Firma, Telefon'}
                />
              </TextField>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Standard für</CardTitle>
              <CardDescription>
                Jedes Postfach hat eine Signatur. Hier angehakt, ist es diese.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {mailboxes.map((mailbox) => (
                <Field key={mailbox.id} orientation="horizontal">
                  <Checkbox
                    id={`${boxId}-${mailbox.id}`}
                    isSelected={mailbox.signatureId === signature.id}
                    aria-label={`Standard für ${labels.get(mailbox.id) ?? mailbox.address}`}
                    onChange={(on) =>
                      setMailbox.mutate(
                        { id: mailbox.id, signatureId: on ? signature.id : null },
                        { onError: fail },
                      )
                    }
                  />
                  <FieldLabel htmlFor={`${boxId}-${mailbox.id}`}>
                    {labels.get(mailbox.id) ?? mailbox.address}
                  </FieldLabel>
                </Field>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

/**
 * Einstellungen › Signaturen (the user, 2026-12-20): one's signatures as rows, two lines high,
 * as the mailboxes in theirs – as many as one likes; one opened, its details in the right half.
 * Each mailbox has one as its own (`MailAccount.signatureId`).
 */
export function MailSignatures() {
  const ui = useChat();
  const signatures = useMailSignatures(ui.workspace.id);
  const mailboxes = useMailAccounts(ui.workspace.id).data ?? [];
  const remove = useDeleteMailSignature(ui.workspace.id);
  const [openId, setOpen] = useOpenSignature();
  const [deleting, setDeleting] = useState<MailSignature | null>(null);
  if (!signatures.data) return null;
  const list = signatures.data;
  const labels = mailboxLabels(mailboxes);
  const open = list.find((each) => each.id === openId) ?? null;
  const mailboxesOf = (signature: MailSignature) =>
    signature.mailboxes.map((id) => labels.get(id) ?? id);
  const actionsFor = (signature: MailSignature): MenuAction[] => [
    {
      label: 'Löschen',
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting(signature),
    },
  ];
  return (
    <>
      <ListSplit
        widthKey={SETTINGS_WIDTH}
        // Esc closes the open one, as a mail's.
        onListKeyDown={(event) => {
          if (event.key === 'Escape' && open) setOpen(null);
        }}
        list={
          list.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle role="heading" aria-level={2}>
                  Noch keine Signatur
                </EmptyTitle>
                <EmptyDescription>
                  Leg so viele an, wie du brauchst – jedes Postfach nimmt eine davon.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <NewSignatureButton />
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <SignatureHeader />
              <GridList
                aria-label="Signaturen"
                className={pageRowsClass}
                onAction={(key) => setOpen(open?.id === key ? null : String(key))}
              >
                {list.map((signature) => (
                  <SignatureRow
                    key={signature.id}
                    signature={signature}
                    mailboxes={mailboxesOf(signature)}
                    text={oneLine(signature.text) || 'Noch ohne Text'}
                    isOpen={signature.id === open?.id}
                    actions={actionsFor(signature)}
                  />
                ))}
              </GridList>
            </>
          )
        }
        detail={
          open && (
            <SignatureDetails
              key={open.id}
              signature={open}
              mailboxes={mailboxes}
              labels={labels}
              onClose={() => setOpen(null)}
              onDelete={() => setDeleting(open)}
            />
          )
        }
      />
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`„${deleting.name}“ löschen?`}
          description={
            deleting.mailboxes.length > 0
              ? 'Die Postfächer, bei denen sie Standard ist, haben dann keine Signatur.'
              : 'Sie steht bei keinem Postfach.'
          }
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
