import { FIELD_BARE } from '@/lib/field-ground';
import {
  markedWords,
  ROW_MENU_TOUCH_CLASS,
  useRowMenus,
  type RowMenuOptions,
} from '@/hooks/use-row-menu';
import { Separator } from '@/components/ui/separator';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Fold, useMotionTiming } from '@/components/motion';
import {
  API_PREFIX,
  bareSubject,
  forwardSubject,
  mailPersonLine,
  mailThreadKind,
  type MailAttachment,
  type MailMessage,
  type MailThread,
  type MailThreadSummary,
  type MailUpload,
  type ChatMessage,
} from '@slider/shared';
import {
  isPendingMail,
  useDeleteMailThreads,
  useMailSpam,
  useMailThread,
  useMailAccounts,
  useMailAddressBook,
  useReadMailThread,
  useIsMailUnread,
  useUnreadMailThread,
  useMailSignatures,
  useGiveBackMail,
  useReplyMail,
  useSendMailAgain,
  useTakeBackMail,
  mailKeys,
  type MailRecipients,
} from '@/lib/api';
import { isTextTarget } from '@/lib/dom';
import {
  draftFor,
  draftKeys,
  dropDraft,
  hasWords,
  setDraft,
  useDrafts,
  type DraftTarget,
} from '@/lib/drafts';
import { formatDateTime, formatFileSize, pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { rowMarkClass, rowSizes } from '@/lib/page-row';
import { useGiveWayToPanel } from '@/features/cloud';
import { useMailListLook } from '../../hooks/useMailListLook';
import { STILL_UPLOADING, useMailUploads } from '../../hooks/useMailUploads';
import { mailLabelTarget, useMailLabelAction } from '../../hooks/useMailLabelAction';
import { useMailRuleActions } from '../../hooks/useMailRuleActions';
import { useMailArchiveActions } from '../../hooks/useMailArchiveActions';
import { unreadAction } from '../../hooks/useUnreadAction';
import { useMailSnoozeActions, type Snoozable } from '../../hooks/useMailSnoozeActions';
import { MailTimeLine } from './MailTimeLine';
import { usePinAction } from '../../hooks/usePinAction';
import { useMailPane } from '../../hooks/useMailView';
import { mailAfterOpen } from '../../lib/next-mail';
import { useChat } from '../../hooks/useChat';
import {
  mailAuthor,
  mailThreadTitle,
  otherRecipients,
  mailName,
  mailViewOf,
  NEW_MAIL,
  spamActions,
  spamMarkOf,
  unverifiedMail,
} from '../../lib/mail';
import { addressRefusal } from '../../lib/mail-address';
import { signatureText } from '../../lib/mail-signature';
import {
  forwardedChatText,
  forwardedText,
  replySubject as reSubject,
} from '../../lib/mail-forward';
import { MAIL_SUBJECT, PAGE_HEADER } from '../../lib/title';
import { Composer } from '../Composer';
import { ForwardDialog } from '../ForwardDialog';
import { MessageList } from '../MessageList';
import { LinkedText } from '../LinkedText';
import { MailAvatar } from './MailAvatar';
import { SignatureChoice } from './SignatureChoice';
import {
  MailPeopleAvatars,
  MailPersonChip,
  MailRecipientLines,
  RECIPIENT_KINDS,
  RecipientSign,
} from './MailPeople';
import { dateAndTimeOf } from '../../lib/time';
import { MailHtml } from './MailHtml';
import { MailOutboxLine } from './MailOutboxLine';
import { MailUploads } from './MailUploads';
import { SendMailButton } from './SendMailButton';
import { ReplyRecipients } from './ReplyRecipients';
import { ReplyPeople } from './ReplyPeople';
import { splitQuote, splitSignature, type SignatureSplit } from '@eigen/mail-parts';
import { useMailLook } from '../../hooks/useMailLook';
import { SpamMark } from './SpamMark';
import { overlayOpen } from '@/lib/overlays';
import { Button, buttonVariants } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { BarActions } from '@/components/bar-actions';
import { PathEnd } from '@/components/path-end';
import { useMediaQuery } from '@/hooks/use-media-query';
import { UnderHead } from '@/lib/head-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { PageAction } from '@/components/page-action';
import { UserAvatar, AvatarStack } from '@/components/user-avatar';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { FileDropHint } from '@/features/attachments';
import {
  ArrowBendDoubleUpLeftIcon,
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  ChatCircleIcon,
  EnvelopeSimpleIcon,
  ArrowsInLineVerticalIcon,
  AlarmIcon,
  CaretUpDownIcon,
  ChecksIcon,
  PaperclipIcon,
  SignatureIcon,
  QuotesIcon,
  PencilSimpleIcon,
  TrashIcon,
  UsersIcon,
  WarningOctagonIcon,
  XIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const UNVERIFIED = t('Nicht bestätigt, dass diese Mail vom Absender kommt.');

/** A closed mail's sender: as the list's (`MailInbox`), plain words. */
const CLOSED_NAME = 'block truncate text-sm font-medium text-foreground';

/** To whom, by group – An, Cc, Bcc. */
const recipientGroups = (message: MailMessage) =>
  RECIPIENT_KINDS.map((kind) => ({
    kind,
    people: kind.key === 'bcc' ? (message.bcc ?? []) : message[kind.key],
  })).filter((group) => group.people.length > 0);

/** A person on a mail as a colleague where the conversation knows their address as one's. */
const knownIn = (thread: MailThread) => (person: MailMessage['to'][number]) => ({
  ...person,
  userId: person.userId ?? thread.people.find((each) => each.address === person.address)?.userId,
});

/** Who wrote a mail – as the colleague the conversation knows only where their domain signed it. */
const signedPerson = (thread: MailThread, message: MailMessage) => ({
  ...message.from,
  userId:
    message.auth === 'pass'
      ? thread.people.find((each) => each.address === message.from.address)?.userId
      : null,
});

const attachmentHref = (threadId: string, attachment: MailAttachment) =>
  `${API_PREFIX}/mail/threads/${threadId}/attachments/${attachment.id}`;

/**
 * A file's name cut in its middle where it is too long: its end stays – the last letters before
 * the extension and the extension („Rahmenvertrag_En…_v3.pdf“), so one sees what it is.
 */
function MiddleName({ name }: { name: string }) {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const keep = stem.length > 8 ? 4 : 0;
  const head = stem.slice(0, stem.length - keep);
  const tail = name.slice(head.length);
  return (
    <span className="flex min-w-0">
      <span className="min-w-0 truncate">{head}</span>
      <span className="shrink-0 whitespace-pre">{tail}</span>
    </span>
  );
}

/**
 * A mail's attachments: each opens in a tab of its own, as a file would. Under who wrote and to
 * whom – before the words.
 */
function Attachments({
  threadId,
  attachments,
  marked = false,
}: {
  threadId: string;
  attachments: MailAttachment[];
  /** Its clip once, in the head's column of marks (`rowMarkClass`), as „@“ over it (the user, 2026-12-25). */
  marked?: boolean;
}) {
  if (attachments.length === 0) return null;
  const files = (
    // One row of the list's however many (32px, `pageRowClass`), scrolled sideways – its buttons
    // shadcn's `sm`, room above and below for their focus rings; no scroll bar (the user, 2026-12-19).
    <ul
      aria-label={t('Anhänge')}
      className={cn(
        'flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        marked ? 'flex-1' : 'shrink-0',
      )}
    >
      {attachments.map((attachment) => (
        <li key={attachment.id} className="shrink-0">
          <a
            href={attachmentHref(threadId, attachment)}
            target="_blank"
            rel="noopener noreferrer"
            title={attachment.name}
            // A button as „Neue Mail“ is: its look, a size smaller to fit the row.
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {!marked && <PaperclipIcon data-icon="inline-start" />}
            <MiddleName name={attachment.name} />
            <span className="shrink-0 text-muted-foreground">
              {formatFileSize(attachment.size)}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
  if (!marked) return files;
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-3">
      <span className={rowMarkClass} aria-hidden>
        <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" />
      </span>
      {files}
    </div>
  );
}

/**
 * A mail's words, what it quotes folded away until asked for. Long links and words break anywhere
 * (`break-word` would leave them as wide as they are: the card overflowed sideways).
 */
function MailText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { fresh, quoted } = splitQuote(text);
  return (
    // The words, the quote's button and the quote each on whole rows (the user, 2026-12-25).
    <div className="flex min-w-0 flex-col gap-1">
      <OnRows className="min-w-0">
        <p className="w-full text-sm wrap-anywhere whitespace-pre-wrap text-foreground select-text">
          <LinkedText text={fresh || quoted} />
        </p>
      </OnRows>
      {fresh && quoted && (
        <>
          {/* As Gmail's „•••“: a small button of its icon alone (the user, 2026-12-20), a row of
              its own, where a row's mark stands. */}
          <div className="flex h-8 pointer-coarse:h-9 items-center">
            <span className={rowMarkClass}>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-expanded={open}
                aria-label={open ? t('Zitat ausblenden') : t('Zitat zeigen')}
                title={open ? t('Zitat ausblenden') : t('Zitat zeigen')}
                onPress={() => setOpen(!open)}
              >
                <QuotesIcon />
              </Button>
            </span>
          </div>
          {open && (
            <OnRows className="min-w-0">
              <p className="w-full border-l-2 border-border pl-3 text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground select-text">
                <LinkedText text={quoted} />
              </p>
            </OnRows>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A mail's words or sheet, as high as whole rows (the user, 2026-12-20): its height rounded up
 * so that what comes after it stands on the rows again.
 */
function OnRows({ className, children }: { className?: string; children: ReactNode }) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const inner = innerRef.current;
    const outer = inner?.parentElement;
    if (!inner || !outer) return;
    const measure = () => {
      // As high as it is itself: a sheet fills the column (`grow`), and measured filled it never got
      // lower again – a short mail scrolled.
      outer.style.display = 'block';
      const natural = inner.getBoundingClientRect().height;
      outer.style.display = '';
      // A row and the gap after it: the grid the heads stand on.
      const { line, gap } = rowSizes();
      setHeight(Math.ceil((natural + gap) / line) * line - gap);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    // Filling the column, it keeps its size as the sheet in it gets another height.
    const sheet = new MutationObserver(measure);
    sheet.observe(inner, { subtree: true, attributeFilter: ['style'] });
    return () => {
      observer.disconnect();
      sheet.disconnect();
    };
  }, []);
  return (
    <div className={className} style={{ minHeight: height }}>
      <div ref={innerRef} className="flex min-w-0 grow flex-col">
        {children}
      </div>
    </div>
  );
}

/** Keys as in mail apps – R answers, A all, F passes on (not while typing): cards and chat alike. */
function useReplyKeys(keys: Partial<Record<'r' | 'a' | 'f' | 'e', () => void>>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.shiftKey || isTextTarget(event.target)) return;
      if (overlayOpen()) return;
      const run = keys[event.key.toLowerCase() as 'r' | 'a' | 'f' | 'e'];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keys]);
}

/**
 * Puts the scroll right (`put`) as the mails fold and till they stand (`Fold`, `OnRows`): what opens
 * or closes above a mail moves it all the way – or till one scrolls oneself.
 */
function putWhileFolding(scroller: HTMLElement, mails: HTMLElement, put: () => void, ms: number) {
  put();
  const observer = new ResizeObserver(put);
  for (const mail of Array.from(mails.children)) observer.observe(mail);
  const own = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const stop = () => {
    observer.disconnect();
    window.clearTimeout(done);
    for (const type of own) scroller.removeEventListener(type, stop);
  };
  const done = window.setTimeout(stop, ms + 200);
  for (const type of own) scroller.addEventListener(type, stop, { passive: true });
  return stop;
}

/** Words marked: the browser's own menu, to copy them. */
const hasMarkedWords: RowMenuOptions['unless'] = (_target, _row, by) =>
  by === 'click' && markedWords() !== null;

function MailCards({
  thread,
  onTakeBack,
  onSendAgain,
  actionsFor,
  keys,
  focusId,
  onOpened,
  allControl,
  onAllOpen,
  startOpen,
}: {
  /** All of them opened or closed at once: counts the head's button's presses. */
  allControl: number;
  /** Every mail of it open to begin with – else only the one opened (Filter › „Verlauf“). */
  startOpen: boolean;
  /** Whether all of them are open – the head's button says which way it goes. */
  onAllOpen: (all: boolean) => void;
  thread: MailThread;
  /** A closed mail opened: read. */
  onOpened: (messageId: string) => void;
  /** The mail one opened (`?mail=`): open, the others of the conversation closed. */
  focusId?: string;
  /** A mail of one's own still in the outbox: back into the field. */
  onTakeBack: (message: MailMessage) => void;
  onSendAgain: (message: MailMessage) => void;
  /** A mail's menu at the pointer (right click): answer it, all on it, pass it on. */
  actionsFor: (message: MailMessage) => MenuAction[];
  /** Keys as in mail apps – R answers, A all, F passes on (not while typing). */
  keys: Partial<Record<'r' | 'a' | 'f' | 'e', () => void>>;
}) {
  const ui = useChat();
  const menu = useRowMenus<MailMessage>({ unless: hasMarkedWords });
  useReplyKeys(keys);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const { ms: foldMs } = useMotionTiming();
  const last = thread.messages.at(-1);
  const several = thread.messages.length > 1;
  const known = knownIn(thread);
  // Whom a mail's head names: one's own with one's name.
  const personOf = (message: MailMessage) =>
    message.outgoing ? { ...message.from, name: ui.me.name } : signedPerson(thread, message);
  // Every name of it once: the names' column is as wide as the longest.
  const chipPeople = [
    ...new Map(thread.messages.map((one) => [personOf(one).address, personOf(one)])).values(),
  ];
  // Several mails: a list of them, each opened and closed by its head – the one opened open
  // (`?mail=`, else the latest), the others closed (the user, 2026-12-20).
  const focus =
    focusId && thread.messages.some((message) => message.id === focusId) ? focusId : last?.id;
  // Every one open, as set at Post's gear (the user, 2026-12-20) – else the one opened alone.
  const first = () =>
    new Set(startOpen ? thread.messages.map((message) => message.id) : focus ? [focus] : []);
  const [opened, setOpened] = useState<ReadonlySet<string>>(first);
  // Another mail of it opened: that one open, the rest closed (a new one coming keeps them).
  const [openedFor, setOpenedFor] = useState(focusId);
  const [startedOpen, setStartedOpen] = useState(startOpen);
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  if (openedFor !== focusId) {
    setOpenedFor(focusId);
    setOpened(first());
    setBefore(null);
  }
  // The switch at Post's gear turned while it stands open (the user, 2026-12-20): on, all of them
  // open; off, back to what was open before it went on (else the one opened alone).
  if (startedOpen !== startOpen) {
    setStartedOpen(startOpen);
    if (startOpen) {
      setBefore(opened);
      setOpened(new Set(thread.messages.map((message) => message.id)));
    } else {
      setOpened(before ?? new Set(focus ? [focus] : []));
      setBefore(null);
    }
  }
  const toggle = (id: string, open: boolean) => {
    if (open) onOpened(id);
    setOpened((now) => {
      const next = new Set(now);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  // All at once: open each, or back to the one opened from the list alone.
  const allOpen = thread.messages.every((message) => opened.has(message.id));
  // The mail whose line was pressed stays where it stands on the screen: what opens or closes
  // above it moves the scroll by as much (the user, 2026-12-20).
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const topOf = (id: string) => {
    const item = listRef.current?.querySelector<HTMLElement>(`[data-mail="${CSS.escape(id)}"]`);
    const scroller = scrollRef.current;
    return item && scroller
      ? item.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      : null;
  };
  useLayoutEffect(() => {
    const held = anchor.current;
    anchor.current = null;
    const scroller = scrollRef.current;
    if (!held || !scroller || !listRef.current) return;
    const hold = () => {
      const top = topOf(held.id);
      if (top !== null) scroller.scrollTop += top - held.top;
    };
    return putWhileFolding(scroller, listRef.current, hold, foldMs);
  }, [opened, foldMs]);
  // The head's button (`MailThreadView`): the mail opened from the list stays where it stands.
  const toggleAll = () => {
    const from = focus;
    const top = from ? topOf(from) : null;
    anchor.current = from && top !== null ? { id: from, top } : null;
    if (allOpen) {
      setOpened(new Set(focus ? [focus] : []));
      return;
    }
    for (const message of thread.messages) if (!opened.has(message.id)) onOpened(message.id);
    setOpened(new Set(thread.messages.map((message) => message.id)));
  };
  const toggledAt = useRef(allControl);
  useEffect(() => {
    if (toggledAt.current === allControl) return;
    toggledAt.current = allControl;
    toggleAll();
    // Only as the head's button is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allControl]);
  useEffect(() => onAllOpen(allOpen), [allOpen, onAllOpen]);
  // The latest on top (the user, 2026-12-20): it opens at the top, and goes back there when one
  // comes or is sent. One opened further down: there, with the closed one above it in sight.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !listRef.current) return;
    const item =
      focus && focus !== last?.id
        ? listRef.current?.querySelector<HTMLElement>(`[data-mail="${CSS.escape(focus)}"]`)
        : null;
    const from = (item?.previousElementSibling as HTMLElement | null) ?? item;
    const place = () => {
      // Under a phone's head, which sticks over the list's start (index.css).
      const covered = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
      scroller.scrollTop = from
        ? scroller.scrollTop +
          from.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top -
          covered
        : 0;
    };
    // Not only once: before the mails took their whole rows (`OnRows` sets them a step later) Safari
    // stopped short of it, the line of the mail before at the top edge (the user, 2026-12-24).
    return putWhileFolding(scroller, listRef.current, place, foldMs);
  }, [thread.id, focus, last?.id, foldMs]);
  // A mail that comes or is sent opens.
  const [lastSeen, setLastSeen] = useState(last?.id);
  if (last && lastSeen !== last.id) {
    setLastSeen(last.id);
    if (!opened.has(last.id)) setOpened(new Set([...opened, last.id]));
  }
  const nameOf = (message: MailMessage) => (message.outgoing ? ui.me.name : mailName(message.from));
  // No frame: the mails stand on the page, parted by a line, and scroll in a part of the column
  // that stands still; the lowest fills the rest of it, a mail's own sheet (its HTML) to its foot.
  // Its head in the list's rows, each level with one of them (32px, 4px apart): who wrote and when,
  // Cc and Bcc, to whom, the attachments – then the words (the user, 2026-12-19).
  return (
    <div
      ref={scrollRef}
      // On a phone up behind the page's head, which goes up with it (`CloudPage`).
      className="head-list head-room relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
    >
      <ol aria-label={t('Mails')} ref={listRef} className="flex grow flex-col gap-1">
        {thread.messages.map((_, at) => {
          // The latest first; `index` counts in time, so „before“ is the mail one answered.
          const index = thread.messages.length - 1 - at;
          const message = thread.messages[index]!;
          // A conversation of several mails lists each one's head – who and when; to whom at
          // its start and wherever that changes; its subject where it is another one (the
          // user, 2026-12-20). One mail alone keeps it behind the head's chevron.
          const before = index > 0 ? thread.messages[index - 1] : undefined;
          const open = !several || opened.has(message.id);
          const recipientsShown = !before || otherRecipients(message, before);
          const subject = message.subject.trim();
          const subjectShown =
            several &&
            subject !== '' &&
            bareSubject(subject) !== bareSubject(before?.subject ?? thread.subject);
          return (
            <li
              key={message.id}
              data-mail={message.id}
              // A right click anywhere in it; held only its head – in the mail a finger marks words.
              {...(!isPendingMail(message) && menu.propsFor(message).clickProps)}
              className={cn(
                'flex flex-col',
                // Closed ones a list's rows; an open one ends in a row with a line in it (the
                // user, 2026-12-20), its head staying where it was when opened.
                'gap-1',
                // The oldest, at the foot, fills the rest of the column.
                index === 0 && 'grow',
                isPendingMail(message) && 'opacity-60',
              )}
            >
              <Collapsible
                isExpanded={open}
                onExpandedChange={(next) => toggle(message.id, next)}
                // Closed, its words fold away with their gap (`Fold`), so the closed ones are 4px
                // apart as the list's rows, level with them.
                className="flex grow flex-col gap-1"
              >
                {/* Each mail its head – who and when; one alone too (the user, 2026-12-20). */}
                {/* Closed: two lines – who and when, under it its words (the user, 2026-12-21). */}
                <div
                  {...(!isPendingMail(message) && menu.propsFor(message).captureProps)}
                  className={cn('relative flex flex-col', ROW_MENU_TOUCH_CLASS)}
                >
                  {/* The whole head opens and closes it; the sender's picture over it has its own menu. */}
                  {several && (
                    <CollapsibleTrigger
                      aria-label={t('Mail von {{nameOf}} {{value}}', {
                        nameOf: nameOf(message),
                        value: open ? t('zuklappen') : t('aufklappen'),
                      })}
                      className="absolute inset-0"
                    />
                  )}
                  <div className="flex h-8 pointer-coarse:h-9 items-center gap-3">
                    {/* Its picture where a row's mark stands (`rowMarkClass`), as in the list. */}
                    <span className={rowMarkClass}>
                      {message.outgoing ? (
                        <UserAvatar author={ui.me} size="sm" />
                      ) : (
                        // Its picture: the sender's menu on a click, open or closed (the user,
                        // 2026-12-21) – over the head's own trigger.
                        <span className="relative flex">
                          <MailPersonChip
                            person={personOf(message)}
                            plain="flex"
                            face={
                              <MailAvatar
                                person={signedPerson(thread, message)}
                                vouched={message.auth === 'pass'}
                                size="sm"
                              />
                            }
                          />
                        </span>
                      )}
                    </span>
                    {/* Who and from where a row, as a mail in the list; closed, its words after. */}
                    <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
                      {/* The name as it is open and closed alike, so opening moves nothing. */}
                      {/* One's own mails too, under one's own name (the user, 2026-12-20). */}
                      {/* Several: every name of it laid unseen in the same cell, so the cell is as
                          wide as the longest and the words after start level, as a column (the
                          user, 2026-12-20). */}
                      <span className="relative grid h-8 pointer-coarse:h-9 shrink-0 items-center justify-items-start">
                        {several &&
                          chipPeople.map((person) => (
                            <span
                              key={person.address}
                              aria-hidden
                              inert
                              className="invisible col-start-1 row-start-1"
                            >
                              {/* Only its width – as its name stands here. */}
                              <span className={CLOSED_NAME}>{mailName(person)}</span>
                            </span>
                          ))}
                        <span className="col-start-1 row-start-1">
                          {/* The sender as the list's, plain words: a click opens and closes the mail, its
                                picture brings the person's menu (the user, 2026-12-21). */}
                          <span className={CLOSED_NAME}>{mailName(personOf(message))}</span>
                        </span>
                      </span>
                      {!open && (
                        // Closed: to whom beside the name – An, Cc, Bcc (the user, 2026-12-21).
                        // Only their pictures – the names when it is open (the user, 2026-12-21).
                        // As the reply field's (`ReplyPeople`): each kind's sign, its people's
                        // pictures overlapping as a group.
                        <span className="flex min-w-0 items-center gap-3 overflow-hidden text-xs text-muted-foreground">
                          {recipientGroups(message).map(({ kind, people }) => (
                            <span
                              key={kind.key}
                              className="pointer-events-auto flex shrink-0 items-center gap-1.5"
                            >
                              {/* Each kind its sign, as everywhere (the user, 2026-12-21). */}
                              <RecipientSign kind={kind} />
                              <MailPeopleAvatars people={people.map(known)} />
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                    {unverifiedMail(message, thread) && (
                      <span title={UNVERIFIED} className="flex h-8 pointer-coarse:h-9 items-center">
                        <WarningOctagonIcon className="size-4 shrink-0 text-destructive" />
                      </span>
                    )}
                    {/* Whole, the time first as in the list: „20:16 16. Dez 26“ on the name's line. */}
                    <time
                      dateTime={message.sentAt}
                      title={formatDateTime(message.sentAt)}
                      className="flex h-8 pointer-coarse:h-9 shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                    >
                      {isPendingMail(message) || message.outbox ? null : (
                        <>
                          <span>{dateAndTimeOf(message.sentAt).time}</span>
                          <span>{dateAndTimeOf(message.sentAt).day}</span>
                        </>
                      )}
                    </time>
                  </div>
                  {!open && (
                    // Its words under the name, where the name starts (past the picture's mark).
                    <div className="pointer-events-none flex gap-3">
                      <span aria-hidden className="w-6 shrink-0" />
                      <span className="min-w-0 truncate text-sm text-muted-foreground">
                        {splitQuote(message.text).fresh.replace(/\s+/g, ' ')}
                      </span>
                    </div>
                  )}
                </div>
                {/* Its words: Aufklappen as everywhere (`Fold`, the user, 2026-12-21) – not React
                      Aria's panel, which hides at once as it closes. Only a sheet fills the column's
                      rest: growing, plain words at its foot stood at their full height at once. */}
                <Fold
                  open={open}
                  className={cn('flex flex-col gap-1', open && message.html && 'grow')}
                >
                  {/* Cc, Bcc and to whom: one line, parted on demand (`MailRecipientLines`). */}
                  {recipientsShown && (
                    <MailRecipientLines
                      to={message.to.map(known)}
                      cc={message.cc.map(known)}
                      bcc={(message.bcc ?? []).map(known)}
                    />
                  )}
                  {subjectShown && (
                    <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
                      <span
                        className={rowMarkClass}
                        role="img"
                        aria-label={t('Betreff')}
                        title={t('Betreff')}
                      >
                        <EnvelopeSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
                      </span>
                      <span className="min-w-0 truncate text-sm font-medium">{subject}</span>
                    </div>
                  )}
                  {(message.outbox || isPendingMail(message)) && (
                    <div className="flex items-center gap-3">
                      <span className={rowMarkClass} />
                      <div className="min-w-0 flex-1">
                        <MailOutboxLine
                          message={message}
                          onTakeBack={() => onTakeBack(message)}
                          onSendAgain={() => onSendAgain(message)}
                        />
                      </div>
                    </div>
                  )}
                  <Attachments threadId={thread.id} attachments={message.attachments} marked />
                  {message.html ? (
                    // Its sheet the column's width.
                    <OnRows className="flex min-w-0 grow flex-col">
                      <MailHtml threadId={thread.id} message={message} />
                    </OnRows>
                  ) : (
                    // The words from the left edge, flush with the picture above them.
                    <MailText text={message.text} />
                  )}
                </Fold>
              </Collapsible>
              {/* Between every two mails a row with the line in it, open or closed (the user,
                    2026-12-21). */}
              {several && index > 0 && (
                <div className="flex h-8 pointer-coarse:h-9 items-center">
                  <Separator />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {menu.of && menu.at && (
        <ActionContextMenu
          label={t('Aktionen für die Mail von {{nameOf}}', { nameOf: nameOf(menu.of) })}
          actions={actionsFor(menu.of)}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </div>
  );
}

/**
 * Whom a mail chat's reply goes to, as its field's placeholder (the user, 2026-12-20): „An 2
 * Personen (+1 in Cc | +1 in Bcc)“ – each part only where someone is.
 */
const replyCount = (recipients: MailRecipients) => {
  const more = [
    recipients.cc.length > 0 && `+${recipients.cc.length} in Cc`,
    recipients.bcc.length > 0 && `+${recipients.bcc.length} in Bcc`,
  ].filter(Boolean);
  const to =
    recipients.to.length > 0
      ? t('An {{amount}}', { amount: pluralize(recipients.to.length, t('Person'), t('Personen')) })
      : t('Antwort');
  return more.length > 0 ? `${to} (${more.join(' | ')})` : to;
};

/**
 * Over a mail chat's field: the mail its reply answers, when one was picked by its „Antworten“
 * (the user, 2026-12-20) – its sender, time and first words; ✕ goes back to the latest.
 */
function MailAnswering({
  message,
  name,
  onClear,
}: {
  message: MailMessage;
  name: string;
  onClear: () => void;
}) {
  const words = splitSignature({
    text: splitQuote(message.text).fresh || message.text,
    marked: message.signatureLine,
  })
    .body.replace(/\s+/g, ' ')
    .trim();
  return (
    <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-2 rounded-lg bg-background text-xs text-muted-foreground">
      <ArrowUUpLeftIcon className="shrink-0" />
      <span className="shrink-0">
        {t('Antwort auf {{name}}, {{time}}', { name, time: dateAndTimeOf(message.sentAt).time })}
      </span>
      <span className="min-w-0 flex-1 truncate">{words}</span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('Auf die neueste antworten')}
        title={t('Auf die neueste antworten')}
        onPress={onClear}
      >
        <XIcon />
      </Button>
    </div>
  );
}

/**
 * A mail's words in the chat view: its signature folded away, opened by its button in the
 * message (the user, 2026-12-20). Quotes are gone already (`splitQuote`).
 */
function MailChatWords({ split }: { split: SignatureSplit }) {
  const [shown, setShown] = useState(false);
  const { body, signature } = split;
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="text-sm break-words whitespace-pre-wrap select-text">
        <LinkedText text={body || signature} />
      </div>
      {body && signature && shown && (
        <div className="text-sm break-words whitespace-pre-wrap opacity-70 select-text">
          <LinkedText text={signature} />
        </div>
      )}
      {body && signature && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-expanded={shown}
          aria-label={shown ? t('Signatur ausblenden') : t('Signatur zeigen')}
          title={shown ? t('Signatur ausblenden') : t('Signatur zeigen')}
          onPress={() => setShown(!shown)}
        >
          <SignatureIcon />
        </Button>
      )}
    </div>
  );
}

/** Under a mail in the chat view: to whom and in Cc, as small groups of pictures. */
function MailChatRecipients({ mail }: { mail: MailMessage }) {
  const groups = recipientGroups(mail);
  if (groups.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 pb-1.5 text-xs">
      {groups.map(({ kind, people: list }) => (
        <span key={kind.key} className="flex items-center gap-1.5">
          {/* Each kind its sign, as everywhere; a step back from the bubble's words, its colour
              whichever it is. */}
          <span className="flex opacity-70">
            <RecipientSign kind={kind} />
          </span>
          <MailPeopleAvatars people={list} />
        </span>
      ))}
    </div>
  );
}

function MailChat({
  thread,
  asMail = false,
  keys = {},
  onReplyTo,
  onTakeBack,
  onSendAgain,
  focus,
  answering,
  signature,
  foot,
}: {
  thread: MailThread;
  /** Its field and what stands over it (`MessageList`). */
  foot: ReactNode;
  /** The mail being answered: the others step back. */
  answering?: string | null;
  /** The mailbox's signature: cut exactly off the mails written from it. */
  signature?: string | null;
  /** The mail picked in the list: the chat stands there. */
  focus?: string | null;
  /** A mail of people from outside, as a chat (the head's button): no quotes, signatures folded. */
  asMail?: boolean;
  keys?: Partial<Record<'r' | 'a' | 'f' | 'e', () => void>>;
  /** „Antworten“ on one mail of it. */
  onReplyTo?: (message: MailMessage) => void;
  onTakeBack?: (message: MailMessage) => void;
  onSendAgain?: (message: MailMessage) => void;
}) {
  useReplyKeys(keys);
  const ui = useChat();
  const home = ui.home;
  const byId = new Map(thread.messages.map((message) => [message.id, message]));
  // Each mail's words and signature (`@eigen/mail-parts`): what its HTML marks, the
  // mailbox's own, what ends the sender's other mails here alike, separators, closings.
  const splits = useMemo(() => {
    const fresh = new Map(
      thread.messages.map((message) => [
        message.id,
        splitQuote(message.text).fresh || message.text,
      ]),
    );
    const sender = (message: MailMessage) => message.from.address.toLowerCase();
    return new Map(
      thread.messages.map((message) => [
        message.id,
        splitSignature({
          text: fresh.get(message.id)!,
          marked: message.signatureLine,
          own: message.outgoing && signature ? [signature] : [],
          others: thread.messages
            .filter((other) => other.id !== message.id && sender(other) === sender(message))
            .map((other) => fresh.get(other.id)!),
        }),
      ]),
    );
  }, [thread.messages, signature]);
  const messages = useMemo<ChatMessage[]>(
    () =>
      thread.messages.map((message, index) => {
        // Shown as the colleague only where this very mail was signed by their domain.
        const known =
          message.auth === 'pass'
            ? thread.people.find((each) => each.address === message.from.address)
            : undefined;
        const from = { address: message.from.address, name: message.from.name };
        return {
          id: message.id,
          seq: index + 1,
          author: message.outgoing ? ui.me : mailAuthor(known ?? from, home?.people ?? []),
          agent: null,
          text: splitQuote(message.text).fresh || message.text,
          createdAt: message.sentAt,
          editedAt: null,
          deleted: false,
        };
      }),
    [thread.messages, thread.people, ui.me, home],
  );
  return (
    <MessageList
      conversationId={`mail:${thread.id}`}
      focusId={focus}
      picked={focus ?? null}
      answering={answering}
      foot={foot}
      messages={messages}
      readSeq={messages.length}
      me={ui.me}
      people={home?.people ?? []}
      editing={null}
      older={{ more: false, loading: false, load: () => {} }}
      readOnly
      bubbles={asMail}
      onEditing={() => {}}
      onSave={() => {}}
      onDelete={() => {}}
      // The chat view of a mail: its words without the signature (one button brings it).
      body={
        asMail
          ? (message) => {
              const mail = byId.get(message.id);
              return (
                <>
                  {/* To whom and in Cc on the line under the sender (the user, 2026-12-20). */}
                  {mail && <MailChatRecipients mail={mail} />}
                  <MailChatWords split={splits.get(message.id)!} />
                </>
              );
            }
          : undefined
      }
      onReply={
        onReplyTo
          ? (message) => {
              const mail = byId.get(message.id);
              if (mail) onReplyTo(mail);
            }
          : undefined
      }
      below={(message) => {
        const mail = byId.get(message.id);
        return (
          <>
            {mail && (asMail || isPendingMail(mail)) && onTakeBack && onSendAgain && (
              <MailOutboxLine
                message={mail}
                onTakeBack={() => onTakeBack(mail)}
                onSendAgain={() => onSendAgain(mail)}
              />
            )}
            {mail && unverifiedMail(mail, thread) && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-destructive">
                <WarningOctagonIcon className="size-3.5 shrink-0" />
                {UNVERIFIED} ({mail.from.address})
              </p>
            )}
            <Attachments threadId={thread.id} attachments={mail?.attachments ?? []} />
          </>
        );
      }}
    />
  );
}

/**
 * A mail conversation: colleagues only, as a group chat; anyone from outside on it (colleagues
 * with them or not), as mail. Answered below (to everyone on it, or its sender). Opened, it is read.
 */
export function MailThreadView({ threadId }: { threadId: string }) {
  const giveWay = useGiveWayToPanel();
  const ui = useChat();
  const navigate = useNavigate();
  // Beside the list the focus stays there, so ↑/↓ go on to the next mail.
  const pane = useMailPane();
  const split = !!pane;
  // R or „Antworten“: its draft in a box over the mails (the user, 2026-12-20).
  const [replyingHere, setReplyingHere] = useState(false);
  const setReplying = pane ? pane.setReplying : setReplyingHere;
  // The list's mailbox and folder (`?postfach=&ordner=`), kept when it closes.
  const { search } = useLocation();
  const workspaceId = ui.workspace.id;
  const queryClient = useQueryClient();
  const query = useMailThread(workspaceId, threadId);
  const thread = query.data;
  // Opened with a reply begun (words, files, its own subject or people kept): its draft open (a
  // mail, not a colleagues' chat – its field stays under it) – there with the mails, not unfolding
  // over them a moment later. `null` till they are there, `false` once it is `replying`.
  const [opensBegun, setOpensBegun] = useState<boolean | null>(null);
  if (thread && opensBegun === null) {
    const kept = draftFor(draftKeys.mail(threadId));
    setOpensBegun(
      mailThreadKind(thread.people) !== 'group' &&
        (hasWords(kept) || (kept?.target?.kind === 'mail' && !!kept.target.uploads?.length)),
    );
  }
  const replying = !!opensBegun || (pane ? pane.replying : replyingHere);
  const phone = useMediaQuery(PHONE_QUERY);
  // On a phone: the draft open or still folding away – and whether it came after the page did.
  const [draftThere, setDraftThere] = useState(replying);
  const [draftAsked, setDraftAsked] = useState(false);
  if (replying && !draftThere) {
    setDraftThere(true);
    setDraftAsked(!opensBegun);
  }
  // Opened by R or „Antworten“: its field takes the focus as it comes (one opened by a kept
  // draft leaves it in the list).
  const [focusDraft, setFocusDraft] = useState(false);
  const read = useReadMailThread(workspaceId);
  const spam = useMailSpam(workspaceId);
  const unreadAgain = useUnreadMailThread(workspaceId);
  const remove = useDeleteMailThreads(workspaceId);
  const archiving = useMailArchiveActions(workspaceId, ui.notify);
  const snoozing = useMailSnoozeActions(workspaceId, ui.notify);
  // „Zeit wählen …“: the mail (or one's own, its reminder) whose time is typed in over it.
  const [pickingTime, setPickingTime] = useState<Snoozable | null>(null);
  // Asked from a row's menu (`?zeit=waehlen`): the line opens, the address goes back as it was.
  const wantsTime = new URLSearchParams(search).get('zeit') === 'waehlen';
  useEffect(() => {
    if (!wantsTime || !thread) return;
    const params = new URLSearchParams(search);
    const mail = params.get('mail') ?? undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, as the address asks for it
    setPickingTime({
      threadId,
      messageId: mail,
      outgoing: thread.messages.find((one) => one.id === mail)?.outgoing,
    });
    params.delete('zeit');
    const rest = params.toString();
    void navigate(`${ui.mailThreadPath(threadId)}${rest ? `?${rest}` : ''}`, { replace: true });
  }, [wantsTime, thread, search, threadId, navigate, ui]);
  // A mail of people from outside as cards or as a chat: the page head's button (`MailViewToggle`).
  const [mailView] = useMailLook();
  const asChat = mailView === 'chat';
  // To the chat: an open draft goes into its field under it.
  useEffect(() => {
    if (asChat) setReplying(false);
    // Only as the view changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asChat]);
  // After it: back from the chat, the reply begun stands open.
  useEffect(() => {
    if (!opensBegun) return;
    setReplying(true);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the pane beside the list holds it from here on
    setOpensBegun(false);
  }, [opensBegun, setReplying]);
  // The cards' „all open or closed“, worked from the head's button.
  const [allControl, setAllControl] = useState(0);
  const [allOpen, setAllOpen] = useState(false);
  const own = thread
    ? { address: thread.account.address, name: ui.me.name }
    : { address: '', name: '' };
  const takeBack = useTakeBackMail(workspaceId);
  const sendAgain = useSendMailAgain(workspaceId);
  const [look] = useMailListLook();
  // The opened mail (`mail`), or the whole conversation (`thread`).
  const [deleting, setDeleting] = useState<false | 'mail' | 'thread' | 'draft'>(false);
  // „Antworten“ picked: to its sender only – kept with its draft, or it opened again to everyone.
  const [all, setAll] = useState(() => {
    const target = draftFor(draftKeys.mail(threadId))?.target;
    return target?.kind !== 'mail' || target.all !== false;
  });
  // Whom the reply goes to, once set by hand (else as „Allen antworten“ picks) – kept with its
  // draft – and its fields open.
  const [custom, setCustom] = useState<MailRecipients | null>(() => {
    const target = draftFor(draftKeys.mail(threadId))?.target;
    return (target?.kind === 'mail' && target.recipients) || null;
  });
  // The mail the reply answers, picked by its „Antworten“ – none: the latest that came in.
  const [answering, setAnswering] = useState<string | null>(null);
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  // Whom one wrote with: loaded once a field to add people opens.
  const [bookWanted, setBookWanted] = useState(false);
  const book = useMailAddressBook(workspaceId, recipientsOpen || bookWanted);
  const pinAction = usePinAction(workspaceId, ui.notify);
  const ruleActions = useMailRuleActions(workspaceId, ui.notify);
  const labelAction = useMailLabelAction(workspaceId, ui.notify);
  // A mail passed on or taken back over a new mail already begun: asked first, this goes on once yes.
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  // „Weiterleiten“ › „Per Chat …“: the mail, while one picks where it goes.
  const [forwarding, setForwarding] = useState<MailMessage | null>(null);
  // Where the draft's clip and AI stand: its head's button group (`Composer`'s `headTools`).
  const [headTools, setHeadTools] = useState<HTMLElement | null>(null);
  // Where its format bar stands: the column's bottom rows, in line with its head.
  const [formatBar, setFormatBar] = useState<HTMLElement | null>(null);
  // Files put on the reply: kept with its draft (on every device), up before it goes.
  const replyKey = draftKeys.mail(threadId);
  // Still the opened one? Its answers from the server come after it was left too: then only the
  // draft is told, not the pane – another mail's reply may be open there.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const replyDraft = useDrafts()[replyKey];
  const uploads = (replyDraft?.target?.kind === 'mail' && replyDraft.target.uploads) || [];
  // Its subject in its title, „Re: …“ of the conversation's to start with and typed over there
  // (the user, 2026-12-20); emptied, the server's „Re:“ again.
  const keptSubject = replyDraft?.target?.kind === 'mail' ? replyDraft.target.subject : undefined;
  const replySubject = keptSubject ?? reSubject(thread?.subject ?? '');
  // The signature picked for it (`SignatureChoice`), kept with the draft as its subject is;
  // `undefined`, the mailbox's.
  const signatureId =
    replyDraft?.target?.kind === 'mail' ? replyDraft.target.signatureId : undefined;
  // Its mailbox's signature – or the one picked: under the words being written, and under the
  // sent one at once.
  const mailbox = useMailAccounts(workspaceId).data?.find((one) => one.id === thread?.account.id);
  const signature = signatureText(
    useMailSignatures(workspaceId).data,
    signatureId,
    mailbox?.signature ?? null,
  );
  const reply = useReplyMail({
    workspaceId,
    threadId,
    account: thread?.account ?? { id: '', address: '' },
    me: own,
    signature,
  });
  const giveBack = useGiveBackMail(workspaceId);
  const keepReply = (patch: {
    subject?: string;
    signatureId?: string | null | undefined;
    recipients?: MailRecipients | undefined;
    all?: false | undefined;
    uploads?: MailUpload[];
  }) => {
    const draft = draftFor(replyKey);
    const target = draft?.target;
    const base =
      target?.kind === 'mail'
        ? target
        : thread
          ? ({
              kind: 'mail',
              workspaceId,
              threadId: thread.id,
              name: thread.subject,
              uploads,
              ...(!all && { all }),
            } as const)
          : null;
    if (!base) return;
    const { subject, ...rest } = { ...base, ...patch };
    // The conversation's „Re: …“ is none of its own: closed with nothing else changed, the reply
    // is no draft and stays closed when the mail opens again (the user, 2026-12-21).
    const own = subject !== undefined && subject !== reSubject(thread?.subject ?? '');
    setDraft(replyKey, draft?.text ?? '', own ? { ...rest, subject } : rest, draft?.html);
  };
  const files = useMailUploads({
    accountId: thread?.account.id ?? '',
    uploads,
    onChange: (next) => keepReply({ uploads: next }),
    notify: ui.notify,
  });
  // Files dragged over the mail: put on the reply where they are let go.
  const [dropping, setDropping] = useState(false);
  // A refused answer comes back into the field: the field starts anew with it as its draft.
  const [round, setRound] = useState(0);

  // Esc closes the mail, back to the list – from its draft's fields too: the draft is closed with
  // the conversation, not on its own (the user, 2026-12-21). The draft stays kept.
  const closeHref = `${ui.mailPath}${search}`;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (overlayOpen()) return;
      const inDraft =
        event.target instanceof Element && !!event.target.closest('[data-mail-reply]');
      if (isTextTarget(event.target) && !inDraft) return;
      event.preventDefault();
      void navigate(closeHref);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, closeHref]);
  const count = thread?.messages.length ?? 0;
  const { mutate: markRead } = read;
  const allRead = look.threads === 'open';
  // The mail picked in the list – as a chat, the chat stands there (`MessageList` `focusId`).
  const pickedMail = new URLSearchParams(search).get('mail');
  // Read is the mail opened (`?mail=`, else the newest) – and each one opened in it after
  // (`MailCards`); the others stay new (the user, 2026-12-20: a row per mail).
  const openedMail = pickedMail ?? thread?.messages.at(-1)?.id;
  useEffect(() => {
    // As a chat each mail of it is there to read: all of them read.
    // All of them open (`look.threads`): all of them read too.
    if (count > 0) markRead(asChat || allRead ? threadId : { threadId, messageId: openedMail });
  }, [threadId, count, openedMail, markRead, asChat, allRead]);
  // What „Als ungelesen markieren“ marks: the opened mail – one's own is never new, so then the
  // latest that came in.
  const markTarget =
    count > 1 && !thread?.messages.find((one) => one.id === openedMail)?.outgoing
      ? { threadId, messageId: openedMail }
      : threadId;
  const isNew = useIsMailUnread(workspaceId, markTarget);

  if (query.isError && !thread) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="m-auto">
          <Empty>
            <EmptyHeader>
              <EmptyTitle role="heading" aria-level={2}>
                {t('Mail nicht gefunden')}
              </EmptyTitle>
              <EmptyDescription>{t('Es gibt sie hier nicht mehr.')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      </div>
    );
  }
  if (!thread) return null;

  const group = mailThreadKind(thread.people) === 'group';
  const lastIn = thread.messages.findLast((message) => !message.outgoing);
  const sender = lastIn?.from ?? thread.people[0];
  // More than its sender on the last mail: answering all is a choice (a group chat: always).
  const others = lastIn
    ? [...lastIn.to, ...lastIn.cc].filter(
        (one) => one.address !== thread.account.address.toLowerCase(),
      )
    : [];
  const toAll = group || (others.length > 0 && all);
  const self = thread.account.address.toLowerCase();
  // As the server picks them: the last mail's sender (one's own last mail: whom it went to), and
  // with „Allen antworten“ everyone else on it in Cc.
  const lastOut = thread.messages.findLast((message) => message.outgoing);
  const picked: MailRecipients = (() => {
    const to = lastIn ? [lastIn.from.address] : (lastOut?.to ?? []).map((one) => one.address);
    const cc = toAll
      ? others.map((one) => one.address).filter((address) => !to.includes(address))
      : [];
    return { to, cc, bcc: [] };
  })();
  const recipients = custom ?? picked;
  // Set by hand – kept with the draft, unless it is whom „Allen antworten“ picks anyway; or back to
  // those.
  const setRecipients = (next: MailRecipients | null) => {
    const own = next && JSON.stringify(next) !== JSON.stringify(picked) ? next : null;
    setCustom(own);
    keepReply({ recipients: own ?? undefined });
  };
  const pick = () => setRecipients(null);
  // The names the conversation knows its addresses by – for the chips.
  const names = new Map<string, string>();
  for (const message of thread.messages)
    for (const one of [message.from, ...message.to, ...message.cc])
      if (one.name && one.address !== self) names.set(one.address.toLowerCase(), one.name);
  const conversationId = draftKeys.mail(thread.id);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // Taken back out of the outbox: its words into the field (before what stands there), whom it
  // went to into the fields. A mail that began the conversation goes with it: back into the form
  // of a new mail, as it was – asked first where another is begun there.
  const restore = (messageId: string) => {
    const newMail = draftKeys.newMail(workspaceId);
    const go = () =>
      // Not `mutate` with its callbacks: they never come once the mail was left, and the words went.
      void takeBack.mutateAsync({ threadId, messageId }).then((taken) => {
        // As it went: the signature picked again.
        const signatureId =
          taken.signatureId === (mailbox?.signatureId ?? null) ? undefined : taken.signatureId;
        if (taken.threadGone) {
          setDraft(
            newMail,
            taken.text,
            {
              kind: 'mail-new',
              workspaceId,
              accountId: thread.account.id,
              to: taken.to.join(', '),
              cc: taken.cc.join(', '),
              bcc: taken.bcc.join(', '),
              subject: taken.subject,
              forward: taken.forward ?? null,
              uploads: taken.uploads,
              signatureId,
            },
            taken.html,
          );
          if (here.current) void navigate(`${ui.mailThreadPath(NEW_MAIL)}${search}`);
          return;
        }
        const there = draftFor(conversationId)?.text.trim();
        const kept = draftFor(conversationId)?.target;
        setDraft(
          conversationId,
          there ? `${taken.text}\n\n${there}` : taken.text,
          {
            ...draftTarget,
            uploads: [...(kept?.kind === 'mail' ? (kept.uploads ?? []) : []), ...taken.uploads],
            signatureId,
          },
          // As written, fonts and colours – where nothing else stands in the field.
          there ? null : taken.html,
        );
        // Kept with the draft too, so they are there when the mail opens again.
        if (!group) setRecipients({ to: taken.to, cc: taken.cc, bcc: taken.bcc });
        if (here.current) {
          if (!group && taken.bcc.length > 0) setRecipientsOpen(true);
          setRound((now) => now + 1);
          setReplying(true);
        }
      }, fail);
    if (thread.messages.length === 1 && hasWords(draftFor(newMail))) setReplacing(() => go);
    else go();
  };
  // The field, written into at once (its words in sight).
  const focusReply = () =>
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(
        '[data-mail-reply] [data-slot=input-group-control]',
      );
      field?.focus();
      field?.scrollIntoView({ block: 'nearest' });
    });
  /** Everyone else on a mail: whom it went to, less its sender and oneself. */
  const othersOn = (message: MailMessage) =>
    [...message.to, ...message.cc]
      .map((one) => one.address.toLowerCase())
      .filter((address) => address !== self && address !== message.from.address.toLowerCase());
  // Answering one mail: its sender (one's own: whom it went to), all on it in Cc – the latest
  // one's as „Allen antworten“ picks.
  const replyTo = (message: MailMessage, toEveryone: boolean) => {
    // Its subject and its place in the thread (the user, 2026-12-20); the latest is the default.
    setAnswering(message === lastIn ? null : message.id);
    if (message === lastIn) {
      setAll(toEveryone);
      setCustom(null);
      keepReply({ recipients: undefined, all: toEveryone ? undefined : false });
    } else {
      const to = message.outgoing ? message.to.map((one) => one.address) : [message.from.address];
      const cc = toEveryone ? othersOn(message).filter((address) => !to.includes(address)) : [];
      setRecipients({ to, cc, bcc: [] });
    }
    setFocusDraft(true);
    // As a chat its field is under it already: no draft over the mails.
    if (!asChat) setReplying(true);
    focusReply();
  };
  /** Who a mail passed on says it is from. */
  const forwardedFrom = (message: MailMessage) =>
    message.outgoing ? ui.me.name : mailPersonLine(message.from);
  // Passed on: a new mail from this mailbox with its words (and its attachments along).
  const forwardMail = (message: MailMessage) => {
    const key = draftKeys.newMail(workspaceId);
    const go = () => {
      setDraft(key, forwardedText(message, forwardedFrom(message)), {
        kind: 'mail-new',
        workspaceId,
        accountId: thread.account.id,
        to: '',
        cc: '',
        bcc: '',
        subject: forwardSubject(message.subject || thread.subject),
        forward:
          message.attachments.length > 0 ? { threadId: thread.id, messageId: message.id } : null,
      });
      void navigate(`${ui.mailThreadPath(NEW_MAIL)}${search}`);
    };
    if (hasWords(draftFor(key))) setReplacing(() => go);
    else go();
  };
  const actionsFor = (message: MailMessage): MenuAction[] =>
    isPendingMail(message)
      ? []
      : [
          ...(group
            ? []
            : [
                {
                  label: t('Antworten'),
                  icon: <ArrowUUpLeftIcon />,
                  onSelect: () => replyTo(message, false),
                },
                ...(othersOn(message).length > 0
                  ? [
                      {
                        label: t('Allen antworten'),
                        icon: <ArrowBendDoubleUpLeftIcon />,
                        onSelect: () => replyTo(message, true),
                      },
                    ]
                  : []),
              ]),
          {
            label: t('Weiterleiten'),
            icon: <ArrowUUpRightIcon />,
            onSelect: () => forwardMail(message),
            // As a mail or into a chat (the user, 2026-12-31); F stays the mail.
            submenu: [
              {
                label: t('Per Mail'),
                icon: <EnvelopeSimpleIcon />,
                onSelect: () => forwardMail(message),
              },
              {
                label: t('Per Chat …'),
                icon: <ChatCircleIcon />,
                onSelect: () => setForwarding(message),
              },
            ],
          },
          // One's own: „Erinnern, wenn keine Antwort kommt“ – its times, or one typed in.
          ...(message.outgoing
            ? snoozing.actions(
                { threadId, messageId: message.id, outgoing: true, until: message.remindAt },
                listFolder,
                {
                  reminderSet: !!message.remindAt,
                  onPickTime: () =>
                    setPickingTime({ threadId, messageId: message.id, outgoing: true }),
                },
              )
            : []),
        ];
  // The menu's and the keys' mail: the latest that came in, else the latest.
  const latestMail = lastIn ?? thread.messages.at(-1);
  // The one picked to answer, while it is still there.
  const answered = answering
    ? thread.messages.find((message) => message.id === answering && !isPendingMail(message))
    : undefined;
  const send = (text: string, _files?: unknown, html?: string | null) => {
    const chosen = recipients;
    if (files.pending.length > 0) {
      setDraft(conversationId, text, draftTarget, html);
      setRound((now) => now + 1);
      ui.notify(STILL_UPLOADING, 'danger');
      return;
    }
    if (!group) {
      const refusal = addressRefusal(chosen);
      if (refusal) {
        setDraft(conversationId, text, draftTarget, html);
        setRound((now) => now + 1);
        setRecipientsOpen(true);
        ui.notify(refusal, 'danger');
        return;
      }
    }
    const delay = look.delay;
    const sentFiles = uploads;
    // Off the field with the words – back if it does not go.
    if (hasWords({ text: '', target: draftTarget }))
      setDraft(conversationId, '', {
        ...draftTarget,
        uploads: [],
        subject: undefined,
        recipients: undefined,
      });
    const id = crypto.randomUUID();
    const input = group
      ? { id, text, all: true, delay, uploads: sentFiles }
      : {
          id,
          text,
          all: toAll,
          ...chosen,
          delay,
          uploads: sentFiles,
          rich: true,
          // Written with fonts and colours: its HTML part as written (the user, 2026-12-20).
          ...(html ? { html } : {}),
          ...(replySubject.trim() && { subject: replySubject.trim() }),
          ...(answered && { answers: answered.id }),
          ...(signatureId !== undefined && { signatureId }),
        };
    // It stands in the conversation, waiting where the server is out of reach: the field closes.
    reply.mutateAsync(input).catch((error: Error) => {
      if (!giveBack(id, error, hasWords(draftFor(conversationId)))) return;
      setDraft(conversationId, text, draftTarget, html);
      if (!here.current) return;
      setCustom(custom);
      setAnswering(answered?.id ?? null);
      setRound((now) => now + 1);
      setReplying(true);
    });
    pick();
    setAnswering(null);
    setRecipientsOpen(false);
    setReplying(false);
  };
  const title = mailThreadTitle(thread);
  // In „Entwürfe“ by the conversation's name, as its title here.
  const draftTarget: Extract<DraftTarget, { kind: 'mail' }> = {
    kind: 'mail',
    workspaceId,
    threadId: thread.id,
    name: title,
    uploads,
    // Its own only where they differ (`hasWords`): else an emptied reply would stay a draft.
    ...(replySubject !== reSubject(thread.subject) && { subject: replySubject }),
    ...(custom && { recipients: custom }),
    ...(!all && { all }),
    signatureId,
  };
  const several = thread.messages.length > 1;
  // Another conversation's mail (the next in the list), the list beside it as it is; without a
  // mail named (the one deleted), its newest open.
  const threadHrefAt = (id: string, mail: string | undefined) => {
    const params = new URLSearchParams(search);
    if (mail) params.set('mail', mail);
    else params.delete('mail');
    const rest = params.toString();
    return `${ui.mailThreadPath(id)}${rest ? `?${rest}` : ''}`;
  };
  // The opened mail a row of the list's folder (not one shown from Archiv or Gesendet at its row,
  // `withThreadMails`): only then is it that folder's to move or put off alone.
  const listFolder = mailViewOf(new URLSearchParams(search)).folder;
  const openedListed = queryClient
    .getQueriesData<MailThreadSummary[]>({
      queryKey: mailKeys.threads(workspaceId),
      predicate: (query) => query.queryKey[5] === listFolder,
    })
    .some(([, list]) => list?.some((row) => row.messageId === openedMail));
  // In the Archiv a mail not of its list (shown from elsewhere, not loaded): nothing to bring back
  // from here – not the whole conversation instead.
  const archiveFolder = listFolder === 'archive' && several && !openedListed ? '' : listFolder;
  const archived = {
    threadId,
    messageId: several && openedListed ? openedMail : undefined,
  };
  // Gone from the list (done, put off): the next one in its place – asked before the list changes.
  const goOn = () => {
    const next = mailAfterOpen();
    void navigate(next ? threadHrefAt(next.conversation, next.message) : closeHref, {
      replace: !!next,
    });
  };
  // Done (inbox zero): that mail (several: the opened one) to the archive – the next one in the
  // list opens in its place (the user, 2026-12-20), none left: it closes.
  const done = () => {
    archiving.run(archived, archiveFolder);
    goOn();
  };
  // „Später“: that mail (several: the opened one), or the conversation's in the Posteingang.
  // One's own opened: the alarm sets its reminder („Erinnern, wenn keine Antwort kommt“).
  const openedOwn = thread.messages.find((one) => one.id === openedMail)?.outgoing === true;
  const snoozed: Snoozable = openedOwn
    ? { threadId, messageId: openedMail, outgoing: true }
    : { threadId, messageId: several && openedListed ? openedMail : undefined };
  const replyKeys = latestMail
    ? {
        // E as a mail program's „Erledigt“ (the user, 2026-12-20: inbox zero).
        e: () => {
          if (listFolder === 'inbox') done();
        },
        r: () => replyTo(latestMail, false),
        a: () => replyTo(latestMail, othersOn(latestMail).length > 0),
        f: () => {
          if (!isPendingMail(latestMail)) forwardMail(latestMail);
        },
      }
    : {};
  const sendMailAgain = (message: MailMessage) =>
    sendAgain.mutate(
      { threadId, messageId: message.id },
      {
        onError: (error) =>
          ui.notify(t('Nicht gesendet: {{message}}', { message: error.message }), 'danger'),
      },
    );
  const actions: MenuAction[] = [
    ...(latestMail ? actionsFor(latestMail) : []),
    // Several mails: the head's actions are the opened mail's (`?mail=`, else the newest), each
    // with one for the whole conversation (the user, 2026-12-20); pinned is the conversation.
    several
      ? {
          ...pinAction('mail', thread.id, thread.pinnedAt),
          label: thread.pinnedAt ? t('Verlauf lösen') : t('Verlauf anpinnen'),
        }
      : pinAction('mail', thread.id, thread.pinnedAt),
    // New again: it stays open and new, as a chat (the user, 2026-12-26), its row bold in the list.
    unreadAction(isNew, (again) =>
      (again ? unreadAgain : read).mutate(markTarget, { onError: fail }),
    ),
    // Out of the inbox (inbox zero) – gone from the list, the next one opens.
    ...(latestMail && !latestMail.outgoing
      ? snoozing.actions(snoozed, listFolder, {
          onDone: listFolder === 'inbox' ? goOn : undefined,
          onPickTime: () => setPickingTime(snoozed),
        })
      : []),
    ...archiving.actions(archived, archiveFolder).map((action) => ({
      ...action,
      onSelect: () => {
        action.onSelect();
        goOn();
      },
    })),
    ...spamActions(thread, (isSpam) =>
      spam.mutate(
        { threadId, messageId: several ? openedMail : undefined, spam: isSpam },
        { onError: fail },
      ),
    ),
    ...(several && !thread.spam
      ? [
          {
            label: t('Verlauf als Spam markieren'),
            icon: <WarningOctagonIcon />,
            onSelect: () => spam.mutate({ threadId, spam: true }, { onError: fail }),
          },
        ]
      : []),
    // The opened mail's sender's label (the user, 2026-12-20), as in the row's menu.
    ...labelAction(
      mailLabelTarget(
        threadId,
        thread.messages.find((message) => message.id === openedMail) ?? latestMail,
      ),
    ),
    ...ruleActions(threadId, thread.ruleSender, thread.spam),
    {
      label: t('Löschen'),
      icon: <TrashIcon />,
      tone: 'danger',
      onSelect: () => setDeleting('mail'),
    },
    ...(several
      ? [
          {
            label: t('Verlauf löschen'),
            icon: <TrashIcon />,
            tone: 'danger' as const,
            onSelect: () => setDeleting('thread'),
          },
        ]
      : []),
  ];
  // The head's own buttons: „Antworten“, and in the Posteingang „Erledigt“ and „Später“.
  const onButtons = new Set([
    ...(!group && latestMail ? [t('Antworten')] : []),
    ...(listFolder === 'inbox' ? [t('Erledigt'), t('Später')] : []),
  ]);
  const peopleAuthors = thread.people.map((each) => mailAuthor(each, ui.home?.people ?? []));
  // Asked first where words stand in it, for nothing brings it back: last in the head's group, after the field's clip and AI.
  const discardDraft = () => {
    dropDraft(replyKey);
    setCustom(null);
    setRound((now) => now + 1);
    setReplying(false);
  };
  const deleteDraft = (
    <Button
      aria-label={t('Entwurf löschen')}
      title={t('Entwurf löschen')}
      size="icon"
      variant="outline"
      onPress={() => (hasWords(draftFor(replyKey)) ? setDeleting('draft') : discardDraft())}
    >
      <TrashIcon />
    </Button>
  );
  // A group, or a mail shown as a chat: its field under it, plain, as a chat's.
  const chatLike = group || asChat;
  const composer = (
    <Composer
      key={`${conversationId}:${round}`}
      conversationId={conversationId}
      target={draftTarget}
      placeholder={
        asChat && !group
          ? replyCount(recipients)
          : group || !sender
            ? t('Antwort an alle')
            : recipients.to.length + recipients.cc.length > 1
              ? t('Antwort an alle')
              : t('Antwort an {{mailName}}', { mailName: mailName(sender) })
      }
      people={[]}
      onSend={send}
      // A mail's: fonts, sizes, colours, places (a group's chat stays a message).
      styled={!chatLike}
      signature={chatLike ? null : signature}
      signatureChoice={
        chatLike ? null : (
          <SignatureChoice
            workspaceId={workspaceId}
            mailboxDefault={mailbox?.signatureId ?? null}
            value={signatureId}
            onChange={(next) => keepReply({ signatureId: next })}
          />
        )
      }
      // Beside the list the focus stays there; a draft opened by R or „Antworten“ takes it
      // (`focusReply`).
      focusOnOpen={chatLike ? !split : focusDraft && 'asked'}
      // Esc in the draft's field closes the mail (the draft kept), as from its other fields.
      onEscape={
        chatLike
          ? answered
            ? () => setAnswering(null)
            : undefined
          : () => void navigate(closeHref)
      }
      // A mail's reply the whole of its column, a group's under the chat with its cap.
      maxHeight={chatLike ? undefined : Infinity}
      variant={chatLike ? 'float' : 'page'}
      // A mail's draft: its clip in its head, sent by the page's „Senden“ (the user,
      // 2026-12-20).
      headTools={chatLike ? null : headTools}
      formatBar={chatLike ? null : formatBar}
      headToolsAfter={deleteDraft}
      // Letters are the mail's keys here (R, A, F; j/k in the list).
      typeInto={false}
      // A mail goes out on ⌘↵ (as a new one), Enter breaks the line.
      sendKey="mod-enter"
      // A mail's reply with its format bar, out with an HTML part made of its marks (the user,
      // 2026-12-20); a colleagues' chat plain, as before.
      rich={!chatLike}
      // A mail as a chat: whom the reply goes to and who is in Cc, side by side (the user,
      // 2026-12-20) – pressed, the fields to add and take away people open above the field.
      leading={
        asChat && !group ? (
          <ReplyPeople
            recipients={recipients}
            onChange={setRecipients}
            names={names}
            book={book.data}
            onBook={() => setBookWanted(true)}
          />
        ) : undefined
      }
      onFiles={(picked) => {
        files.add(picked);
        focusReply();
      }}
    />
  );

  // Over the mails, the one answered right under it (the user, 2026-12-20) – no box around it, its
  // rows on the page's row grid as the mails' (the user, 2026-12-21).
  const draft = (
    <section aria-label={t('Antwort')} data-mail-reply className="flex min-w-0 shrink-0 flex-col">
      <header className={PAGE_HEADER}>
        {/* In the fields' column of marks (`rowMarkClass`): over „@“, its title over the names. */}
        <span className={rowMarkClass}>
          <PencilSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
        </span>
        {/* Its subject, typed where it stands as a new mail's (`MailCompose`): no frame, its word
            as placeholder (the user, 2026-12-20); left empty, the conversation's with „Re:“. As high as
            the mail's head beside it (32px): its buttons on the same line. */}
        <Input
          aria-label={t('Betreff')}
          placeholder={t('Betreff')}
          value={replySubject}
          maxLength={500}
          onChange={(event) => keepReply({ subject: event.target.value })}
          className={cn(
            MAIL_SUBJECT,
            FIELD_BARE,
            'h-8 pointer-coarse:h-9 min-w-0 flex-1 rounded-none px-0 shadow-none focus-visible:ring-0 md:text-lg',
          )}
        />
        {/* Clip, AI and delete as one button group, put here by the field (`headTools`). */}
        {/* The field's buttons straight in the group: its first and last as shadcn rounds them. */}
        {/* No close of its own: one closing it closes the conversation (the user, 2026-12-21). */}
        <ButtonGroup ref={setHeadTools} />
        {!split && <SendMailButton />}
      </header>
      <div className="mt-1 flex min-w-0 flex-col gap-0.5">
        <ReplyRecipients
          recipients={recipients}
          onChange={setRecipients}
          open={recipientsOpen}
          onOpenChange={setRecipientsOpen}
          names={names}
          book={book.data}
        />
        {/* The format bar's row (`formatBar`): over the words, as a new mail's (`MailCompose`). */}
        {!phone && <div ref={setFormatBar} className="min-h-(--row-height) shrink-0" />}
        <MailUploads uploads={uploads} pending={files.pending} onRemove={files.remove} />
        {composer}
      </div>
      {/* On a phone under its field. */}
      {phone && <div ref={setFormatBar} className="shrink-0" />}
      {/* Parted from the first mail below by a row with the line, as the mails from each other
          (`MailCards`, the user, 2026-12-21). */}
      <div className="flex h-8 pointer-coarse:h-9 items-center">
        <Separator />
      </div>
    </section>
  );
  // Opening and closing: Aufklappen as everywhere (`Fold`, the user, 2026-12-21) – the mails below
  // moving down and up, its gap to them growing and going with it.
  const draftFold = (
    <Fold
      open={replying}
      appear={phone && draftAsked}
      onClosed={() => setDraftThere(false)}
      className="shrink-0"
    >
      {draft}
    </Fold>
  );
  return (
    <section
      aria-label={title}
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
        if (!group) setReplying(true);
        focusReply();
      }}
      // A mail's frame right under the subject's row, as the list's first row under its head.
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col', group ? 'gap-3' : 'gap-0')}
    >
      {/* Its buttons clear of a side panel, as a page's head. */}
      <header style={giveWay.style} className={cn(PAGE_HEADER, giveWay.className, 'empty:hidden')}>
        {/* The subject alone over mails: who wrote stands once, at each mail (`MailCards`). On a
            phone it is the page's title (`MailThreadPage`). */}
        {!phone && (
          <>
            {group && <UsersIcon className="size-4 shrink-0 text-muted-foreground" />}
            <h1 className={cn(MAIL_SUBJECT, 'flex-1')}>{title}</h1>
          </>
        )}
        <PathEnd>
          {/* What Slider moved, to be checked; else plain spam as the provider put it. */}
          {spamMarkOf(thread) ? (
            <SpamMark thread={thread} />
          ) : (
            thread.spam && (
              <Badge variant="destructive">
                <WarningOctagonIcon />
                {t('Spam')}
              </Badge>
            )
          )}
          {group && peopleAuthors.length > 0 && (
            <AvatarStack authors={peopleAuthors} max={4} size="sm" interactive />
          )}
        </PathEnd>
        <BarActions>
          {!group && latestMail && (
            <PageAction
              icon={<ArrowUUpLeftIcon />}
              label={t('Antworten')}
              word={t('Antwort')}
              title={t('Antworten (R)')}
              aria-expanded={replying}
              onPress={() => replyTo(latestMail, false)}
            />
          )}
          {/* Several mails as cards: all open, or back to the one opened from the list (the user,
            2026-12-20) – right of „Antworten“. */}
          {!group && !asChat && several && (
            <PageAction
              icon={allOpen ? <ArrowsInLineVerticalIcon /> : <CaretUpDownIcon />}
              label={allOpen ? t('Alle zuklappen') : t('Alle aufklappen')}
              word={allOpen ? t('Alle zu') : t('Alle auf')}
              onPress={() => setAllControl((count) => count + 1)}
            />
          )}
          {/* Ticked off (inbox zero): to the archive, the next mail in its place. */}
          {listFolder === 'inbox' && (
            <PageAction
              icon={<ChecksIcon />}
              label={t('Erledigt')}
              word={t('Erledigt')}
              title={t('Erledigt (E)')}
              onPress={done}
            />
          )}
          {/* „Später“: its times beside the tick (inbox zero). */}
          {listFolder === 'inbox' && (
            <ActionMenu
              label={t('Später')}
              triggerIcon={AlarmIcon}
              triggerWord={t('Später')}
              actions={snoozing.times(snoozed, {
                onDone: goOn,
                onPickTime: () => setPickingTime(snoozed),
              })}
            />
          )}
        </BarActions>
        {/* Not again in the menu what has its own button beside it (the user, 2026-12-20). */}
        <PathEnd>
          <ActionMenu
            label={t('Aktionen für „{{title}}“', { title })}
            actions={actions.filter((action) => !onButtons.has(action.label))}
          />
        </PathEnd>
        {/* A phone has its button back in the bar, or over the page (`PageBack`). */}
        {!phone && (
          <Button
            aria-label={t('Schließen')}
            title={t('Schließen (Esc)')}
            size="icon"
            onPress={() => void navigate(closeHref)}
            variant="ghost"
          >
            <XIcon />
          </Button>
        )}
      </header>
      {pickingTime && (
        <UnderHead>
          <MailTimeLine
            label={pickingTime.outgoing ? t('Erinnern, wenn keine Antwort kommt') : t('Später')}
            action={pickingTime.outgoing ? t('Erinnern') : t('Später')}
            onClose={() => setPickingTime(null)}
            onPick={(at) => {
              snoozing.put(pickingTime, at);
              setPickingTime(null);
              if (!pickingTime.outgoing && listFolder === 'inbox') goOn();
            }}
          />
        </UnderHead>
      )}
      {/* 4px under the head, as the list's rows under its column names (`ListHeader`): beside
          the list, the first mail's row stands level with the list's first (the user, 2026-12-19). */}
      <div className="relative mt-1 flex min-h-0 flex-1 flex-col gap-3">
        {dropping && <FileDropHint />}
        {group ? (
          <MailChat
            thread={thread}
            foot={
              <>
                <MailUploads uploads={uploads} pending={files.pending} onRemove={files.remove} />
                {composer}
              </>
            }
          />
        ) : asChat ? (
          <MailChat
            thread={thread}
            asMail
            focus={pickedMail}
            answering={answered?.id}
            signature={signature}
            keys={replyKeys}
            // As a chat: everyone on it, its Cc along (the user, 2026-12-20).
            onReplyTo={(message) => replyTo(message, true)}
            onTakeBack={(message) => restore(message.id)}
            onSendAgain={sendMailAgain}
            foot={
              <>
                {/* As a chat, answered under it (the user, 2026-12-20). */}
                {answered && (
                  <MailAnswering
                    message={answered}
                    name={answered.outgoing ? ui.me.name : mailName(answered.from)}
                    // Back to the latest, and to whom it picks.
                    onClear={() => {
                      setAnswering(null);
                      pick();
                    }}
                  />
                )}
                <MailUploads uploads={uploads} pending={files.pending} onRemove={files.remove} />
                {composer}
              </>
            }
          />
        ) : (
          <>
            {/* On a phone in the page's head, over the list that rolls under it – there only
                while it is shown: closed it would keep a gap in the head. */}
            {phone ? draftThere && <UnderHead>{draftFold}</UnderHead> : draftFold}
            <MailCards
              // Each conversation its own: what was opened in one is not carried to the next.
              key={thread.id}
              onOpened={(messageId) => markRead({ threadId, messageId })}
              allControl={allControl}
              onAllOpen={setAllOpen}
              startOpen={look.threads === 'open'}
              thread={thread}
              focusId={pickedMail ?? undefined}
              actionsFor={actionsFor}
              keys={replyKeys}
              onTakeBack={(message) => restore(message.id)}
              onSendAgain={sendMailAgain}
            />
          </>
        )}
      </div>
      {replacing && (
        <ConfirmDialog
          title={t('Neue Mail ersetzen?')}
          description={t(
            'Du hast schon eine neue Mail angefangen. Diese hier tritt an ihre Stelle.',
          )}
          confirmLabel={t('Ersetzen')}
          onClose={() => setReplacing(null)}
          onConfirm={() => {
            setReplacing(null);
            replacing();
          }}
        />
      )}
      {deleting === 'draft' && (
        <ConfirmDialog
          title={t('Entwurf löschen?')}
          description={t('Was du geschrieben hast, ist dann weg.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            discardDraft();
          }}
        />
      )}
      {forwarding && (
        <ForwardDialog
          mail={{ threadId, messageId: forwarding.id }}
          text={forwardedChatText(forwarding, forwardedFrom(forwarding))}
          onClose={() => setForwarding(null)}
        />
      )}
      {deleting && deleting !== 'draft' && (
        <ConfirmDialog
          title={deleting === 'thread' ? t('Verlauf löschen?') : t('Mail löschen?')}
          description={
            deleting === 'thread'
              ? t(
                  'Alle Mails darin verschwinden hier. Im Postfach auf dem Mail-Server bleiben sie.',
                )
              : t('Sie verschwindet hier. Im Postfach auf dem Mail-Server bleibt sie.')
          }
          confirmLabel={t('Löschen')}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            // One mail of several: the conversation stays open without it.
            const one = deleting === 'mail' && several && openedMail;
            setDeleting(false);
            remove.mutate([one ? { threadId, messageId: one } : threadId], { onError: fail });
            void navigate(one ? threadHrefAt(threadId, undefined) : closeHref, { replace: true });
          }}
        />
      )}
    </section>
  );
}
