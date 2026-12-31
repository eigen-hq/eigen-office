import { FIELD_BARE } from '@/lib/field-ground';
import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { MAX_MAIL_TEXT, type MailUpload } from '@slider/shared';
import {
  useMailAccounts,
  useMailAddressBook,
  useMailThread,
  useMailSignatures,
  useGiveBackMail,
  useSendMail,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import { cn } from '@/lib/utils';
import {
  draftFor,
  draftKeys,
  dropDraft,
  hasWords,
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
import { STILL_UPLOADING, useMailUploads } from '../../hooks/useMailUploads';
import { useMailView, useMailSplit } from '../../hooks/useMailView';
import { useChat } from '../../hooks/useChat';
import { NEW_MAIL } from '../../lib/mail';
import { addressesIn, addressRefusal } from '../../lib/mail-address';
import { signatureText } from '../../lib/mail-signature';
import { takeHandedFiles } from '../../lib/mail-handoff';
import { MAIL_SUBJECT, PAGE_HEADER } from '../../lib/title';
import { AddressField } from './AddressField';
import { MailUploads } from './MailUploads';
import { Mark } from './ReplyRecipients';
import { SendMailButton } from './SendMailButton';
import { BarActions } from '@/components/bar-actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY, useBarActions } from '@/lib/path-end';
import { SignatureChoice } from './SignatureChoice';
import { overlayOpen } from '@/lib/overlays';
import { Button, LinkButton } from '@/components/ui/button';
import { FileTrigger } from '@/components/ui/file-trigger';
import { ButtonGroup } from '@/components/ui/button-group';
import { Input } from '@/components/ui/input';
import { Field, FieldTitle } from '@/components/ui/field';
import { Badge } from '@/components/ui/badge';
import { InputGroup } from '@/components/ui/input-group';
import { RichField } from '../LazyRichField';
import type { RichFieldHandle } from '../RichField';
import { UserAvatar } from '@/components/user-avatar';
import { rowMarkClass } from '@/lib/page-row';
import {
  ArrowUUpRightIcon,
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  CopyIcon,
  EnvelopeSimpleIcon,
  EyeSlashIcon,
  PaperclipIcon,
  PencilSimpleIcon,
  PencilSimpleLineIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import { t } from '@/lib/i18n';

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
  const wrong = addressRefusal({ to, cc, bcc });
  if (wrong) return { field: 'to', text: wrong };
  if (Math.max(to.length, cc.length, bcc.length) > 50)
    return { field: 'to', text: t('An höchstens 50 Adressen auf einmal.') };
  if (!text.trim()) return { field: 'text', text: t('Schreib etwas.') };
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
      label={t('Neue Mail')}
      icon={PencilSimpleLineIcon}
    />
  );
}

/** The addresses typed where they stand, no field's frame – as in a reply. */
const BARE_ADDRESSES = cn(
  FIELD_BARE,
  'px-0 focus-within:ring-0 has-data-[slot=combobox-chip]:px-0',
);

/**
 * A new mail, written in the page where an opened one stands (beside the list, or as the page):
 * from which mailbox (the list's, picked where there are several), to whom, its subject, its
 * words. ⌘↵ or „Senden“ sends – closed at once; refused, it comes back with the reason.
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
  const giveBack = useGiveBackMail(workspaceId);
  const [deleting, setDeleting] = useState(false);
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
  const send = useSendMail({
    workspaceId,
    account: { id: from?.id ?? '', address: from?.address ?? '' },
    me: { address: from?.address ?? '', name: ui.me.name },
    signature: signatureText(signatures, signatureId, from?.signature ?? null),
  });
  const ids = {
    to: useId(),
    cc: useId(),
    bcc: useId(),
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
        (error: unknown) => notify(error instanceof Error ? error.message : t('Fehler'), 'danger'),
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
      setForward(storedTarget?.forward ?? null);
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
    if (files.pending.length > 0) {
      ui.notify(STILL_UPLOADING, 'danger');
      return;
    }
    const delay = look.delay;
    const mail = {
      id: crypto.randomUUID(),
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
    void navigate(closeHref);
    // Waiting to go, it stands in „Postausgang“ – there it can be taken back (`MailOutboxLine`).
    send.mutateAsync(mail).catch(
      // Refused by the server or the mailbox's: back as it was.
      (error: Error) => {
        if (!giveBack(mail.id, error, hasWords(draftFor(key)))) return;
        setDraft(key, text, targetOf(fields, forward, uploads), html);
        reopen();
      },
    );
  };

  const discard = () => {
    dropDraft(key);
    void navigate(closeHref);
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

  // A phone's bar at the lower edge.
  const inDock = useBarActions() !== null;
  const typing = useScreenKeyboard();
  const phone = useMediaQuery(PHONE_QUERY);
  const askDelete = () => (hasWords(draftFor(key)) ? setDeleting(true) : discard());
  const header = (
    <header className={PAGE_HEADER}>
      {/* In the fields' column of marks (`rowMarkClass`): over „@“, its title over the names. */}
      <span className={rowMarkClass}>
        <PencilSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
      </span>
      <h1 className={cn(MAIL_SUBJECT, 'flex-1')}>{subject.trim() || t('Neue Mail')}</h1>
      {/* Its clip and delete in the head (the user, 2026-12-20); on a phone the clip and „Senden“ in
          the bar beside the folded one, „Löschen“ up here – and „Senden“ too
          while the keyboard hides that bar (the user, 2026-12-26). */}
      {from &&
        (inDock ? (
          <>
            <Button
              aria-label={t('Entwurf löschen')}
              title={t('Entwurf löschen')}
              size="icon"
              variant="ghost"
              onPress={askDelete}
            >
              <TrashIcon />
            </Button>
            {typing && <SendMailButton />}
            <BarActions>
              <FileTrigger multiple onFiles={files.add}>
                <BottomNavAction icon={<PaperclipIcon />} aria-label={t('Datei anhängen')}>
                  {t('Anhängen')}
                </BottomNavAction>
              </FileTrigger>
              <SendMailButton />
            </BarActions>
          </>
        ) : (
          <>
            <DraftActions onFiles={files.add} onDelete={askDelete} />
            {!split && <SendMailButton />}
          </>
        ))}
      <Button
        aria-label={t('Schließen')}
        title={t('Schließen (Esc)')}
        size="icon"
        onPress={() => void navigate(closeHref)}
        variant="ghost"
        // A phone has its button back in the bar, or over it (`PageBackRow`).
        className="max-sm:hidden"
      >
        <XIcon />
      </Button>
    </header>
  );

  if (accounts === undefined) return <section aria-label={t('Neue Mail')}>{header}</section>;
  if (accounts.length === 0 || !from) {
    return (
      <section aria-label={t('Neue Mail')} className="flex min-h-0 flex-1 flex-col gap-3">
        {header}
        <div className="m-auto">
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                {t('Kein Postfach')}
              </EmptyTitle>
              <EmptyDescription>
                {t('Verbinde ein Postfach, dann schreibst du hier Mails – von deiner Adresse aus.')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <LinkButton href={ui.newMailboxPath} variant="outline" size="lg">
                {t('Neues Postfach')}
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
      aria-label={t('Neue Mail')}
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
        aria-label={t('Neue Mail')}
        data-mail-new
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        // `relative`: files held over it, where they go (`FileDropHint`).
        className="relative flex min-h-0 flex-1 flex-col gap-3"
      >
        {dropping && <FileDropHint />}
        {/* Its head as a mail's (the user, 2026-12-20): one's own picture before „Von“, a sign
            before An, Cc, Bcc and its subject, the people as pills; the chevron opens Cc and Bcc. */}
        <div className="flex min-w-0 flex-col">
          <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
            <span className={rowMarkClass} title={t('Von')}>
              <UserAvatar author={ui.me} size="sm" />
            </span>
            {accounts.length > 1 ? (
              <Select
                aria-label={t('Von')}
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
                <SelectTrigger onKeyDown={onFieldKey} size="sm">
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
              <output className="truncate text-sm text-muted-foreground">{from.address}</output>
            )}
          </div>
          <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
            <Mark label={t('An', { context: 'to' })} icon={AtIcon} />
            <AddressField
              inputRef={toRef}
              id={ids.to}
              book={book}
              label={t('An', { context: 'to' })}
              placeholder={t('name@firma.de, …')}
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
              aria-label={copies ? t('Cc und Bcc zuklappen') : t('Cc und Bcc')}
              title={copies ? t('Cc und Bcc zuklappen') : t('Cc und Bcc')}
              onPress={() => setCopies(!copies)}
              className="shrink-0"
            >
              {copies ? <CaretUpIcon /> : <CaretDownIcon />}
            </Button>
          </div>
          {copies && (
            <>
              <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
                <Mark label={t('Cc')} icon={CopyIcon} />
                <AddressField
                  id={ids.cc}
                  book={book}
                  label={t('Cc')}
                  value={cc}
                  onChange={(addresses) => setAddresses('cc', addresses)}
                  onKeyDown={onFieldKey}
                  className={BARE_ADDRESSES}
                />
              </div>
              <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3">
                <Mark label={t('Bcc')} icon={EyeSlashIcon} />
                <AddressField
                  id={ids.bcc}
                  book={book}
                  label={t('Bcc')}
                  value={bcc}
                  onChange={(addresses) => setAddresses('bcc', addresses)}
                  onKeyDown={onFieldKey}
                  className={BARE_ADDRESSES}
                />
              </div>
            </>
          )}
          {/* Its subject a row as those over it, with a sign (the user, 2026-12-26). */}
          <div className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3 text-sm">
            <Mark label={t('Betreff')} icon={EnvelopeSimpleIcon} />
            <Input
              aria-label={t('Betreff')}
              placeholder={t('Betreff')}
              value={subject}
              maxLength={500}
              onChange={(event) => {
                setSubject(event.target.value);
                keep({ subject: event.target.value });
              }}
              onKeyDown={onFieldKey}
              className={cn(FIELD_BARE, 'flex-1 px-0 text-sm')}
            />
          </div>
          {/* The format bar (`formatBar`): the row under the subject, as the others (the user, 2026-12-26). */}
          {!phone && <div ref={setFormatBar} className="min-h-(--row-height) shrink-0" />}
        </div>
        {((forwarded && forwarded.attachments.length > 0) ||
          uploads.length + files.pending.length > 0) && (
          <Field>
            <FieldTitle>{t('Anhänge')}</FieldTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {forwarded && forwarded.attachments.length > 0 && (
                <span className="inline-flex max-w-full min-w-0 items-center gap-1">
                  {forwarded.attachments.map((attachment) => (
                    <Badge key={attachment.id} variant="secondary" className="max-w-full min-w-0">
                      <ArrowUUpRightIcon data-icon="inline-start" />
                      <span className="truncate">{attachment.name}</span>
                    </Badge>
                  ))}
                  <Button
                    aria-label={t('Ohne weitergeleitete Anhänge senden')}
                    size="icon-xs"
                    onPress={() => {
                      setForward(null);
                      keep({}, null);
                    }}
                    variant="ghost"
                    title={t('Ohne weitergeleitete Anhänge senden')}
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
          <InputGroup className={cn(FIELD_BARE, 'h-auto min-h-0 flex-1 flex-col rounded-none')}>
            <RichField
              ref={textRef}
              label={t('Text')}
              placeholder={t('Text')}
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
                aria-label={t('Signatur')}
                className="text-sm whitespace-pre-wrap text-muted-foreground select-none"
              >
                {signatureText(signatures, signatureId, from.signature)}
              </p>
            )}
          </div>
        </div>
        {/* Sent by the page's „Senden“ (`MailView`), ⌘↵ here; why not, under the words. */}
        {refusal && (
          <p id={ids.error} role="alert" className="min-w-0 shrink-0 text-xs text-destructive">
            {refusal.text}
          </p>
        )}
      </form>
      {/* On a phone that row is at the column's bottom, over the keyboard. */}
      {phone && <div ref={setFormatBar} className="shrink-0" />}
      {deleting && (
        <ConfirmDialog
          title={t('Entwurf löschen?')}
          description={t('Was du geschrieben hast, ist dann weg.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            discard();
          }}
        />
      )}
    </section>
  );
}

/** A new mail's clip and delete: a button group as a reply's. */
function DraftActions({
  onFiles,
  onDelete,
}: {
  onFiles: ComponentProps<typeof FileTrigger>['onFiles'];
  onDelete: () => void;
}) {
  return (
    <ButtonGroup>
      <FileTrigger multiple onFiles={onFiles}>
        <Button
          aria-label={t('Datei anhängen')}
          size="icon"
          variant="outline"
          title={t('Datei anhängen')}
        >
          <PaperclipIcon />
        </Button>
      </FileTrigger>
      <Button
        aria-label={t('Entwurf löschen')}
        title={t('Entwurf löschen')}
        size="icon"
        variant="outline"
        onPress={onDelete}
      >
        <TrashIcon />
      </Button>
    </ButtonGroup>
  );
}
