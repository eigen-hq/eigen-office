import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { MAX_MAIL_TEXT, type MailUpload } from '@slider/shared';
import {
  useMailAccounts,
  useMailAddressBook,
  useMailThread,
  useMailSignatures,
  useSendMail,
  useTakeBackMail,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import { cn } from '@/lib/utils';
import {
  draftFor,
  draftKeys,
  dropDraft,
  setDraft,
  useDrafts,
  useWritingHere,
  type DraftTarget,
} from '@/lib/drafts';
import { isModEnter } from '@/lib/keyboard';
import { HeadButton } from '@/components/head-button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FileDropHint } from '@/features/attachments';
import { useMailListLook } from '../../hooks/useMailListLook';
import { useMailUploads } from '../../hooks/useMailUploads';
import { useMailView, useMailSplit } from '../../hooks/useMailView';
import { useChat } from '../../hooks/useChat';
import { NEW_MAIL } from '../../lib/mail';
import { addressesIn, MAIL_ADDRESS, whenItGoes } from '../../lib/mail-address';
import { signatureText } from '../../lib/mail-signature';
import { takeHandedFiles } from '../../lib/mail-handoff';
import { MAIL_SUBJECT, PAGE_HEADER } from '../../lib/title';
import { AddressField } from './AddressField';
import { MailUploads } from './MailUploads';
import { SendMailButton } from './SendMailButton';
import { BarActions } from '@/components/bar-actions';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { useInBar } from '@/lib/path-end';
import { SignatureChoice } from './SignatureChoice';
import { overlayOpen } from '@/lib/overlays';
import { Button, LinkButton } from '@/components/ui/button';
import { FileTrigger } from '@/components/ui/file-trigger';
import { ButtonGroup } from '@/components/ui/button-group';
import { Input } from '@/components/ui/input';
import { Field, FieldTitle } from '@/components/ui/field';
import { Badge } from '@/components/ui/badge';
import { InputGroup } from '@/components/ui/input-group';
import { RichField, type RichFieldHandle } from '../RichField';
import { UserAvatar } from '@/components/user-avatar';
import { rowMarkClass } from '@/lib/page-row';
import {
  ArrowUUpRightIcon,
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  CopyIcon,
  EyeSlashIcon,
  PaperclipIcon,
  PencilSimpleIcon,
  PencilSimpleLineIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';

interface Addresses {
  to: string[];
  cc: string[];
  bcc: string[];
}

/** What keeps a mail from going: none to send to, an address that is none, no words. */
function mailRefusal(
  { to, cc, bcc }: Addresses,
  text: string,
): { field: 'to' | 'text'; text: string } | null {
  if (to.length === 0) return { field: 'to', text: 'Gib an, an wen sie geht.' };
  const wrong = [...to, ...cc, ...bcc].find((one) => !MAIL_ADDRESS.test(one));
  if (wrong) return { field: 'to', text: `„${wrong}“ ist keine E-Mail-Adresse.` };
  if (Math.max(to.length, cc.length, bcc.length) > 50)
    return { field: 'to', text: 'An höchstens 50 Adressen auf einmal.' };
  if (!text.trim()) return { field: 'text', text: 'Schreib etwas.' };
  return null;
}

const joined = (addresses: string[]) => addresses.join(', ');

/** „Neue Mail“ in the mail page's head: the form in the pane where an opened mail stands. */
export function NewMailButton() {
  const ui = useChat();
  const { search } = useLocation();
  return (
    <HeadButton
      href={`${ui.mailThreadPath(NEW_MAIL)}${search}`}
      label="Neue Mail"
      icon={PencilSimpleLineIcon}
    />
  );
}

/** A head line's sign where a picture stands, as on a mail and its reply (`ReplyRecipients`). */
function Mark({ label, icon: Icon }: { label: string; icon: PhosphorIcon }) {
  return (
    <span className={rowMarkClass} role="img" aria-label={label} title={label}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
}

/** The addresses typed where they stand, no field's frame – as in a reply. */
const BARE_ADDRESSES =
  'border-0 px-0 focus-within:ring-0 has-data-[slot=combobox-chip]:px-0 dark:bg-transparent';

/**
 * A new mail, written in the page where an opened one stands (beside the list, or as the page):
 * from which mailbox (the list's, picked where there are several), to whom, its subject, its
 * words. ⌘↵ or „Senden“ sends – at once said so, closed; refused, it comes back with the reason.
 * What is typed is the workspace's one draft of a new mail (`mail-new:<workspace>`, „Entwürfe“),
 * on every device.
 */
export function MailCompose() {
  const ui = useChat();
  const navigate = useNavigate();
  const view = useMailView();
  const { search } = useLocation();
  const workspaceId = ui.workspace.id;
  const accounts = useMailAccounts(workspaceId).data;
  const book = useMailAddressBook(workspaceId).data;
  const send = useSendMail(workspaceId);
  const takeBack = useTakeBackMail(workspaceId);
  const [look] = useMailListLook();
  const key = draftKeys.newMail(workspaceId);
  useWritingHere(key);
  const kept = draftFor(key);
  const keptTarget = kept?.target?.kind === 'mail-new' ? kept.target : null;
  const [to, setToState] = useState(() => addressesIn(keptTarget?.to ?? ''));
  const [cc, setCcState] = useState(() => addressesIn(keptTarget?.cc ?? ''));
  const [bcc, setBccState] = useState(() => addressesIn(keptTarget?.bcc ?? ''));
  // Passed on: that mail's attachments go along – shown under the subject, droppable.
  const [forward, setForward] = useState(keptTarget?.forward ?? null);
  const forwarded = useMailThread(workspaceId, forward?.threadId ?? '').data?.messages.find(
    (message) => message.id === forward?.messageId,
  );
  // Cc and Bcc open where one asked for them, or where the draft has some.
  const [copies, setCopies] = useState(() => !!(keptTarget?.cc || keptTarget?.bcc));
  // The fields as they are this moment – what ⌘↵ with a half-typed address sends.
  const latest = useRef<Addresses>({ to, cc, bcc });
  useEffect(() => {
    latest.current = { to, cc, bcc };
  }, [to, cc, bcc]);
  const [subject, setSubject] = useState(keptTarget?.subject ?? '');
  const [text, setText] = useState(kept?.text ?? '');
  // The words as written with fonts and colours – `null`: `text` alone.
  const [html, setHtml] = useState<string | null>(kept?.html ?? null);
  const [picked, setPicked] = useState(keptTarget?.accountId ?? '');
  // The signature for this mail (`SignatureChoice`): not picked, the mailbox's.
  const [signatureId, setSignatureId] = useState<string | null | undefined>(
    keptTarget?.signatureId,
  );
  const signatures = useMailSignatures(workspaceId).data;
  const [refusal, setRefusal] = useState<{ field: 'to' | 'text'; text: string } | null>(null);
  // The mailbox: the one picked for this mail, else the list's tab.
  const from =
    accounts?.find((each) => each.id === picked) ?? view.account ?? accounts?.[0] ?? null;
  const ids = {
    from: useId(),
    to: useId(),
    cc: useId(),
    bcc: useId(),
    subject: useId(),
    error: useId(),
  };
  const split = useMailSplit();
  const toRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<RichFieldHandle>(null);
  // Where the format bar stands: the column's bottom rows, in line with its fields.
  const [formatBar, setFormatBar] = useState<HTMLElement | null>(null);

  interface Fields {
    accountId: string;
    to: string;
    cc: string;
    bcc: string;
    subject: string;
    /** `SignatureChoice`'s: not there, the mailbox's. */
    signatureId?: string | null;
  }
  // The files put on it, as the draft keeps them now.
  const keptUploads = (): MailUpload[] => {
    const target = draftFor(key)?.target;
    return target?.kind === 'mail-new' ? (target.uploads ?? []) : [];
  };
  const targetOf = (fields: Fields, along = forward, files = keptUploads()): DraftTarget => ({
    kind: 'mail-new',
    workspaceId,
    ...fields,
    forward: along,
    uploads: files,
  });
  const keep = (
    next: Partial<Fields & { text: string; html: string | null }>,
    along = forward,
    files = keptUploads(),
  ) => {
    const fields = {
      accountId: next.accountId ?? picked,
      to: next.to ?? joined(latest.current.to),
      cc: next.cc ?? joined(latest.current.cc),
      bcc: next.bcc ?? joined(latest.current.bcc),
      subject: next.subject ?? subject,
      signatureId: 'signatureId' in next ? next.signatureId : signatureId,
    };
    setDraft(
      key,
      next.text ?? text,
      targetOf(fields, along, files),
      next.html !== undefined ? next.html : html,
    );
  };
  const setAddresses = (field: keyof Addresses, addresses: string[]) => {
    latest.current = { ...latest.current, [field]: addresses };
    ({ to: setToState, cc: setCcState, bcc: setBccState })[field](addresses);
    if (field === 'to' && refusal?.field === 'to') setRefusal(null);
    keep({ [field]: joined(addresses) });
  };

  // Written on another device or tab: in the form, unless one typed on here – its „Von“ too.
  const stored = useDrafts()[key];
  const storedTarget = stored?.target?.kind === 'mail-new' ? stored.target : null;
  // Files put on it (picked, dropped, pasted): up at once, kept with the draft.
  const uploads = storedTarget?.uploads ?? [];
  const files = useMailUploads({
    accountId: from?.id ?? '',
    uploads,
    onChange: (next) => keep({}, forward, next),
    notify: ui.notify,
  });
  // Files handed from Cloud („Per Mail senden“): on as they arrive, once the mailbox is known.
  const addFiles = useRef(files.add);
  useEffect(() => {
    addFiles.current = files.add;
  });
  const fromId = from?.id;
  const notify = ui.notify;
  useEffect(() => {
    if (!fromId) return;
    for (const file of takeHandedFiles()) {
      file.then(
        (one) => addFiles.current([one]),
        (error: unknown) => notify(error instanceof Error ? error.message : 'Fehler', 'danger'),
      );
    }
  }, [fromId, notify]);
  const [dropping, setDropping] = useState(false);
  const storedFields = JSON.stringify([
    storedTarget?.accountId ?? '',
    joined(addressesIn(storedTarget?.to ?? '')),
    joined(addressesIn(storedTarget?.cc ?? '')),
    joined(addressesIn(storedTarget?.bcc ?? '')),
    storedTarget?.subject ?? '',
    stored?.text ?? '',
  ]);
  const [seen, setSeen] = useState(storedFields);
  if (storedFields !== seen) {
    setSeen(storedFields);
    if (JSON.stringify([picked, joined(to), joined(cc), joined(bcc), subject, text]) === seen) {
      // A mailbox gone meanwhile: `from` falls back to the list's, as for a kept draft.
      setPicked(storedTarget?.accountId ?? '');
      setToState(addressesIn(storedTarget?.to ?? ''));
      setCcState(addressesIn(storedTarget?.cc ?? ''));
      setBccState(addressesIn(storedTarget?.bcc ?? ''));
      if (storedTarget?.cc || storedTarget?.bcc) setCopies(true);
      setSubject(storedTarget?.subject ?? '');
      setSignatureId(storedTarget?.signatureId);
      setText(stored?.text ?? '');
      setHtml(stored?.html ?? null);
    }
  }

  // The caret where one starts: to whom, else the words.
  const ready = accounts !== undefined && accounts.length > 0;
  useEffect(() => {
    if (!ready) return;
    if (latest.current.to.length > 0) textRef.current?.focus();
    else toRef.current?.focus({ preventScroll: true });
  }, [ready]);

  // Esc closes it, back to the list (in a field it lets go of the field first).
  const closeHref = `${ui.mailPath}${search}`;
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (isTextTarget(event.target)) return;
      if (overlayOpen()) return;
      event.preventDefault();
      void navigate(closeHref);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, closeHref]);

  const submit = () => {
    if (!from) return;
    const addresses = latest.current;
    const refused = mailRefusal(addresses, text);
    setRefusal(refused);
    if (refused) {
      if (refused.field === 'to') toRef.current?.focus();
      else textRef.current?.focus();
      return;
    }
    const delay = look.delay;
    const mail = {
      accountId: from.id,
      ...addresses,
      subject: subject.trim(),
      text,
      rich: true,
      // Written with fonts and colours: its HTML part as written (the user, 2026-12-20).
      ...(html ? { html } : {}),
      delay,
      ...(forward ? { forward } : {}),
      uploads,
      ...(signatureId !== undefined && { signatureId }),
    };
    const fields = {
      accountId: picked,
      to: joined(addresses.to),
      cc: joined(addresses.cc),
      bcc: joined(addresses.bcc),
      subject,
      signatureId,
    };
    // Back in the form, if one is still at the list it closed to.
    const reopen = () => {
      if (window.location.pathname === ui.mailPath)
        void navigate(`${ui.mailThreadPath(NEW_MAIL)}${search}`);
    };
    dropDraft(key);
    if (delay === 0) ui.notify('Mail gesendet');
    void navigate(closeHref);
    send.mutateAsync(mail).then(
      ({ threadId, message }) => {
        if (message.outbox?.state !== 'queued') return;
        // In the outbox: taken back from the toast, it comes back into the form as it was.
        ui.notify(
          `Im Postausgang – geht ${whenItGoes(message.outbox.at, Date.now())} raus`,
          'neutral',
          {
            label: 'Rückgängig',
            run: () =>
              // The form is long closed: a `mutate` of its own would tell it nothing any more.
              void takeBack.mutateAsync({ threadId, messageId: message.id }).then(
                (taken) => {
                  // Its files back as files put on it (passed-on ones too).
                  setDraft(
                    key,
                    taken.text,
                    targetOf(
                      {
                        accountId: fields.accountId,
                        to: joined(taken.to),
                        cc: joined(taken.cc),
                        bcc: joined(taken.bcc),
                        subject: taken.subject,
                        signatureId:
                          taken.signatureId === (from?.signatureId ?? null)
                            ? undefined
                            : taken.signatureId,
                      },
                      null,
                      taken.uploads,
                    ),
                    taken.html,
                  );
                  reopen();
                },
                (error: Error) => ui.notify(error.message, 'danger'),
              ),
          },
        );
      },
      // Refused by the server or the mailbox's: back as it was.
      (error: Error) => {
        setDraft(key, text, targetOf(fields, forward, uploads), html);
        ui.notify(`Nicht gesendet: ${error.message}`, 'danger');
        reopen();
      },
    );
  };

  const onFieldKey = (event: KeyboardEvent<HTMLElement>) => {
    if (isModEnter(event)) {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  const header = (
    <header className={PAGE_HEADER}>
      {/* In the fields' column of marks (`rowMarkClass`): over „@“, its title over the names. */}
      <span className={rowMarkClass}>
        <PencilSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className={MAIL_SUBJECT}>{subject.trim() || 'Neue Mail'}</h1>
      </div>
      {/* Its clip and delete in the head (the user, 2026-12-20); a phone has them in the bar beside
          the folded one. „Senden“ stays up here: over the keyboard that bar is gone. */}
      {from && (
        <BarActions>
          <DraftActions
            onFiles={files.add}
            // Gone at once, closed with it – „Rückgängig“ brings it back (the user, 2026-12-20).
            onDelete={() => {
              const was = draftFor(key);
              dropDraft(key);
              void navigate(closeHref);
              ui.notify('Entwurf gelöscht', 'neutral', {
                label: 'Rückgängig',
                run: () => {
                  if (was) setDraft(key, was.text, was.target, was.html ?? null);
                  void navigate(`${ui.mailThreadPath(NEW_MAIL)}${search}`);
                },
              });
            }}
          />
        </BarActions>
      )}
      {from && !split && <SendMailButton />}
      <Button
        aria-label="Schließen"
        title="Schließen (Esc)"
        size="icon"
        onPress={() => void navigate(closeHref)}
        variant="ghost"
        // A phone has its button back over it (`PageBackRow`).
        className="max-sm:hidden"
      >
        <XIcon />
      </Button>
    </header>
  );

  if (accounts === undefined) return <section aria-label="Neue Mail">{header}</section>;
  if (accounts.length === 0 || !from) {
    return (
      <section aria-label="Neue Mail" className="flex min-h-0 flex-1 flex-col gap-3">
        {header}
        <div className="m-auto">
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                Kein Postfach
              </EmptyTitle>
              <EmptyDescription>
                Verbinde ein Postfach, dann schreibst du hier Mails – von deiner Adresse aus.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <LinkButton href={ui.newMailboxPath} variant="outline" size="lg">
                Neues Postfach
                <PlusIcon data-icon="inline-end" />
              </LinkButton>
            </EmptyContent>
          </Empty>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Neue Mail"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDropping(false);
        files.add([...event.dataTransfer.files]);
      }}
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      {header}
      <form
        aria-label="Neue Mail"
        data-mail-new
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        // Its fields as shadcn ships them, one under the other; files held over it: where they go.
        className="relative flex min-h-0 flex-1 flex-col gap-3"
      >
        {dropping && <FileDropHint />}
        {/* Its head as a mail's (the user, 2026-12-20): one's own picture before „Von“, a sign
            before An, Cc, Bcc, the people as pills; the chevron opens Cc and Bcc. */}
        <div className="flex min-w-0 flex-col">
          <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
            <span className={rowMarkClass} title="Von">
              <UserAvatar author={ui.me} size="sm" nativeTitle={false} />
            </span>
            {accounts.length > 1 ? (
              <Select
                aria-label="Von"
                className="max-w-full"
                value={from.id}
                onChange={(key) => {
                  const id = String(key);
                  setPicked(id);
                  // Another mailbox: its own signature.
                  setSignatureId(undefined);
                  keep({ accountId: id, signatureId: undefined });
                }}
              >
                <SelectTrigger id={ids.from} onKeyDown={onFieldKey} size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} id={account.id}>
                        {`${view.labels.get(account.id) ?? account.address} | ${account.address}`}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            ) : (
              <output id={ids.from} className="truncate text-sm text-muted-foreground">
                {from.address}
              </output>
            )}
          </div>
          <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
            <Mark label="An" icon={AtIcon} />
            <AddressField
              inputRef={toRef}
              id={ids.to}
              book={book}
              label="An"
              placeholder="name@firma.de, …"
              invalid={refusal?.field === 'to'}
              describedBy={refusal?.field === 'to' ? ids.error : undefined}
              value={to}
              onChange={(addresses) => setAddresses('to', addresses)}
              onKeyDown={onFieldKey}
              className={BARE_ADDRESSES}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-expanded={copies}
              aria-label={copies ? 'Cc und Bcc zuklappen' : 'Cc und Bcc'}
              title={copies ? 'Cc und Bcc zuklappen' : 'Cc und Bcc'}
              onPress={() => setCopies(!copies)}
              className="shrink-0"
            >
              {copies ? <CaretUpIcon /> : <CaretDownIcon />}
            </Button>
          </div>
          {copies && (
            <>
              <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
                <Mark label="Cc" icon={CopyIcon} />
                <AddressField
                  id={ids.cc}
                  book={book}
                  label="Cc"
                  value={cc}
                  onChange={(addresses) => setAddresses('cc', addresses)}
                  onKeyDown={onFieldKey}
                  className={BARE_ADDRESSES}
                />
              </div>
              <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
                <Mark label="Bcc" icon={EyeSlashIcon} />
                <AddressField
                  id={ids.bcc}
                  book={book}
                  label="Bcc"
                  value={bcc}
                  onChange={(addresses) => setAddresses('bcc', addresses)}
                  onKeyDown={onFieldKey}
                  className={BARE_ADDRESSES}
                />
              </div>
            </>
          )}
        </div>
        {/* The subject as the mail's title, typed where it stands (the user, 2026-12-20): no
            frame, its word as placeholder. */}
        <Input
          id={ids.subject}
          aria-label="Betreff"
          placeholder="Betreff"
          value={subject}
          maxLength={500}
          onChange={(event) => {
            setSubject(event.target.value);
            keep({ subject: event.target.value });
          }}
          onKeyDown={onFieldKey}
          className={cn(
            MAIL_SUBJECT,
            'h-auto w-full rounded-none border-0 px-0 shadow-none focus-visible:ring-0 md:text-lg dark:bg-transparent',
          )}
        />
        {((forward && forwarded && forwarded.attachments.length > 0) ||
          uploads.length + files.pending.length > 0) && (
          <Field>
            <FieldTitle>Anhänge</FieldTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {forward && forwarded && forwarded.attachments.length > 0 && (
                <span className="inline-flex max-w-full min-w-0 items-center gap-1">
                  {forwarded.attachments.map((attachment) => (
                    <Badge key={attachment.id} variant="secondary" className="max-w-full min-w-0">
                      <ArrowUUpRightIcon data-icon="inline-start" />
                      <span className="truncate">{attachment.name}</span>
                    </Badge>
                  ))}
                  <Button
                    aria-label="Ohne weitergeleitete Anhänge senden"
                    size="icon-xs"
                    onPress={() => {
                      setForward(null);
                      keep({}, null);
                    }}
                    variant="ghost"
                    title="Ohne weitergeleitete Anhänge senden"
                  >
                    <XIcon />
                  </Button>
                </span>
              )}
              <MailUploads uploads={uploads} pending={files.pending} onRemove={files.remove} />
            </div>
          </Field>
        )}
        <div
          className="flex min-h-0 flex-1 cursor-text flex-col"
          // The words' field ends where they do (the signature under them): below, it takes the caret.
          onClick={(event) => {
            if (event.target === event.currentTarget) textRef.current?.focus();
          }}
        >
          {/* The words over the whole form's room, the format bar over them – as a reply's
              (`Composer` `page`); out with an HTML part made of the marks (the user, 2026-12-20). */}
          <InputGroup className="h-auto min-h-0 flex-1 flex-col rounded-none border-0 dark:bg-transparent">
            <RichField
              ref={textRef}
              label="Text"
              placeholder=""
              maxLength={MAX_MAIL_TEXT}
              value={text}
              html={html}
              styled
              onChange={(next, written) => {
                setText(next);
                setHtml(written);
                if (refusal?.field === 'text') setRefusal(null);
                keep({ text: next, html: written });
              }}
              onKeyDownCapture={onFieldKey}
              onPasteCapture={(event) => {
                const pasted = [...event.clipboardData.files];
                if (pasted.length === 0) return;
                event.preventDefault();
                files.add(pasted);
              }}
              barOpen
              barTarget={formatBar}
              fill
            />
          </InputGroup>
          {from && (
            <div className="flex flex-col items-start gap-1 pt-3">
              <SignatureChoice
                workspaceId={workspaceId}
                mailboxDefault={from.signatureId}
                value={signatureId}
                onChange={(next) => {
                  setSignatureId(next);
                  keep({ signatureId: next });
                }}
              />
              {signatureText(signatures, signatureId, from.signature) && (
                // Added on sending (`withSignature`) – shown where it will stand, not typed into.
                <p
                  aria-label="Signatur"
                  className="text-sm whitespace-pre-wrap text-muted-foreground select-none"
                >
                  {signatureText(signatures, signatureId, from.signature)}
                </p>
              )}
            </div>
          )}
        </div>
        {/* Sent by the page's „Senden“ (`MailView`), ⌘↵ here; why not, under the words. */}
        {refusal && (
          <p id={ids.error} role="alert" className="min-w-0 shrink-0 text-xs text-destructive">
            {refusal.text}
          </p>
        )}
      </form>
      {/* The format bar's rows: at the column's bottom whatever its height (`formatBar`). */}
      <div ref={setFormatBar} className="shrink-0" />
    </section>
  );
}

/** A new mail's clip and delete: a button group as a reply's, in a phone's bar each its own. */
function DraftActions({
  onFiles,
  onDelete,
}: {
  onFiles: ComponentProps<typeof FileTrigger>['onFiles'];
  onDelete: () => void;
}) {
  const inBar = useInBar();
  return inBar ? (
    <>
      <FileTrigger multiple onFiles={onFiles}>
        <BottomNavAction icon={<PaperclipIcon />} aria-label="Datei anhängen">
          Anhängen
        </BottomNavAction>
      </FileTrigger>
      <BottomNavAction icon={<TrashIcon />} aria-label="Entwurf löschen" onPress={onDelete}>
        Löschen
      </BottomNavAction>
    </>
  ) : (
    <ButtonGroup>
      <FileTrigger multiple onFiles={onFiles}>
        <Button aria-label="Datei anhängen" size="icon" variant="outline" title="Datei anhängen">
          <PaperclipIcon />
        </Button>
      </FileTrigger>
      <Button
        aria-label="Entwurf löschen"
        title="Entwurf löschen"
        size="icon"
        variant="outline"
        onPress={onDelete}
      >
        <TrashIcon />
      </Button>
    </ButtonGroup>
  );
}
