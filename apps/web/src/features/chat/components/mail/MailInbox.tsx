import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  ListLayout,
  Rect,
  Size,
  Virtualizer,
  type Key,
  type PressEvent,
} from 'react-aria-components';
import { mailRowSize, setMailRows } from '../../lib/mail-rows';

/**
 * The list's rows laid out by React Aria's Virtualizer – only those in sight are in the page, an
 * archive of thousands as quick as a few (the user, 2026-12-21). The room under a row is part of
 * it and grows and shrinks with it, so a row coming or going moves the ones below smoothly; and
 * one at no height yet keeps a hair, as the Virtualizer draws only rows with room
 * (`Rect.intersects`) – one starting to grow in would be gone.
 */
class MailRowsLayout extends ListLayout<object> {
  /**
   * Its rows are turning from one line to two or back (`useReflow`): from where to where they are in
   * sight, before or after. Only those are drawn, and what is measured is on its way.
   */
  static turning: { top: number; bottom: number } | null = null;

  /** Another height a row: the heights kept of the old one go, also of rows out of sight. */
  protected override shouldInvalidateEverything(
    context: Parameters<ListLayout<object>['shouldInvalidateEverything']>[0],
  ): boolean {
    const next = context.layoutOptions?.estimatedRowSize;
    return (
      super.shouldInvalidateEverything(context) ||
      (next !== undefined && next !== this.estimatedRowSize)
    );
  }

  override getVisibleLayoutInfos(rect: Rect) {
    const { turning } = MailRowsLayout;
    return super.getVisibleLayoutInfos(
      turning && rect.height > 1
        ? new Rect(rect.x, turning.top, rect.width, turning.bottom - turning.top)
        : rect,
    );
  }

  override updateItemSize(key: Key, size: Size): boolean {
    const { height, gap } = mailRowSize();
    if (MailRowsLayout.turning)
      return super.updateItemSize(key, new Size(size.width, this.estimatedRowSize ?? height + gap));
    // Never more than a whole row: its buttons' unseen touch room (`pageRowClass`) reaches out of it
    // and is measured with it.
    const whole = (this.estimatedRowSize ?? height + gap) - gap;
    const shown = Math.min(size.height, whole);
    return super.updateItemSize(
      key,
      new Size(size.width, Math.max(1, shown + (gap * shown) / whole)),
    );
  }
}
const rowsLayout = (tall: boolean) => {
  const { height, gap } = mailRowSize(tall);
  return { estimatedRowSize: height + gap, gap: 0 };
};
import { AnimatePresence, motion, PresenceContext } from 'motion/react';
import { createPortal, flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ALL_MAILBOXES,
  MAIL_LISTED_FILES,
  mailThreadKind,
  type MailThread,
  type MailThreadSummary,
} from '@slider/shared';
import { splitQuote } from '@eigen/mail-parts';
import {
  MAIL_LISTED,
  MAIL_LISTED_MAX,
  NO_MAIL_COLUMNS,
  prefetchMailThread,
  useMailColumnsOnServer,
  useDeleteMailThreads,
  useMailFolder,
  useMailSearch,
  useMailSearchOnServer,
  useMailSpam,
  useMailThread,
  useOlderMail,
  useReadMailThread,
  useUnreadMailThread,
} from '@/lib/api';
import { Empty, usePagePicks } from '@/features/cloud';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { cn } from '@/lib/utils';
import { highlightedRowClass, openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { TABLET_QUERY } from '@/lib/narrow-query';
import {
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  rowSizes,
  twoRowsClass,
} from '@/lib/page-row';
import { PHONE_QUERY } from '@/lib/path-end';
import { useDebounced } from '@/hooks/use-debounced';
import { useMediaQuery } from '@/hooks/use-media-query';
import { rowLabelTarget, useMailLabelAction } from '../../hooks/useMailLabelAction';
import { useMailRuleActions } from '../../hooks/useMailRuleActions';
import { useMailArchiveActions } from '../../hooks/useMailArchiveActions';
import { useMailSnoozeActions } from '../../hooks/useMailSnoozeActions';
import { whenPlanned } from '../../lib/later';
import { usePinAction } from '../../hooks/usePinAction';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { useNoMailboxMessage } from '../../hooks/useNoMailboxMessage';
import { useChat } from '../../hooks/useChat';
import { INBOX, mailGroupName, mailName, spamActions, spamMarkOf } from '../../lib/mail';
import { mailAfterOpen } from '../../lib/next-mail';
import { pinnedFirst } from '../../lib/pins';
import { dateTimeOf, stampOf } from '../../lib/time';
import { PinnedMark } from '../PinnedMark';
import { Unread } from '../Unread';
import { UserAvatar } from '@/components/user-avatar';
import { MailAvatar } from './MailAvatar';
import { MailFiles } from './MailFiles';
import { MailLabel } from './MailLabel';
import { useMailTurn } from './MailSort';
import { MAIL_LABELS } from '../../lib/mail-labels';
import { SpamMark } from './SpamMark';
import type { MailViewState } from '../../hooks/useMailView';
import { Button, LinkButton } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, type MenuAction } from '@/components/action-menu';
import { SwipeRow, type SwipeAction } from '@/components/ui/swipe-row';
import { MailPersonChip } from './MailPeople';
import {
  Fold,
  MOVING_AT_MOST,
  PAGE_SLIDE,
  useMotionTiming,
  useReflow,
  useRowFoldProps,
} from '@/components/motion';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import {
  ArrowsInLineVerticalIcon,
  AlarmIcon,
  CaretUpDownIcon,
  ChecksIcon,
  EnvelopeSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  EnvelopeIcon,
  TrashIcon,
  UsersIcon,
  WarningOctagonIcon,
  PaperclipIcon,
} from '@phosphor-icons/react';

const byDateOf = (list: readonly MailThreadSummary[], oldestFirst: boolean) =>
  [...list].sort((a, b) =>
    oldestFirst ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt),
  );

/**
 * A mail in the list (its GridList's item): its menu also at the pointer – right click, long
 * press, Shift+F10 –, on one of several picked their shared one.
 */
/** A row's key: its mail's (a row per mail), else its conversation's. */
const rowKey = (row: MailThreadSummary) => row.messageId ?? row.id;
/** A row lying elsewhere (`withThreadMails`): nothing to tick off or put off from here. */
const NO_MOVES = { actions: (..._: unknown[]): MenuAction[] => [] };

/**
 * The open conversation's every mail in the list, each at its time among the rows: the rows here
 * and, made from the conversation, those lying elsewhere – read, each its own sender. Not in this
 * list at all: as it is.
 */
function withThreadMails(
  list: MailThreadSummary[],
  thread: MailThread | undefined,
  oldestFirst: boolean,
  myName: string,
): { rows: MailThreadSummary[]; mirrors: ReadonlySet<string> } {
  const at = thread ? list.findIndex((each) => each.id === thread.id) : -1;
  if (!thread || at < 0) return { rows: list, mirrors: new Set() };
  const here = list.filter((each) => each.id === thread.id);
  const known = new Set(here.map((each) => each.messageId));
  const base = here[0]!;
  const others: MailThreadSummary[] = thread.messages
    .filter((message) => !known.has(message.id) && !message.outbox)
    .map((message) => ({
      ...base,
      messageId: message.id,
      subject: message.subject.trim() || base.subject,
      person: message.outgoing ? { ...message.from, name: myName } : message.from,
      snippet: splitQuote(message.text).fresh.replace(/\s+/g, ' ').trim(),
      unread: 0,
      outgoing: message.outgoing,
      updatedAt: message.sentAt,
      sentAt: undefined,
      attachments: message.attachments.length,
      files: undefined,
      label: null,
      labelSet: false,
      pinnedAt: null,
      snoozedUntil: undefined,
      reminded: undefined,
      moreTo: undefined,
    }));
  // Each where its time puts it among the list's rows (the user, 2026-12-20); pinned stay on top.
  const pinned = list.filter((each) => each.pinnedAt);
  return {
    rows: [
      ...pinned,
      ...byDateOf([...list.filter((each) => !each.pinnedAt), ...others], oldestFirst),
    ],
    // Lying elsewhere: shown, not this folder's to tick off or put off.
    mirrors: new Set(others.map(rowKey)),
  };
}

/** A row's swipe has room for one word an action; else its menu's. */
const SWIPE_WORDS: Record<string, string> = {
  'In den Posteingang': 'Posteingang',
  'Als Spam markieren': 'Spam',
};

/** What a mail's row uncovers, swiped (`SwipeRow`) – an action with a `submenu` opens that there. */
interface MailSwipe {
  lead: readonly (Omit<SwipeAction, 'onSelect'> & { action: MenuAction })[];
  trail: MailSwipe['lead'];
  lines: 'one' | 'two';
}

/** shadcn's grid list row as a motion part, for a row that grows into its place (`appear`). */
const MotionGridListItem = motion.create(GridListItem) as typeof GridListItem;

/**
 * The key once the page has drawn two quick frames in a row after it changed (or a second at most)
 * – the browser free again, the work of showing it done.
 */
function useSettledAfter(key: string): string | undefined {
  const [settled, setSettled] = useState<string>();
  useEffect(() => {
    let quick = 0;
    let last = performance.now();
    const until = last + 1000;
    let id = requestAnimationFrame(function tick(now) {
      quick = now - last < 50 ? quick + 1 : 0;
      last = now;
      if (quick >= 2 || now > until) setSettled(key);
      else id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [key]);
  return settled;
}

function MailItem({
  id,
  textValue,
  menuLabel,
  actions,
  swipe,
  several,
  onSelectionMenu,
  onFetch,
  justClosed,
  appear = false,
  leave = false,
  isOpen,
  conversation,
  message,
  onPress,
  className,
  children,
}: {
  /** Its row's key: the mail's id (a row per mail), else the conversation's. */
  id: string;
  /** The conversation it is of, and which mail – where ↑/↓ open it (`useMailKeys`). */
  conversation: string;
  message: string | undefined;
  /** Open beside the list: where ↑/↓ go on from. */
  isOpen: boolean;
  textValue: string;
  menuLabel: string;
  actions: readonly MenuAction[];
  /** Under a finger: what a swipe sideways uncovers. */
  swipe: MailSwipe | undefined;
  /** Picked with others: a right click is for all of them. */
  several: boolean;
  onSelectionMenu: ((at: { x: number; y: number }) => void) | undefined;
  /** Fetched ahead under the pointer or the focus: opened, it is there at once. */
  onFetch: () => void;
  /** The mail just closed: ↑/↓ go on from it (`useMailKeys`). */
  justClosed?: boolean;
  /** Come in just now (back, new, a mail of the open conversation): it grows into its place. */
  appear?: boolean;
  /** Going (done, put off, its conversation closed): it shrinks away, the rows below closing up. */
  leave?: boolean;
  /** Pressed: what React Aria's pick leaves out (`MailInbox`'s `pressRow`). */
  onPress: (event: PressEvent) => void;
  className: string;
  children: ReactNode;
}) {
  const menu = useRowMenu();
  // „Später“ swiped: its times, under it.
  const [times, setTimes] = useState<{
    label: string;
    actions: readonly MenuAction[];
    at: { x: number; y: number };
  } | null>(null);
  const swiped = (side: MailSwipe['lead']): SwipeAction[] =>
    side.map(({ action, ...look }) => ({
      ...look,
      onSelect: (at) =>
        action.submenu
          ? setTimes({ label: action.label, actions: action.submenu, at })
          : action.onSelect(),
    }));
  // Aufklappen as everywhere (`useRowFoldProps`, the user, 2026-12-21): from no height to its own
  // and back, the rows below making room or closing up – its room below too (`MailRowsLayout`), so
  // nothing else moves at once. Only a row coming in starts from none; still: it just stands.
  const fold = useRowFoldProps();
  const Item = fold ? MotionGridListItem : GridListItem;
  const row = (
    <Item
      {...fold?.({ appear, leave })}
      id={id}
      textValue={textValue}
      {...{
        [SELECT_ID]: id,
        'data-mail-thread': id,
        'data-mail-conversation': conversation,
        'data-mail-message': message,
        'data-mail-open': isOpen || undefined,
        'data-mail-closed': justClosed || undefined,
      }}
      // On the way down: held, React Aria would pick the row itself – and a pick opens the mail.
      {...menu.captureProps}
      onContextMenu={(event: MouseEvent<HTMLElement>) => {
        if (several && onSelectionMenu && !event.shiftKey) {
          event.preventDefault();
          return onSelectionMenu({ x: event.clientX, y: event.clientY });
        }
        menu.captureProps.onContextMenu(event);
      }}
      onMouseEnter={onFetch}
      onFocus={onFetch}
      onPress={onPress}
      className={cn(className, ROW_MENU_CLASS)}
    >
      {swipe ? (
        <SwipeRow
          lead={swiped(swipe.lead)}
          trail={swiped(swipe.trail)}
          lines={swipe.lines}
          enabled={!menu.at}
          className="gap-3"
        >
          {children}
        </SwipeRow>
      ) : (
        children
      )}
      {menu.at && (
        <ActionContextMenu label={menuLabel} actions={actions} at={menu.at} onClose={menu.close} />
      )}
      {times && <ActionContextMenu {...times} onClose={() => setTimes(null)} />}
    </Item>
  );
  // Out of the list's AnimatePresence (`initial={false}` for the folder's first show): that stays
  // in its context for good and would let a row come in at once, not grow.
  return Item === MotionGridListItem ? (
    <PresenceContext.Provider value={null}>{row}</PresenceContext.Provider>
  ) : (
    row
  );
}

/** How far ahead of the list's end its next part is fetched – before one gets there. */
const AHEAD_PX = 600;
/**
 * Searches asked of the server lately (mailbox and words) – back from a mail, the same search is
 * not swept through the server again.
 */
const searchedOnServer = new Map<string, number>();
/** The date and the row's button, the same width in the head and each row: „17. Dez 26 08:25“. */
const DATE_COLUMN = 'w-35 shrink-0';

/**
 * The columns keep their places, nothing of our own hides one (the user, 2026-12-20): narrower,
 * the date holds its width and pushes the others together from the right – „Inhalt“ first, as
 * the one that takes what is left.
 */
const COLUMNS = {
  person: 'min-w-0 overflow-hidden',
  subject: 'min-w-0 overflow-hidden',
  text: '',
  label: 'w-36 min-w-0 overflow-hidden',
  files: 'w-16 min-w-0 overflow-hidden',
  /** Room for one file only (`useFileSlots`): as wide as its paperclip, clear of „Datum“'s arrow. */
  filesNarrow: 'mr-2 w-4 shrink-0',
  date: '',
};
/** The files' rings (`MailFiles`) in the ground of their row (`pageRowClass`, `selection-classes`). */
const FILE_RINGS = {
  open: '[&_[data-slot=avatar]]:ring-primary [&_[data-slot=avatar-group-count]]:ring-primary',
  lit: '[&_[data-slot=avatar]]:ring-accent [&_[data-slot=avatar-group-count]]:ring-accent',
  /** Another mail of the open conversation (`bg-muted`). */
  muted: '[&_[data-slot=avatar]]:ring-muted [&_[data-slot=avatar-group-count]]:ring-muted',
  plain:
    '[&_[data-slot=avatar]]:ring-background [&_[data-slot=avatar-group-count]]:ring-background group-hover:[&_[data-slot=avatar]]:ring-muted group-hover:[&_[data-slot=avatar-group-count]]:ring-muted group-data-focus-visible:[&_[data-slot=avatar]]:ring-muted group-data-focus-visible:[&_[data-slot=avatar-group-count]]:ring-muted',
};
const SEARCHED_MS = 10 * 60_000;
/** A `sm` avatar and its ring; each more in the group 1rem (shadcn's `-space-x-2`). */
const FILE_REM = 1.75;

/**
 * How many avatars „Anhang“ holds, the same in every row (the user, 2026-12-20): its files at
 * most `MAIL_LISTED_FILES`, fewer as it narrows, the count („+3“) growing; room for one only,
 * the column is one paperclip (`1`) and gives the rest to the others – back when „Inhalt“ (the
 * one that takes what is left) has the room for two again. Measured on the list's first row
 * (`data-col`).
 */
function useFileSlots(list: string) {
  const [slots, setSlots] = useState(MAIL_LISTED_FILES);
  useEffect(() => {
    const rows = document.querySelector<HTMLElement>('[data-mail-list]');
    if (!rows || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const text = rows.querySelector<HTMLElement>('[data-col=text]');
      const files = rows.querySelector<HTMLElement>('[data-col=files]');
      if (!text || !files) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const fits = (width: number) =>
        Math.min(MAIL_LISTED_FILES, Math.max(1, Math.floor(width / rem - FILE_REM) + 1));
      setSlots((was) => fits(was === 1 ? text.offsetWidth + files.offsetWidth : files.offsetWidth));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(rows);
    measure();
    return () => observer.disconnect();
  }, [list]);
  return slots;
}

/** Narrower than this (rem) a tablet's columns say no names any more: a mail takes two rows. */
const NARROW_REM = 40;

/**
 * Whether the list is too narrow for its columns – on a tablet only, whose words are larger. Turning
 * while it stands there (the side bar folded, a mail opened beside it), its rows and heads go to
 * their new places (`useReflow`, the user, 2026-12-24), and the open mail, else the topmost in
 * sight, keeps its place.
 */
function useNarrowList(box: HTMLElement | null, head: HTMLElement | undefined) {
  const tablet = useMediaQuery(TABLET_QUERY);
  const [narrow, setNarrow] = useState(false);
  const reflow = useReflow();
  const turn = useEffectEvent((list: HTMLElement, to: boolean) => {
    const rows = () => [...list.querySelectorAll<HTMLElement>('[data-mail-thread]')];
    const scroller = list.closest<HTMLElement>('[data-mail-scroll]');
    const view = scroller?.getBoundingClientRect();
    const inSight = (row: HTMLElement) => {
      const { top, bottom } = row.getBoundingClientRect();
      return !!view && bottom > view.top + 1 && top < view.bottom - 1;
    };
    // Its place in the list, by its row's box in the Virtualizer: every row is as high.
    const placeOf = (row: HTMLElement) => row.parentElement?.offsetTop ?? 0;
    const seen = rows()
      .filter(inSight)
      .sort((a, b) => placeOf(a) - placeOf(b));
    const kept = seen.find((row) => row.dataset.mailOpen) ?? seen[0];
    const step = (tall: boolean) => {
      const { height, gap } = mailRowSize(tall);
      return height + gap;
    };
    const nth = (row: HTMLElement | undefined) => (row ? Math.round(placeOf(row) / step(!to)) : 0);
    const down = nth(kept) * (step(to) - step(!to));
    const top = scroller?.scrollTop ?? 0;
    // Where the window will stand over the list, and the rows in it now.
    const over = (view?.top ?? 0) - list.getBoundingClientRect().top + down;
    const turning = {
      top: Math.max(0, Math.min(over, nth(seen[0]) * step(to))),
      bottom: Math.max(
        over + (view?.height ?? window.innerHeight),
        (nth(seen.at(-1)) + 1) * step(to),
      ),
    };
    reflow({
      rows: () =>
        rows().flatMap((row) =>
          row.parentElement
            ? [{ key: row.dataset.mailThread ?? '', box: row.parentElement, row }]
            : [],
        ),
      heads: () => [...(head?.children ?? [])] as HTMLElement[],
      change: async () => {
        MailRowsLayout.turning = turning;
        flushSync(() => setNarrow(to));
        // The Virtualizer learns of its new height in a microtask: then the scroll's place.
        await null;
        if (!scroller || down === 0) return;
        scroller.scrollTop = top + down;
        // Told at once, not at the next frame: its rows there are measured before they are shown.
        scroller.dispatchEvent(new Event('scroll'));
      },
      onEnd: () => {
        MailRowsLayout.turning = null;
      },
    });
  });
  useLayoutEffect(() => {
    if (!tablet || !box) return;
    const measure = () => box.offsetWidth < NARROW_REM * rowSizes().rem;
    let was = measure();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured before it is first drawn
    setNarrow(was);
    const observer = new ResizeObserver(() => {
      const now = measure();
      if (now === was) return;
      was = now;
      turn(box, now);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [tablet, box]);
  return tablet && narrow;
}

/**
 * The list's end: as it comes near, more of the newest kept here (`limit`), and once none are left
 * here, older ones from the server – again and again while it stays in view and there are older
 * ones, as the chats bring older messages („Ältere laden …“). Refused: said so, tried again on a
 * click.
 */
/** How long asking for older mails runs before the list's end says so. */
const SAY_ASKING_MS = 600;

function ListEnd({
  accountId,
  folder,
  count,
  limit,
  waiting,
  onLonger,
}: {
  accountId: string;
  folder: string;
  /** The conversations the list has (before its filters). */
  count: number;
  limit: number;
  /** The list is being fetched (longer, or anew): asked again once it is here. */
  waiting: boolean;
  onLonger: () => void;
}) {
  const ui = useChat();
  const older = useOlderMail(ui.workspace.id);
  const endRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const end = endRef.current;
    if (!end || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: `0px 0px ${AHEAD_PX}px 0px` },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, []);
  const asking = older.isPending;
  // Said only once it takes a while: a short folder's quick ask (a tab switched to, its end in
  // view at once) shows nothing – no line flashing up and away (the user, 2026-12-19).
  const askingLong = useDebounced(asking, SAY_ASKING_MS) && asking;
  useEffect(() => {
    if (!near || waiting || asking || done || failed) return;
    // As many as asked for came: more may be kept here – up to the longest a list gets.
    if (count >= limit) return limit < MAIL_LISTED_MAX ? onLonger() : undefined;
    older.mutate(
      { accountId, folder },
      {
        onSuccess: (result) => {
          setFailed(result.failed);
          setDone(!result.more && !result.failed);
        },
        onError: () => setFailed(true),
      },
    );
    // `older` changes each render; what it does is the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, waiting, asking, done, failed, count, limit, accountId, folder]);
  return (
    <div ref={endRef}>
      {askingLong && (
        <p className="py-3 text-center text-xs text-muted-foreground">Ältere laden …</p>
      )}
      {failed && (
        <p className="py-3 text-center text-xs text-muted-foreground">
          Ältere Mails ließen sich nicht laden.{' '}
          <InlineButton onPress={() => setFailed(false)}>Erneut versuchen</InlineButton>
        </p>
      )}
    </div>
  );
}

/**
 * One folder of one mailbox, the latest first – pinned ones above them, the latest pinned first –
 * who, what about, its latest words; unread ones as the chats' side bar shows them (name semibold
 * in full ink, the count), the subject in ink too, read ones quiet (name muted, subject and words
 * subtle). A click opens it; its menu („…“, right click, long press) pins it, marks it spam (or
 * not) and deletes it. Beside an open mail it is the same list, only narrower (each line cut
 * short where it ends) – the open one picked. Without a mailbox: the way to add one. Each mail
 * one of the page's rows (`pageRowClass`): its picture, sender, subject and words, the time.
 */
export function MailInbox({
  view,
  headSlot,
}: {
  view: MailViewState;
  /** Over the list's scroller: where the column names stand still (`MailBody`). */
  headSlot?: HTMLElement | null | undefined;
}) {
  const ui = useChat();
  const noMailbox = useNoMailboxMessage(
    'Trag dein Postfach ein – Gmail, iCloud oder jeden anderen Mail-Server. Mails von Kollegen landen dann im Chat mit ihnen, alle anderen hier.',
  );
  const queryClient = useQueryClient();
  // A phone: a mail in two rows (the user, 2026-12-23) – who and when, under it its label and subject.
  const phone = useMediaQuery(PHONE_QUERY);
  // A tablet too while its list is narrow – upright, or a mail open beside it (the user, 2026-12-24).
  const listEl = useRef<HTMLElement | null>(null);
  // As state too: it comes with its mails, and anew with each folder.
  const [listBox, setListBox] = useState<HTMLElement | null>(null);
  const narrow = useNarrowList(listBox, headSlot ?? undefined);
  const tall = phone || narrow;
  // A finger's: a mail swiped sideways is done, put off, spam or deleted (the user, 2026-12-24).
  const touch = useMediaQuery('(pointer: coarse)');
  const layoutOptions = useMemo(() => rowsLayout(tall), [tall]);
  const { account, folder } = view;
  // One mailbox's, or every one's („Alle“) – what the list, its search and its end ask for.
  const scope = view.all ? ALL_MAILBOXES : (account?.id ?? '');
  // Scrolled down to its end: more of the newest – from the start again in another folder.
  const listKey = `${scope}|${folder}`;
  // Another folder: the old list wipes out and the new one in at once (the user, 2026-12-19) –
  // Motion's AnimatePresence, the way (`slide`) from the folders' order.
  const [came, setCame] = useState({ folder, slide: 0 });
  if (came.folder !== folder) {
    const was = view.folders.findIndex((each) => each.key === came.folder);
    const now = view.folders.findIndex((each) => each.key === folder);
    setCame({ folder, slide: was === -1 || now === -1 ? 0 : Math.sign(now - was) });
  }
  const { ms: motionMs, still, pageSlide } = useMotionTiming();
  const [longer, setLonger] = useState({ key: listKey, limit: MAIL_LISTED });
  const limit = longer.key === listKey ? longer.limit : MAIL_LISTED;
  // „Datum“ clicked (one line, `ListHeader`): the oldest first – the server's, over the folder.
  const [turn, setTurn] = useMailTurn();
  const oldestFirst = turn === 'reversed';
  // The column heads typed into (the user, 2026-12-19): „Absender“, „Betreff“, „Inhalt“ each
  // searched on the server, in the folder shown – newest first, scrolled on as the folder is.
  // Another folder or mailbox: empty again.
  const [typed, setTyped] = useState({ key: listKey, columns: NO_MAIL_COLUMNS });
  const typedColumns = typed.key === listKey ? typed.columns : NO_MAIL_COLUMNS;
  const typeColumn = (name: keyof typeof NO_MAIL_COLUMNS) => ({
    value: typedColumns[name],
    onChange: (value: string) =>
      setTyped({ key: listKey, columns: { ...typedColumns, [name]: value } }),
  });
  const debouncedColumns = useDebounced(typedColumns, 250);
  const columns = {
    person: debouncedColumns.person.trim(),
    subject: debouncedColumns.subject.trim(),
    text: debouncedColumns.text.trim(),
    file: debouncedColumns.file.trim(),
  };
  const byColumns = Object.values(columns).some((each) => each !== '');
  const threads = useMailFolder(ui.workspace.id, scope, folder, limit, oldestFirst, columns);
  // Settled a while: what the mailbox's server holds older of them comes in too (once per words).
  const columnsKey =
    `${scope}\n${folder}\n${columns.person}\n${columns.subject}\n${columns.text}\n${columns.file}`.toLowerCase();
  const settledColumns = useDebounced(columnsKey, 700);
  const columnsOnServer = useMailColumnsOnServer(ui.workspace.id);
  const askColumns = columnsOnServer.mutate;
  useEffect(() => {
    if (!byColumns || settledColumns !== columnsKey || !scope) return;
    if (Date.now() - (searchedOnServer.get(columnsKey) ?? 0) < SEARCHED_MS) return;
    searchedOnServer.set(columnsKey, Date.now());
    askColumns(
      { accountId: scope, folder, columns },
      { onError: () => searchedOnServer.delete(columnsKey) },
    );
    // `columns` is what `columnsKey` says.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledColumns, columnsKey, byColumns, scope, folder, askColumns]);
  // Searched (the toolbar's field): what the words find in this mailbox (in „Alle“ in every one),
  // whatever its folder – in what the mails say too.
  const query = useDebounced(view.query.trim(), 150);
  const found = useMailSearch(ui.workspace.id, query, {
    accountId: scope,
    inText: true,
    enabled: scope !== '',
    perMail: true,
  });
  const listed = query ? found.data : threads.data;
  // Settled a while: older mails on the server it finds come in too (once per search, words of
  // two letters or more) – a quiet line says so meanwhile, as the chats' search of older ones.
  const settled = useDebounced(query, 700);
  const onServer = useMailSearchOnServer(ui.workspace.id);
  const askServer = onServer.mutate;
  const accountId = scope;
  useEffect(() => {
    if (settled.length < 2 || !accountId) return;
    const key = `${accountId}\n${settled.toLowerCase()}`;
    if (Date.now() - (searchedOnServer.get(key) ?? 0) < SEARCHED_MS) return;
    searchedOnServer.set(key, Date.now());
    // Not asked (refused, offline): asked again the next time those words settle.
    askServer(
      { query: settled, accountId, inText: true },
      { onError: () => searchedOnServer.delete(key) },
    );
  }, [settled, accountId, askServer]);
  const searchingServer =
    (!!query &&
      onServer.isPending &&
      onServer.variables?.query === query &&
      onServer.variables.accountId === accountId) ||
    (!query && byColumns && columnsOnServer.isPending);
  const searchingLine = searchingServer && (
    <p className="py-3 text-center text-xs text-muted-foreground">
      Ältere Mails werden durchsucht …
    </p>
  );
  const spam = useMailSpam(ui.workspace.id);
  const read = useReadMailThread(ui.workspace.id);
  const unreadAgain = useUnreadMailThread(ui.workspace.id);
  const remove = useDeleteMailThreads(ui.workspace.id);
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const archiving = useMailArchiveActions(ui.workspace.id, ui.notify);
  const snoozing = useMailSnoozeActions(ui.workspace.id, ui.notify);
  const ruleActions = useMailRuleActions(ui.workspace.id, ui.notify);
  const labelAction = useMailLabelAction(ui.workspace.id, ui.notify);
  // Mails to delete (a row each), or `whole`: their conversations with every mail in them.
  const [deleting, setDeleting] = useState<{
    rows: readonly MailThreadSummary[];
    whole: boolean;
  } | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const isSpam = folder === 'spam';
  // Marked spam or not, it moves at once (the server's list follows). In the Posteingang, one with
  // colleagues only on it stands among the chats, as a group.
  const byDate = {
    on: true,
    reversed: oldestFirst,
    onSort: () => setTurn(turn === 'as-is' ? 'reversed' : 'as-is'),
  };
  // The columns' names – over the scroller where it has a place for them, so they stay as the
  // rows scroll. As every page's list head (`DraftList`): the name after the rows' mark, the date.
  // An open conversation of several mails: its rows alone, or all again – by the button where the
  // rows' mark stands, left of „Absender“ (the user, 2026-12-20). Another one opened: all again.
  const [onlyThread, setOnlyThread] = useState<string | null>(null);
  const threadRows = view.threadId
    ? (listed ?? []).filter((each) => each.id === view.threadId).length
    : 0;
  const onlyOpen = !!view.threadId && onlyThread === view.threadId;
  const fileSlots = useFileSlots(`${folder}:${threads.data?.length ?? 0}`);
  const narrowFiles = fileSlots === 1;
  const columnNames = (
    // A table (the user, 2026-12-19): sender, subject, its words, date – as wide as the rows'
    // columns (`AgentList`'s way). Absender: the mark (24px) and its gap (12px) plus the name's 144.
    <ListHeader className="flex gap-3">
      {threadRows > 1 || onlyOpen ? (
        <>
          <span className={rowMarkClass}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={onlyOpen ? 'Alle Mails zeigen' : 'Nur diesen Verlauf zeigen'}
              title={onlyOpen ? 'Alle Mails zeigen' : 'Nur diesen Verlauf zeigen'}
              aria-pressed={onlyOpen}
              onPress={() => setOnlyThread(onlyOpen ? null : (view.threadId ?? null))}
            >
              {onlyOpen ? <CaretUpDownIcon /> : <ArrowsInLineVerticalIcon />}
            </Button>
          </span>
          <ColumnLabel
            label="Absender"
            search={typeColumn('person')}
            className={cn('w-36', COLUMNS.person)}
          />
        </>
      ) : (
        <ColumnLabel
          label="Absender"
          search={typeColumn('person')}
          afterMark
          className={cn('w-45', COLUMNS.person)}
        />
      )}
      {/* „Label“ right after the sender (the user, 2026-12-20). Over two rows a mail only what still
          finds and sorts them. */}
      {!tall && <ColumnLabel label="Label" className={COLUMNS.label} />}
      <ColumnLabel
        label="Betreff"
        search={typeColumn('subject')}
        className={cn('w-80', COLUMNS.subject)}
      />
      {(!tall || typedColumns.text) && (
        <ColumnLabel
          label="Inhalt"
          search={typeColumn('text')}
          className={cn('min-w-0 flex-1 overflow-hidden', COLUMNS.text)}
        />
      )}
      {tall && !typedColumns.file ? null : narrowFiles && !tall ? (
        <ColumnLabel label="Anhang" icon={PaperclipIcon} className={COLUMNS.filesNarrow} />
      ) : (
        <ColumnLabel label="Anhang" search={typeColumn('file')} className={COLUMNS.files} />
      )}
      {/* As wide as the rows' date and button (`DATE_COLUMN`): every name stands over its column. */}
      <ColumnLabel
        label="Datum"
        sort={byDate}
        className={cn('ml-auto', tall ? 'shrink-0' : DATE_COLUMN)}
      />
    </ListHeader>
  );
  const listedShown = pinnedFirst(
    byDateOf(
      (listed ?? []).filter(
        (each) =>
          // Found: wherever it lies, spam too.
          (query
            ? true
            : isSpam
              ? each.spam
              : !each.spam && (folder !== 'inbox' || mailThreadKind(each.people) === 'mail')) &&
          (view.kinds.length === 0 || (!!each.label && view.kinds.includes(each.label))) &&
          // One's own sent mails stand in „Gesendet“ – in the Posteingang only once reminded of
          // („Erinnern, wenn keine Antwort kommt“).
          (folder !== INBOX || !each.outgoing || !!each.reminded) &&
          (!onlyOpen || each.id === view.threadId),
      ),
      oldestFirst,
    ),
  );
  // The open conversation's mails at its row (the user, 2026-12-20): those lying elsewhere
  // (Archiv, Gesendet) join the ones here as one block, lit as its rows; a click opens that mail.
  const openThread = useMailThread(ui.workspace.id, query ? '' : (view.threadId ?? '')).data;
  const { rows: shown, mirrors } = useMemo(
    () => withThreadMails(listedShown, openThread, oldestFirst, ui.me.name),
    [listedShown, openThread, oldestFirst, ui.me.name],
  );
  // A row going from the list – done, put off, deleted, its conversation closed – is kept a moment
  // where it stood, shrinking away, the rows below closing up; one coming – back by „Rückgängig“,
  // new, a mail of the opened conversation – grows into its place (the user, 2026-12-21). Only
  // within one list: another folder, search or filter is a list anew (its own slide).
  // By its rows' keys: the list is made anew each render.
  const order = shown.map(rowKey).join('\n');
  const listScope = [scope, folder, query, view.kinds.join(','), onlyOpen].join('|');
  const fetched = !!listed;
  const [was, setWas] = useState({ order, shown, listScope, fetched });
  const [moving, setMoving] = useState<{
    rows: MailThreadSummary[];
    leaving: ReadonlySet<string>;
    entering: ReadonlySet<string>;
  } | null>(null);
  if (was.order !== order || was.listScope !== listScope || was.fetched !== fetched) {
    const now = new Set(shown.map(rowKey));
    const before = new Set(was.shown.map(rowKey));
    // The list's first rows (Post opened, its mails fetched only now) stand as on every later
    // opening: a list anew, not each row growing in one by one – that juddered (the user,
    // 2026-12-21).
    const same = was.listScope === listScope && was.fetched;
    // A whole page more (older mails fetched) or less: no rows growing one by one.
    const few = (keys: Set<string>) =>
      same && keys.size <= MOVING_AT_MOST ? keys : new Set<string>();
    const gone = few(new Set([...before].filter((key) => !now.has(key))));
    const entering = few(new Set([...now].filter((key) => !before.has(key))));
    setWas({ order, shown, listScope, fetched });
    // Each going one where it stood: after the row it followed that stays, or at the top – so
    // another conversation opened, its mails come in while the last one's go.
    const rows = [...shown];
    was.shown.forEach((each, at) => {
      if (!gone.has(rowKey(each))) return;
      const after = was.shown
        .slice(0, at)
        .reverse()
        .find((one) => rows.some((row) => rowKey(row) === rowKey(one)));
      const place = after ? rows.findIndex((row) => rowKey(row) === rowKey(after)) + 1 : 0;
      rows.splice(place, 0, each);
    });
    setMoving(
      motionMs > 0 && !still && gone.size + entering.size > 0
        ? { rows, leaving: gone, entering }
        : null,
    );
  }
  useEffect(() => {
    if (!moving) return;
    const done = window.setTimeout(() => setMoving(null), motionMs);
    return () => window.clearTimeout(done);
  }, [moving, motionMs]);
  const rendered = moving?.rows ?? shown;
  // Lying elsewhere, or going: nothing to tick off or put off on it.
  const isMirror = (key: string) => mirrors.has(key) || !!moving?.leaving.has(key);
  const pickedOf = (ids: readonly string[]) => shown.filter((each) => ids.includes(rowKey(each)));
  // A row per mail: the conversations of those picked, each once (read, deleted as a whole).
  const threadsOf = (rows: readonly MailThreadSummary[]) => [
    ...new Map(rows.map((each) => [each.id, each])).values(),
  ];
  // What an action on a row acts on: that mail of its conversation (the user, 2026-12-20).
  const targetOf = (row: MailThreadSummary) => ({ threadId: row.id, messageId: row.messageId });
  // Picked as files are – a box, ⌘/Shift-click, ⌘A –, then read, new again or
  // deleted together.
  const selection = usePagePicks({
    ids: shown.map(rowKey),
    label: 'Ausgewählte Mails',
    // One picked is the one open beside: what can be done with it stands there.
    beside: true,
    actions: (ids) => {
      const picked = pickedOf(ids);
      const unreadOnes = picked.filter((each) => each.unread > 0);
      return [
        unreadOnes.length > 0
          ? {
              label: 'Als gelesen markieren',
              icon: <EnvelopeSimpleIcon />,
              onSelect: () => {
                for (const each of unreadOnes) read.mutate(targetOf(each), { onError: fail });
              },
            }
          : {
              label: 'Als ungelesen markieren',
              icon: <EnvelopeIcon />,
              onSelect: () => {
                for (const each of picked) unreadAgain.mutate(targetOf(each), { onError: fail });
              },
            },
        {
          label: 'Löschen',
          icon: <TrashIcon />,
          tone: 'danger',
          onSelect: () => setDeleting({ rows: picked, whole: false }),
        },
      ];
    },
    remove: (ids) => {
      const picked = pickedOf(ids);
      return picked.length > 0 ? () => setDeleting({ rows: picked, whole: false }) : undefined;
    },
  });
  // As Mail: the open one is the one picked – stepped to by j/k, or opened from elsewhere.
  const navigate = useNavigate();
  // The open mail leaves the list (done, put off): the next one opens in its place – asked
  // before it goes, done after.
  // „Zeit wählen …“ in a row's menu: its mail opens with the time line over it (`MailThreadView`).
  const pickTimeFor = (row: MailThreadSummary) => {
    const href = view.threadHref(row.id, row.messageId);
    void navigate(`${href}${href.includes('?') ? '&' : '?'}zeit=waehlen`);
  };
  const goOn = () => {
    const next = mailAfterOpen();
    return () =>
      void navigate(next ? view.threadHref(next.conversation, next.message) : view.closeHref, {
        replace: !!next,
      });
  };
  // The open row: the mail opened (`?mail=`), else its conversation's newest row.
  const openRow = view.threadId
    ? ((view.mailId && shown.find((each) => each.messageId === view.mailId)) ??
      shown.find((each) => each.id === view.threadId))
    : undefined;
  const openId = view.threadId ? (openRow ? rowKey(openRow) : view.threadId) : undefined;
  // The open one as of the last commit, for a press that comes after its pick opened it.
  const openNow = useRef(openId);
  useLayoutEffect(() => {
    openNow.current = openId;
  });
  const pickOne = selection?.pickOne;
  const pickedCount = selection?.selected.size ?? 0;
  useEffect(() => {
    if (openId && pickOne && pickedCount <= 1) pickOne(openId);
    // Only when another one opens: a pick of several stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // The mail just closed: its row stays lit as picked till another opens (the user,
  // 2026-12-19). Let go of as React Aria's pick all the same, so one click opens it again; no
  // focus ring on it either, closed by Esc or by the mouse.
  const [closed, setClosed] = useState<{ id: string } | null>(null);
  const wasOpen = useRef(openId);
  const clearPicks = selection?.clear;
  useEffect(() => {
    if (wasOpen.current && !openId) {
      setClosed({ id: wasOpen.current });
      if (pickedCount <= 1) clearPicks?.();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused.closest('[data-mail-list]')) focused.blur();
    } else if (openId) setClosed(null);
    wasOpen.current = openId;
    // Only as a mail opens or closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // Coming to Post: the top mail picked and focused, Enter opens it (the user, 2026-12-20). Once
  // per visit – not where a mail opens as a page of its own, on a phone (the user, 2026-12-23).
  const pickedFirst = useRef(false);
  const top = shown[0] ? rowKey(shown[0]) : undefined;
  useEffect(() => {
    if (pickedFirst.current || !listed) return;
    pickedFirst.current = true;
    if (!view.wide || openId || query || !top) return;
    pickOne?.(top);
    setTimeout(() => {
      const row = document.querySelector<HTMLElement>(
        `[data-mail-list] [data-key="${CSS.escape(top)}"]`,
      );
      row?.focus();
    });
    // Only as the list first comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listed]);
  // The rows' order for what steps through them (`mail-rows`): the page holds only those in sight.
  useLayoutEffect(() => {
    setMailRows({
      rows: rendered.map((row) => ({
        key: rowKey(row),
        conversation: row.id,
        message: row.messageId,
      })),
      open: openId,
      closed: !view.threadId ? closed?.id : undefined,
      list: listEl.current ?? undefined,
      tall,
    });
  });
  // The folder's mails there to show (fetched): from then on its slide waits for the page.
  const slideReady = useSettledAfter(`${folder}|${listed ? 'da' : ''}`) === `${folder}|da`;
  if (!view.accounts) return null;
  if (!scope) {
    return (
      // At the height of every empty list there.
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon={EnvelopeSimpleIcon}
          title="Noch kein Postfach"
          message={noMailbox}
          action={
            <LinkButton href={ui.newMailboxPath} size="lg">
              Postfach hinzufügen
              <PlusIcon data-icon="inline-end" />
            </LinkButton>
          }
        />
      </div>
    );
  }
  if (!listed) return null;
  const folderName = view.folders.find((each) => each.key === folder)?.name ?? 'Posteingang';
  // The column heads stay over an empty list: typed into, what they hold stays where it is.
  // None on a phone, where a row says it all by itself: `MailSortMenu` in the page's head sorts there
  // (the user, 2026-12-23).
  const header = phone ? null : headSlot ? createPortal(columnNames, headSlot) : columnNames;
  if (shown.length === 0) {
    if (searchingServer)
      return (
        <>
          {header}
          {searchingLine}
        </>
      );
    return (
      <>
        {header}
        {/* An empty folder slides in as a full one does (the user, 2026-12-21). */}
        <motion.div
          key={folder}
          custom={came.slide}
          variants={PAGE_SLIDE}
          initial={came.slide === 0 ? false : 'enter'}
          animate="center"
          {...pageSlide}
          className="m-auto in-data-empty-frame:my-0"
        >
          <Empty
            icon={
              query || byColumns
                ? MagnifyingGlassIcon
                : folder === INBOX && view.kinds.length === 0
                  ? ChecksIcon
                  : EnvelopeSimpleIcon
            }
            title={
              query || byColumns || view.kinds.length > 0
                ? 'Nichts gefunden'
                : isSpam
                  ? 'Kein Spam'
                  : folder === INBOX
                    ? 'Alles erledigt'
                    : 'Keine Mails'
            }
            message={
              !query && byColumns
                ? `In „${folderName}“ passt keine Mail zu dem, was in den Spalten steht.`
                : view.kinds.length > 0 && !query
                  ? `In „${folderName}“ ist keine Mail mit ${view.kinds.length > 1 ? 'einem der Labels' : 'dem Label'} ${view.kinds.map((kind) => `„${MAIL_LABELS[kind]?.name ?? kind}“`).join(', ')}.`
                  : query
                    ? `Keine Mail ${account ? `in „${view.labels.get(account.id) ?? account.address}“` : 'in deinen Postfächern'} sagt „${query}“ – weder im Betreff noch im Text, bei keinem Namen und keiner Adresse.`
                    : isSpam
                      ? 'Was nach Spam oder Phishing aussieht, legt die KI hierher.'
                      : folder === INBOX
                        ? 'Was du abhakst, liegt im Archiv. Neue Mails kommen jede Minute.'
                        : `In „${folderName}“ liegt keine Mail.`
            }
          />
        </motion.div>
      </>
    );
  }
  // Opened beside the list – stepping from one open mail to the next, back still leads to the list.
  // At once (`flushSync`, not React Router's transition): the row is black and the mail there in
  // the same frame as the key or click picks it – no lit step between (the user, 2026-12-19).
  const open = (key: string) => {
    const row = shown.find((each) => rowKey(each) === key);
    void navigate(view.threadHref(row?.id ?? key, row?.messageId), {
      replace: !!view.threadId,
      flushSync: true,
    });
  };
  // A click on the mail picked alone but not open (the top one as Post comes): React Aria sees
  // the same pick, tells nothing and opens only on a double click – it opens here. Not with ⌘/⇧
  // (they pick), nor by the keys (Enter opens by `onAction`).
  const pressRow = (key: string, event: PressEvent) => {
    if (event.pointerType === 'keyboard' || event.shiftKey || event.metaKey || event.ctrlKey)
      return;
    if (key === openNow.current) return;
    if (selection?.selected.size === 1 && selection.selected.has(key)) open(key);
  };
  const ids = shown.map(rowKey);
  // As the Finder and Mail: a click picks – one alone opens beside –, ⌘/⇧ pick more, a double
  // click or Enter opens. Outside a page that picks, a click opens.
  const listProps = {
    ...(selection && {
      ...gridSelectionProps(selection, ids),
      onSelectionChange: (keys: Parameters<NonNullable<typeof selection>['select']>[0]) => {
        const picked = keys === 'all' ? ids : [...keys].map(String);
        // Esc on the open one: the list's Esc lets go of it and closes it, as one Esc did before.
        if (picked.length === 0 && openId && selection.selected.has(openId))
          void navigate(view.closeHref);
        selection.select(keys, ids);
        if (picked.length === 1 && picked[0] && picked[0] !== openId) open(picked[0]);
      },
    }),
    onAction: (key: unknown) => open(String(key)),
    // j/k step through the mails (`useMailKeys`): no jumping to a sender by its first letter.
    disallowTypeAhead: true,
  };
  return (
    <>
      {header}
      {/* Not on the page's first show; after another folder was picked, also when its mails
          come only then (fetched: the list was nothing meanwhile) – each folder slides in (the
          user, 2026-12-21). */}
      {/* As the page opens, its list unfolds from the top, as Aufgaben's (the user, 2026-12-21). */}
      <Fold open appear className="w-full">
        <AnimatePresence initial={came.slide !== 0} custom={came.slide} mode="popLayout">
          <motion.div
            key={folder}
            custom={came.slide}
            variants={PAGE_SLIDE}
            initial="enter"
            // Its slide once the page is free again: a long list takes the browser a while to lay
            // out, and a slide started meanwhile would be over before it is seen (the user,
            // 2026-12-21: Archiv came in at once).
            animate={came.slide === 0 || slideReady ? 'center' : 'enter'}
            exit="exit"
            // Seite wechseln (`pageSlide`): half the movements' time set, 200 ms as it was.
            {...pageSlide}
            className="w-full"
          >
            <Virtualizer
              layout={MailRowsLayout}
              layoutOptions={layoutOptions}
              shouldObserveItemSize
            >
              <GridList
                {...listProps}
                // As a page's rows (`pageRowClass`, `pageRowsClass`); narrow, the preview goes (as Cloud's
                // file rows drop a column).
                className={cn('@container w-full', pageRowsClass)}
                aria-label={query ? 'Treffer' : folderName}
                data-mail-list
                // Kept while the old folder's list slides away (it goes after the new one comes).
                ref={(element: HTMLDivElement | null) => {
                  if (!element) return;
                  listEl.current = element;
                  setListBox(element);
                }}
              >
                {rendered.map((thread) => {
                  const group = mailThreadKind(thread.people) === 'group';
                  const unread = thread.unread > 0;
                  const name = group ? mailGroupName(thread) : mailName(thread.person);
                  const key = rowKey(thread);
                  const picked = selection?.selected.has(key) ?? false;
                  // Open, or picked alone: lit as the open one (the user, 2026-12-20: „gewählt“ is
                  // marked strongly, not as the pointer's hover).
                  const isOpen =
                    key === openId || (picked && (selection?.selected.size ?? 0) === 1);
                  // Another mail of the open conversation: its ground lit lightly, so one sees which
                  // rows belong to it (the user, 2026-12-20).
                  const sibling = !isOpen && !!view.threadId && thread.id === view.threadId;
                  // Its words: open, all alike on the black ground, read or not (the user, 2026-12-19).
                  const tone = isOpen
                    ? 'text-primary-foreground'
                    : unread
                      ? 'text-foreground'
                      : 'text-foreground/70';
                  // Who it is with, as the conversation knows them: a colleague's id, signed or not.
                  const on = thread.people.find((each) => each.address === thread.person.address);
                  // Unread: all its words in `fg` – read, all of it one step back, words and pictures alike, still
                  // easy to read (70 %, the user, 2026-12-24; the muted grey was too faint). The name medium,
                  // the subject plain, as a chat's in „Team“ (the user, 2026-12-23).
                  const marks =
                    thread.pinnedAt || spamMarkOf(thread) ? (
                      <>
                        {thread.pinnedAt && <PinnedMark />}
                        <SpamMark thread={thread} />
                      </>
                    ) : undefined;
                  // Its menu, held or by a right click – no „…“ in the row (the user, 2026-12-23): pin
                  // it first.
                  // Out of the inbox (inbox zero): the conversation by its entry.
                  // Lying elsewhere (`withThreadMails`): not this folder's to tick off or put off.
                  const moves = (isMirror(key) ? NO_MOVES : archiving).actions(
                    {
                      threadId: thread.id,
                      messageId: thread.messageId,
                      outgoing: thread.outgoing,
                    },
                    folder,
                  );
                  // „Später“: until a time back in the Posteingang; open, the next mail opens.
                  const later = (isMirror(key) ? NO_MOVES : snoozing).actions(
                    {
                      threadId: thread.id,
                      messageId: thread.messageId,
                      outgoing: thread.outgoing,
                      until: thread.snoozedUntil,
                    },
                    folder,
                    {
                      // The whole conversation goes: open, any of its rows – the next opens.
                      onDone:
                        thread.id === view.threadId && folder === INBOX
                          ? () => goOn()()
                          : undefined,
                      onPickTime: () => pickTimeFor(thread),
                      reminderSet: !!thread.outgoing && !!thread.snoozedUntil,
                    },
                  );
                  // That mail alone; the whole conversation by its own entry.
                  const spamOrNot = spamActions(thread, (isSpam, toast) =>
                    spam.mutate(
                      { ...targetOf(thread), spam: isSpam },
                      { onSuccess: () => ui.notify(toast), onError: fail },
                    ),
                  );
                  const removal: MenuAction = {
                    label: 'Löschen',
                    icon: <TrashIcon />,
                    tone: 'danger',
                    onSelect: () => setDeleting({ rows: [thread], whole: false }),
                  };
                  const actions: MenuAction[] = [
                    // That mail alone (a row per mail); the whole conversation by its own entry.
                    thread.messageId
                      ? pinAction('mail-message', thread.messageId, thread.pinnedAt)
                      : pinAction('mail', thread.id, thread.pinnedAt),
                    ...(thread.messageId
                      ? [
                          {
                            ...pinAction('mail', thread.id, thread.threadPinnedAt),
                            label: thread.threadPinnedAt ? 'Verlauf lösen' : 'Verlauf anpinnen',
                          },
                        ]
                      : []),
                    // As a mail program: read or new again, its row bold at once.
                    unread
                      ? {
                          label: 'Als gelesen markieren',
                          icon: <EnvelopeSimpleIcon />,
                          onSelect: () => read.mutate(targetOf(thread), { onError: fail }),
                        }
                      : {
                          label: 'Als ungelesen markieren',
                          icon: <EnvelopeIcon />,
                          onSelect: () => unreadAgain.mutate(targetOf(thread), { onError: fail }),
                        },
                    // „Erledigt“ has its tick in the row, so not again here (the user, 2026-12-20).
                    ...moves.filter((action) => folder !== INBOX || action.label !== 'Erledigt'),
                    ...later,
                    ...spamOrNot,
                    ...(thread.messageId && !thread.spam
                      ? [
                          {
                            label: 'Verlauf als Spam markieren',
                            icon: <WarningOctagonIcon />,
                            onSelect: () =>
                              spam.mutate(
                                { threadId: thread.id, spam: true },
                                {
                                  onSuccess: () => ui.notify('Verlauf als Spam markiert'),
                                  onError: fail,
                                },
                              ),
                          },
                        ]
                      : []),
                    // Its sender's label, for all its mails (the user, 2026-12-20).
                    ...(group ? [] : labelAction(rowLabelTarget(thread))),
                    // A rule for its sender – a group's only from the open mail, where its sender shows.
                    ...(group ? [] : ruleActions(thread.id, thread.ruleSender, thread.spam)),
                    removal,
                    // The whole conversation it is of, every mail in it (the user, 2026-12-20).
                    ...(thread.messageId
                      ? [
                          {
                            label: 'Verlauf löschen',
                            icon: <TrashIcon />,
                            tone: 'danger' as const,
                            onSelect: () => setDeleting({ rows: [thread], whole: true }),
                          },
                        ]
                      : []),
                  ];
                  // Its mark as every row's (`rowMarkClass`); a group's sign in the same place. Read:
                  // the picture faded – only the unread ones stand out.
                  const mark = (
                    <span
                      data-part="mark"
                      className={cn(
                        // As high as the row: growing in, the row is as high as what it holds.
                        // Over two rows it stands in the first line, beside the name.
                        rowMarkClass,
                        tall ? 'h-6' : rowHeightClass,
                        !unread && !isOpen && 'opacity-70',
                      )}
                    >
                      {group ? (
                        <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
                      ) : thread.outgoing ? (
                        // One's own: one's own picture, as in the open conversation.
                        <UserAvatar author={ui.me} size="sm" />
                      ) : (
                        // Its picture as its name: a click brings the person's menu (the user,
                        // 2026-12-21).
                        <MailPersonChip
                          person={{ ...thread.person, userId: on?.userId }}
                          plain="flex"
                          face={
                            <MailAvatar
                              person={{ ...thread.person, userId: on?.userId }}
                              vouched={!!on?.vouched}
                              size="sm"
                            />
                          }
                        />
                      )}
                    </span>
                  );
                  const who = (
                    <>
                      {thread.reminded && (
                        <AlarmIcon
                          aria-label="Keine Antwort gekommen"
                          className="size-4 shrink-0"
                        />
                      )}
                      {/* The name opens the mail as the row does; its picture brings the person's menu (the
                        user, 2026-12-21). */}
                      <span className="min-w-0 truncate">{name}</span>
                      {marks && <span className="flex shrink-0 items-center gap-1">{marks}</span>}
                    </>
                  );
                  const when = (
                    <>
                      <span
                        data-part="date"
                        title={stampOf(thread.sentAt ?? thread.updatedAt)}
                        className={cn('mr-auto text-xs whitespace-nowrap tabular-nums', tone)}
                      >
                        {/* In „Später“: when it comes back. */}
                        {thread.snoozedUntil
                          ? whenPlanned(thread.snoozedUntil)
                          : dateTimeOf(thread.sentAt ?? thread.updatedAt)}
                      </span>
                      {/* No count to see: its words in `fg` say it's unread; said only to screen
                    readers. */}
                      <span className="sr-only">
                        <Unread count={thread.unread} />
                      </span>
                    </>
                  );
                  // Ticked off (inbox zero, the user, 2026-12-20): to the archive; open, the
                  // next mail opens in its place.
                  const tickOff = () => {
                    // The whole conversation goes: open, any of its rows – the next opens.
                    const then = thread.id === view.threadId ? goOn() : undefined;
                    archiving.run(
                      {
                        threadId: thread.id,
                        messageId: thread.messageId,
                        outgoing: thread.outgoing,
                      },
                      folder,
                    );
                    then?.();
                  };
                  const tick = folder === INBOX && !isMirror(key) && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`„${name}“ erledigt`}
                      title="Erledigt (E)"
                      onPress={tickOff}
                    >
                      <ChecksIcon />
                    </Button>
                  );
                  // Swiped to the right it goes on – done, put off, back in the Posteingang –, to the
                  // left away; the first of each by a long swipe.
                  const swipeOf = (
                    action: MenuAction,
                    tone: SwipeAction['tone'],
                  ): MailSwipe['lead'][number] => ({
                    label: SWIPE_WORDS[action.label] ?? action.label,
                    icon: action.icon,
                    tone,
                    // Found by a search it stays among what was found; „Löschen“ asks first.
                    leaves: !query && !action.submenu && action !== removal,
                    action,
                  });
                  const swipe: MailSwipe | undefined = touch
                    ? {
                        lines: tall ? 'two' : 'one',
                        lead: isSpam
                          ? spamOrNot
                              .filter((action) => action.label === 'Kein Spam')
                              .map((action) => swipeOf(action, 'green'))
                          : [
                              ...moves.map((action) =>
                                swipeOf(
                                  action.label === 'Erledigt'
                                    ? { ...action, onSelect: tickOff }
                                    : action,
                                  'green',
                                ),
                              ),
                              // One's own is not put off, only reminded of: by its menu.
                              ...(thread.outgoing ? [] : later).map((action) =>
                                swipeOf(action, action.submenu ? 'blue' : 'green'),
                              ),
                            ],
                        trail: [
                          swipeOf(removal, 'red'),
                          ...(thread.outgoing || thread.spam ? [] : spamOrNot)
                            .filter((action) => action.label === 'Als Spam markieren')
                            .map((action) => swipeOf(action, 'yellow')),
                        ],
                      }
                    : undefined;
                  return (
                    <MailItem
                      key={key}
                      id={key}
                      conversation={thread.id}
                      message={thread.messageId}
                      isOpen={key === openId}
                      textValue={name}
                      menuLabel={`Aktionen für „${name}“`}
                      actions={actions}
                      swipe={swipe}
                      several={picked && (selection?.selected.size ?? 0) > 1}
                      onSelectionMenu={selection?.onSelectionMenu}
                      justClosed={!view.threadId && closed?.id === key}
                      appear={!!moving?.entering.has(key)}
                      leave={!!moving?.leaving.has(key)}
                      onPress={(event) => pressRow(key, event)}
                      onFetch={() => {
                        prefetchMailThread(queryClient, ui.workspace.id, thread.id);
                      }}
                      // The open one: black as the side bar's place; just closed, lit as picked;
                      // several picked, lit as files; picked alone otherwise, lit as a file.
                      // A click opens it: the hand (the user, 2026-12-19).
                      className={cn(
                        pageRowClass,
                        'flex cursor-pointer gap-3',
                        tall && twoRowsClass,
                        picked &&
                          ((selection?.selected.size ?? 0) > 1
                            ? selectedRowClass
                            : closed?.id !== key && highlightedRowClass),
                        !isOpen && closed?.id === key && highlightedRowClass,
                        sibling && !picked && 'bg-muted',
                        isOpen && openRowClass,
                      )}
                    >
                      {tall ? (
                        // Who and when, the picture no higher than that line – so what the mail is
                        // about starts under it, at the row's left (the user, 2026-12-24). In the
                        // middle of the two rows, its own height: the list measures it.
                        <span
                          className={cn(
                            'flex min-w-0 flex-1 flex-col justify-center gap-1',
                            twoRowsClass,
                          )}
                        >
                          <span
                            className={cn('flex h-6 items-center gap-3 text-sm font-medium', tone)}
                          >
                            {mark}
                            <span
                              data-part="person"
                              className="flex min-w-0 flex-1 items-center gap-2"
                            >
                              {who}
                            </span>
                            <span className="ml-auto flex shrink-0 items-center">{when}</span>
                            {/* Done stands beside the date, the label under it (the user, 2026-12-24). */}
                            {tick && (
                              <span
                                {...itemControlProps}
                                data-part="tick"
                                className="flex shrink-0 items-center"
                              >
                                {tick}
                              </span>
                            )}
                          </span>
                          <span className="flex h-6 items-center gap-2">
                            {/* Colleagues' has no subject of its own: its words. */}
                            <span
                              data-part="subject"
                              className={cn('min-w-0 flex-1 truncate text-sm', tone)}
                            >
                              {group ? thread.snippet : thread.subject}
                            </span>
                            {/* At the end: every second line starts at the left with what the mail is about
                                (the user, 2026-12-24). */}
                            <span
                              data-part="label"
                              className={cn(
                                'flex shrink-0 items-center empty:hidden',
                                !unread && !isOpen && 'opacity-70',
                              )}
                            >
                              <MailLabel thread={thread} plain />
                            </span>
                          </span>
                        </span>
                      ) : (
                        <>
                          {mark}
                          {/* Its columns, as the head's: sender (with its marks), subject, its words – each
                  cut short where it does not fit; narrow, the words go. */}
                          <span
                            data-part="person"
                            className={cn(
                              'flex w-36 min-w-0 items-center gap-2 text-sm font-medium',
                              COLUMNS.person,
                              tone,
                            )}
                          >
                            {who}
                          </span>
                          {/* „Label“: what kind of mail (`mail-labels`), none where not sure. */}
                          <span
                            data-part="label"
                            className={cn(
                              '@container/label flex min-w-0 items-center',
                              COLUMNS.label,
                              !unread && !isOpen && 'opacity-70',
                            )}
                          >
                            <MailLabel thread={thread} />
                          </span>
                          <span
                            data-part="subject"
                            className={cn('w-80 min-w-0 truncate text-sm', COLUMNS.subject, tone)}
                            title={group ? undefined : thread.subject}
                          >
                            {/* As the mail says it („Re: …“ too): which of the conversation it is. */}
                            {!group && thread.subject}
                          </span>
                          <span
                            data-col="text"
                            data-part="text"
                            className={cn('min-w-0 flex-1 truncate text-sm', COLUMNS.text, tone)}
                            title={thread.snippet}
                          >
                            {thread.snippet}
                          </span>
                          {/* „Anhang“: its files, as avatars (`MailFiles`). Read: faded as the picture,
                      the stack as one (opacity on it, not on each: no file shows through the one
                      over it). Their rings in the row's own ground, not seen as a frame (the
                      user, 2026-12-20): open, lit, of the open conversation, under the pointer or none. */}
                          <span
                            data-col="files"
                            data-part="files"
                            className={cn(
                              'flex items-center',
                              narrowFiles ? COLUMNS.filesNarrow : COLUMNS.files,
                              !unread && !isOpen && 'opacity-70',
                              isOpen
                                ? FILE_RINGS.open
                                : picked || closed?.id === key
                                  ? FILE_RINGS.lit
                                  : sibling
                                    ? FILE_RINGS.muted
                                    : FILE_RINGS.plain,
                            )}
                          >
                            {/* Its files, as many as the column holds (`useFileSlots`); room for one
                        only, one paperclip. */}
                            {narrowFiles ? (
                              (thread.attachments ?? 0) > 0 && (
                                <PaperclipIcon
                                  role="img"
                                  aria-label={`${thread.attachments} ${thread.attachments === 1 ? 'Anhang' : 'Anhänge'}`}
                                  className="size-4 shrink-0"
                                />
                              )
                            ) : (
                              <MailFiles thread={thread} max={fileSlots} />
                            )}
                          </span>
                          <span
                            {...itemControlProps}
                            className={cn(
                              'relative ml-auto flex items-center gap-2',
                              DATE_COLUMN,
                              COLUMNS.date,
                            )}
                          >
                            {when}
                            {tick && (
                              <span data-part="tick" className="flex">
                                {tick}
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </MailItem>
                  );
                })}
              </GridList>
            </Virtualizer>
          </motion.div>
        </AnimatePresence>
      </Fold>
      {searchingLine}
      {!query && (
        <ListEnd
          key={listKey}
          accountId={scope}
          folder={folder}
          count={threads.data?.length ?? 0}
          limit={limit}
          waiting={threads.isFetching || threads.isPlaceholderData}
          onLonger={() => setLonger({ key: listKey, limit: limit + MAIL_LISTED })}
        />
      )}
      {deleting && deleting.rows.length > 0 && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={
            deleting.whole
              ? 'Verlauf löschen?'
              : deleting.rows.length === 1
                ? 'Mail löschen?'
                : `${deleting.rows.length} Mails löschen?`
          }
          description={
            deleting.whole
              ? 'Alle Mails darin verschwinden hier. Im Postfach auf dem Mail-Server bleiben sie.'
              : deleting.rows.length === 1
                ? 'Sie verschwindet hier. Im Postfach auf dem Mail-Server bleibt sie.'
                : 'Sie verschwinden hier. Im Postfach auf dem Mail-Server bleiben sie.'
          }
          confirmLabel="Löschen"
          confirmIcon={TrashIcon}
          onConfirm={() => {
            const { rows, whole } = deleting;
            setDeleting(null);
            remove
              .mutateAsync(whole ? threadsOf(rows).map((each) => each.id) : rows.map(targetOf))
              .then(
                () =>
                  ui.notify(
                    whole
                      ? 'Verlauf gelöscht'
                      : rows.length === 1
                        ? 'Mail gelöscht'
                        : `${rows.length} Mails gelöscht`,
                  ),
                fail,
              );
          }}
        />
      )}
    </>
  );
}
