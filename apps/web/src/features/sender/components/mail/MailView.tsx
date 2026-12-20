import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react';
import { Link, useNavigate, useOutlet } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ALL_MAILBOXES, MAIL_OUTBOX, mailThreadKind, type MailFolderRole } from '@slider/shared';
import {
  prefetchMailFolder,
  useMailFolder,
  useMailInboxCount,
  useMailThreads,
  useSyncMailAccount,
} from '@/lib/api';
import { isTextTarget, tabStep } from '@/lib/dom';
import { FIELD_AT_FOOT, LIST_AT_FOOT, LIST_FOOT_ROOM, useKeptWidth } from '@/features/cloud';
import { onSidePanelMoved } from '@/lib/page-give';
import { BarHandle } from '@/shell/BarHandle';
import { useDotsEnd } from '@/components/page-dots';
import {
  startViewSwitch,
  useViewSwitchTop,
  VIEW_LINK_CLASS,
  ViewSearch,
} from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/use-media-query';
import { isMailThreadOpen, type MailOutlet, type MailViewState } from '../../hooks/useMailView';
import { useSender } from '../../hooks/useSender';
import { INBOX, NEW_MAIL } from '../../lib/mail';
import { PULL_AT, usePullToRefresh } from '../../hooks/usePullToRefresh';
import { NewMailButton } from './MailCompose';
import { MailboxNameInput } from './MailboxNameInput';
import { MailInbox } from './MailInbox';
import { MailLabelFilter } from './MailLabelFilter';
import { MailViewToggle } from './MailViewToggle';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { ActionContextMenu } from '@/components/action-menu';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  ClockIcon,
  EnvelopeIcon,
  FolderIcon,
  PaperPlaneRightIcon,
  PencilSimpleIcon,
  RecycleIcon,
  TrayIcon,
  WarningOctagonIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/**
 * Before the switch's snapshot: the list at its top (Cloud's page, or Sender's list scrolling in
 * itself), so the rows that flip are the ones in sight – none scrolled out above the list.
 */
function toListTop() {
  window.scrollTo(0, 0);
  document.querySelector('[data-mail-scroll]')?.scrollTo(0, 0);
}

/**
 * The mailboxes as the page's title, side by side – the open one large, the others smaller links,
 * as a workspace's views (`ViewTitles`). Its own name or its default
 * (`mailboxLabels`); without a mailbox, „Post“. From two on „Alle“ leads them – every mailbox at
 * once, the default. A double click on the open one or „Umbenennen“ on any (right click) makes the
 * name a field where it stands. Too many for a phone: the row scrolls.
 */
export function MailboxTabs({ view }: { view: MailViewState }) {
  const ui = useSender();
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; at: { x: number; y: number } } | null>(null);
  const accounts = view.accounts ?? [];
  const current = view.all ? ALL_MAILBOXES : (view.account?.id ?? '');
  // „Alle“ first, from two mailboxes on.
  const lead = accounts.length > 1 ? 1 : 0;
  useViewSwitchTop(current);
  // The others' Posteingang ahead: switched to, the list flips straight to their mails.
  const others = accounts.map((account) => account.id).join(' ');
  useEffect(() => {
    for (const id of [...others.split(' '), ...(lead ? [ALL_MAILBOXES] : [])])
      if (id && id !== current) prefetchMailFolder(queryClient, ui.workspace.id, id);
  }, [others, lead, current, queryClient, ui.workspace.id]);
  if (accounts.length === 0) return <>Post</>;
  const menuFor = (id: string) => (event: MouseEvent) => {
    if (event.shiftKey) return;
    event.preventDefault();
    setMenu({ id, at: { x: event.clientX, y: event.clientY } });
  };
  const named = accounts.find((account) => account.id === menu?.id);
  return (
    // On a phone the row fades out at its end: there is more to scroll to.
    <span className="flex min-w-0 items-baseline gap-5 overflow-x-auto max-sm:pr-8 max-sm:mask-r-from-80%">
      {lead > 0 &&
        (view.all ? (
          <span aria-current="page" title="Alle Postfächer" className="shrink-0">
            Alle
          </span>
        ) : (
          <Link
            to={view.listHref(ALL_MAILBOXES)}
            onClick={() => {
              toListTop();
              startViewSwitch();
            }}
            title="Alle Postfächer"
            className={cn(
              VIEW_LINK_CLASS,
              // As ChatTitle's links – inset: the row scrolls sideways and would cut it.
              'shrink-0 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset',
            )}
          >
            Alle
          </Link>
        ))}
      {accounts.map((account) => {
        const label = view.labels.get(account.id) ?? account.address;
        if (renaming === account.id)
          return (
            <MailboxNameInput
              key={account.id}
              account={account}
              shown={label}
              onDone={() => setRenaming(null)}
              className="w-auto shrink-0 field-sizing-content"
            />
          );
        return account.id === current ? (
          <span
            key={account.id}
            aria-current="page"
            title={account.address}
            className="shrink-0"
            onDoubleClick={() => setRenaming(account.id)}
            onContextMenu={menuFor(account.id)}
          >
            {label}
          </span>
        ) : (
          <Link
            key={account.id}
            to={view.listHref(account.id)}
            onClick={() => {
              toListTop();
              startViewSwitch();
            }}
            onContextMenu={menuFor(account.id)}
            title={account.address}
            className={cn(
              VIEW_LINK_CLASS,
              // As ChatTitle's links – inset: the row scrolls sideways and would cut it.
              'shrink-0 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset',
            )}
          >
            {label}
          </Link>
        );
      })}
      {menu && named && (
        <ActionContextMenu
          label={`Aktionen für ${view.labels.get(named.id) ?? named.address}`}
          at={menu.at}
          onClose={() => setMenu(null)}
          actions={[
            {
              label: 'Umbenennen',
              icon: <PencilSimpleIcon />,
              onSelect: () => setRenaming(named.id),
            },
          ]}
        />
      )}
    </span>
  );
}

const ROLE_ICONS: Record<MailFolderRole, PhosphorIcon> = {
  inbox: TrayIcon,
  sent: PaperPlaneRightIcon,
  archive: ArchiveIcon,
  spam: WarningOctagonIcon,
  // „Papierkorb“: the recycling sign, alone (the user, 2026-12-20).
  trash: RecycleIcon,
};

/**
 * The open mailbox's folders: Posteingang, Gesendet, Archiv, Spam, Papierkorb as a row, one's own
 * (however many) behind „Weitere“ – so the row stays as short as it is and nothing is cut at its
 * edge. On a phone (beside „Neue Mail“) icons only, the picked one backed, its name in its
 * tooltip. Tab with nothing focused steps through all.
 */
/** The tab „Ungelesen“: no folder's key (a server's path never is). */
const UNREAD_TAB = '\u0000ungelesen';

function MailFolderPicker({ view }: { view: MailViewState }) {
  const ui = useSender();
  const narrow = useMediaQuery('(max-width: 639px)');
  const { folders, folder, setFolder, unread, setUnread } = view;
  const special = folders.filter((each) => each.role || each.key === MAIL_OUTBOX);
  const own = folders.filter((each) => !each.role && each.key !== MAIL_OUTBOX);
  // How many conversations are unread where new mail arrives (Posteingang, Spam – as the side
  // bar's count, from its list), how many wait in „Postausgang“.
  const scope = view.all ? ALL_MAILBOXES : (view.account?.id ?? '');
  const threads = useMailThreads(ui.workspace.id).data ?? [];
  const outbox = useMailFolder(ui.workspace.id, scope, MAIL_OUTBOX).data ?? [];
  // The Posteingang's every mail, read or not (the user, 2026-12-20).
  const inboxCount = useMailInboxCount(ui.workspace.id, scope, view.own).data?.count;
  const here = threads.filter(
    (each) => each.unread > 0 && (view.all || each.accountId === view.account?.id),
  );
  const countOf = (key: string) => {
    const count =
      key === 'inbox'
        ? here.filter((each) => !each.spam && mailThreadKind(each.people) === 'mail').length
        : key === 'spam'
          ? here.filter((each) => each.spam).length
          : key === MAIL_OUTBOX
            ? outbox.length
            : 0;
    return count > 0 ? count : undefined;
  };
  const picked = own.find((each) => each.key === folder);
  // The other folders ahead: picked, their list wipes in with its mails, not empty (the user,
  // 2026-12-19). Fresh for 30s (`prefetchMailFolder`); its list asks again as it shows.
  const queryClient = useQueryClient();
  const keys = folders.map((each) => each.key).join('\n');
  useEffect(() => {
    if (!scope) return;
    for (const key of keys.split('\n'))
      if (key && key !== folder) prefetchMailFolder(queryClient, ui.workspace.id, scope, key);
  }, [keys, folder, scope, queryClient, ui.workspace.id]);
  // „Ungelesen“ the first tab (the user, 2026-12-20): the Posteingang's unread ones; any other
  // tab shows all of its folder.
  const shown = unread ? UNREAD_TAB : folder;
  // A click or a key: the list wipes out and the next folder's in (`MailInbox`).
  // The picked tab pressed again: its mailboxes read from their servers now, as the list pulled
  // down – no „Aktualisieren“ button of its own (the user, 2026-12-20).
  const fetching = useFetchMailboxes(view);
  const go = (key: string) => {
    if (key === shown) return fetching.fetch();
    setUnread(key === UNREAD_TAB);
    const next = key === UNREAD_TAB ? INBOX : key;
    if (next !== folder) setFolder(next);
  };
  const tabKeys = [UNREAD_TAB, ...folders.map((each) => each.key)];

  const latest = useRef({ tabKeys, shown, go });
  useEffect(() => {
    latest.current = { tabKeys, shown, go };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = tabStep(event);
      const now = latest.current;
      if (!step || now.tabKeys.length < 2) return;
      event.preventDefault();
      const at = now.tabKeys.indexOf(now.shown);
      const next = now.tabKeys[(at + step + now.tabKeys.length) % now.tabKeys.length];
      if (next) now.go(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    // The special folders as shadcn's tabs, the others in shadcn's select beside them.
    // `data-mail-folders`: stays as it is through a mailbox switch (`watchEntering`).
    <div className="flex max-w-full min-w-0 items-center gap-2" data-mail-folders>
      <div className="flex max-w-full min-w-0">
        <SegmentedControl
          label="Ordner"
          value={shown}
          onChange={go}
          // The picked tab pressed again reads the mailboxes now, its icon turning meanwhile.
          reselect={fetching.can}
          segments={[
            {
              value: UNREAD_TAB,
              label: 'Ungelesen',
              icon: EnvelopeIcon,
              count: countOf('inbox'),
              iconOnly: narrow,
              busy: fetching.busy && shown === UNREAD_TAB,
            },
            ...special.map((each) => ({
              value: each.key,
              label: each.name,
              icon: each.key === MAIL_OUTBOX ? ClockIcon : ROLE_ICONS[each.role ?? 'inbox'],
              // The Posteingang: all its mails; its unread ones counted on „Ungelesen“.
              count: each.key === 'inbox' ? inboxCount || undefined : countOf(each.key),
              // „Postausgang“ and „Papierkorb“: their sign (and count) are enough (the user,
              // 2026-12-20).
              iconOnly: narrow || each.key === MAIL_OUTBOX || each.role === 'trash',
              busy: fetching.busy && shown === each.key,
            })),
          ]}
        />
      </div>
      {own.length > 0 && (
        <Select
          aria-label="Weitere Ordner"
          placeholder="Weitere"
          value={picked?.key ?? null}
          onChange={(key) => {
            if (key !== null) go(String(key));
          }}
        >
          <SelectTrigger>
            <FolderIcon />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {own.map((each) => (
                <SelectItem key={each.key} id={each.key} textValue={each.name}>
                  {each.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

/**
 * The row under the mailboxes: the folders, on the right the search (⌘F; Esc in it keeps the open
 * mail) and „Neue Mail“ at the end – and wide, at its end, the switch for the AI beside the open mail (where the mail is the page, it is in the mail's
 * head).
 */
export function MailToolbar({ view }: { view: MailViewState }) {
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
      <MailFolderPicker view={view} />
      {/* At the right end: the search, then „Neue Mail“. Open, the search takes all the room up to
          the folders, a row's height (32px) apart from them – as the path row's beside the path.
          On a phone the search on a line of its own, under the folders – as a chat's search
          (`contents`: its order reaches the row). */}
      <div className="flex flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
        <ViewSearch
          label="Mails durchsuchen"
          value={view.query}
          onChange={view.setQuery}
          fill
          className="max-sm:order-last"
        />
        {/* Only one label's mails (the user, 2026-12-20) – its menu shows which there are. */}
        <MailLabelFilter view={view} />
        {/* A mail open: as cards or as a chat (the user, 2026-12-20). */}
        {view.threadId && view.threadId !== NEW_MAIL && <MailViewToggle />}
        {view.replying || view.threadId === NEW_MAIL ? (
          // A draft open – a reply or a new mail: the page's one action is sending it (the user,
          // 2026-12-20).
          <Button
            className="shrink-0"
            onPress={() =>
              document
                .querySelector<HTMLFormElement>('[data-mail-reply] form, form[data-mail-new]')
                ?.requestSubmit()
            }
          >
            <PaperPlaneRightIcon data-icon="inline-start" />
            <span className="max-sm:sr-only">Senden</span>
          </Button>
        ) : (
          <NewMailButton className="shrink-0" />
        )}
      </div>
    </div>
  );
}

/**
 * The list pulled down (`usePullToRefresh`): one's mailboxes here read from their servers now (as
 * each mailbox's „Jetzt abrufen“) – the list fills as they come; the sign above it turns
 * meanwhile. However often they are read by themselves: Einstellungen › Mail › Abrufen.
 */
function useFetchMailboxes(view: MailViewState) {
  const ui = useSender();
  const sync = useSyncMailAccount(ui.workspace.id);
  const [busy, setBusy] = useState(false);
  const ready = (view.accounts ?? []).filter((each) => each.state !== 'signin');
  return {
    can: (!!view.account || view.all) && ready.length > 0,
    busy,
    fetch: () => {
      if (busy) return;
      setBusy(true);
      // At least half a turn (0.5 s, the user): a mailbox answering at once still shows it was read.
      const shown = new Promise((done) => setTimeout(done, 500));
      void Promise.allSettled([shown, ...ready.map((each) => sync.mutateAsync(each.id))]).finally(
        () => setBusy(false),
      );
    },
  };
}

/** Above the list: the sign of it pulled down – turning with the pull, then while it fetches. */
function PullSign({ pull, busy }: { pull: number; busy: boolean }) {
  const shown = busy ? 40 : pull;
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-end justify-center overflow-hidden text-muted-foreground',
        // Following the finger at once; let go, it goes as the rows come up.
      )}
      style={{ height: shown }}
    >
      <span
        className="mb-2 flex"
        style={{
          opacity: busy ? 1 : Math.min(pull / PULL_AT, 1),
          transform: busy ? undefined : `rotate(${(pull / PULL_AT) * 270}deg)`,
        }}
      >
        <ArrowsClockwiseIcon
          className={cn('size-4 shrink-0', pull >= PULL_AT && 'text-muted-foreground')}
        />
      </span>
    </div>
  );
}

/**
 * Wide: ↑/↓ and j/k step through the list and open the next or previous mail (while the focus is
 * in the list, or on nothing with a mail open or just closed). Never while typing, with a menu or dialog open,
 * nor over „Neue Mail“. (Esc closes the open mail: `MailThreadView`, also where it is the page.)
 */
function useMailKeys(view: MailViewState, listRef: RefObject<HTMLElement | null>) {
  const navigate = useNavigate();
  const stepped = useRef(false);
  // Where the last key went, until it is open: keys pressed quickly (held ↓) go on from there.
  const aimed = useRef<string | null>(null);
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  });
  const { wide, threadId, mailId } = view;
  useEffect(() => {
    if (!wide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTextTarget(event.target)) return;
      if (overlayOpen()) return;
      const now = latest.current;
      // „Neue Mail“ open: the keys open no mail over the form (`isMailThreadOpen`, as its switch).
      if (now.threadId && !isMailThreadOpen(now.threadId)) return;
      const step =
        event.key === 'ArrowDown' || event.key === 'j'
          ? 1
          : event.key === 'ArrowUp' || event.key === 'k'
            ? -1
            : 0;
      const list = listRef.current;
      if (!step || !list) return;
      const target = event.target as Node;
      // On nothing: from the open mail, or the one just closed (its row still lit) – the page
      // never scrolls under the keys instead (the user, 2026-12-19).
      const closedRow = list.querySelector<HTMLElement>('[data-mail-closed]');
      const fromNothing = target === document.body && (!!now.threadId || !!closedRow);
      if (!list.contains(target) && !fromNothing) return;
      // A row per mail (`data-mail-thread` its key); the open one marked `data-mail-open`.
      const rows = [...list.querySelectorAll<HTMLElement>('[data-mail-thread]')];
      const ids = rows.map((row) => row.dataset.mailThread ?? '');
      if (ids.length === 0) return;
      event.preventDefault();
      const openKey = list.querySelector<HTMLElement>('[data-mail-open]')?.dataset.mailThread;
      const from = ids.indexOf(
        aimed.current ??
          openKey ??
          closedRow?.dataset.mailThread ??
          (document.activeElement as HTMLElement | null)?.dataset.mailThread ??
          '',
      );
      const at = from < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, from + step));
      const next = ids[at];
      const row = rows[at];
      if (!next || !row || next === (aimed.current ?? openKey)) return;
      stepped.current = true;
      aimed.current = next;
      void navigate(now.threadHref(row.dataset.mailConversation ?? next, row.dataset.mailMessage), {
        replace: !!now.threadId,
        flushSync: true,
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wide, navigate, listRef]);
  // The open one in sight in the list – and focused, where the keys took it there.
  useLayoutEffect(() => {
    const row = threadId ? listRef.current?.querySelector<HTMLElement>('[data-mail-open]') : null;
    if (!threadId || row?.dataset.mailThread === aimed.current) aimed.current = null;
    if (!threadId) return;
    row?.scrollIntoView({ block: 'nearest' });
    if (stepped.current) row?.focus({ preventScroll: true });
    stepped.current = false;
  }, [threadId, mailId, listRef]);
}

/** The list's width beside an open mail as one pulls it, kept in this browser. */
const LIST_WIDTH_KEY = 'slider.mail.listWidth';
/** Before it is measured: the list's width, the open mail beside it a third of the window. */
const LIST_WIDTH = 396;
/** Between the list and the mail: the handle (`even`), 16px as between the side bar and the page. */
const HANDLE = 16;
/**
 * Pulled in as far as it goes: the picture and the time alone (a page row's 4px, picture 24, a gap
 * of 12, the empty name, 12, time 96, 8, menu 28, 4).
 */
const LIST_MIN = 188;
/** What the open mail keeps at least when the list is pulled wide. */
const MAIL_MIN = 300;
/** Not pulled, with its reply beside: the open mail's share of the window, and the reply's. */
const MAIL_SHARE = 0.3;
/** Between the mail and its reply: as between list and mail. */
const REPLY_GAP = 16;

/**
 * Not pulled (or double-clicked back): the handle in the window's middle (with a reply beside,
 * mail and reply 30 % each) – measured again as the window changes or the side bar folds (where its slide will end, so the
 * list has its width from the slide's first frame).
 */
function useListToMiddle(
  columnRef: RefObject<HTMLDivElement | null>,
  on: boolean,
  /** Its reply beside the mail: a third column. */
  replying: boolean,
) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    const fit = () => {
      const column = columnRef.current;
      if (!column) return;
      const left = column.getBoundingClientRect().left;
      // Alone: the handle's middle at the window's (the user, 2026-12-20); with its reply beside,
      // mail and reply MAIL_SHARE each.
      const end = replying
        ? window.innerWidth * (1 - MAIL_SHARE * 2) - HANDLE - REPLY_GAP
        : window.innerWidth / 2 - HANDLE / 2;
      setWidth(Math.max(LIST_MIN, Math.round(end - left)));
    };
    fit();
    window.addEventListener('resize', fit);
    const off = onSidePanelMoved(fit);
    return () => {
      window.removeEventListener('resize', fit);
      off();
    };
  }, [columnRef, on, replying]);
  return width;
}

/**
 * Under the folders: the list – and wide, with a mail open, the same list narrower on the left
 * and the mail beside it in the page (the conversation route, `Outlet`), a handle between them (as
 * beside an agent's chat).
 * The list scrolls in itself in both apps – the same list, its rows rolling away at the top as a
 * chat's messages do.
 */
export function MailBody({ view }: { view: MailViewState }) {
  const listRef = useRef<HTMLDivElement>(null);
  // The list's column (its width, what the handle sizes) and the place over its scroller where
  // the column names stand still (`MailInbox`).
  const columnRef = useRef<HTMLDivElement>(null);
  // The open mail: the page's dots end before it.
  const mailRef = useRef<HTMLDivElement>(null);
  const [headSlot, setHeadSlot] = useState<HTMLDivElement | null>(null);
  const [listWidth, setListWidth] = useKeptWidth(LIST_WIDTH_KEY);
  useMailKeys(view, listRef);
  const fetching = useFetchMailboxes(view);
  // One tree whether a mail is open or not: the list stays the same element (its scroll, its
  // place – no shift as a mail opens), only narrowing to its width; the mail comes in beside it.
  const open = !!view.threadId && view.wide;
  useDotsEnd(mailRef, open);
  // R or „Antworten“: the reply's draft in a column beside the mail (`useMailView`).
  const { replying, setReplying } = view;
  // Three columns only where the list keeps its least and the mail and the draft 300px each;
  // else the draft takes the mail's place.
  const rowRef = useRef<HTMLDivElement>(null);
  const [rowWidth, setRowWidth] = useState(0);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(() => setRowWidth(row.clientWidth));
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  const beside = open && rowWidth >= LIST_MIN + HANDLE + 2 * MAIL_MIN + REPLY_GAP;
  const three = replying && beside;
  // What the open mail and its draft keep at least beside the list.
  const mailMin = three ? 2 * MAIL_MIN + REPLY_GAP : MAIL_MIN;
  const half = useListToMiddle(columnRef, open && listWidth === null, three);
  // Pulled down at its top by touch, the list fetches what is new, as a phone's mail (no wheel).
  const pull = usePullToRefresh(listRef, fetching.fetch, fetching.can);
  const shiftList = (delta: number) => {
    const now = columnRef.current?.getBoundingClientRect().width;
    const row = rowRef.current?.clientWidth;
    if (!now || !row) return;
    setListWidth(Math.round(Math.max(LIST_MIN, Math.min(row - HANDLE - mailMin, now - delta))));
  };
  const draftMax = () =>
    (rowRef.current?.clientWidth ?? 0) - LIST_MIN - HANDLE - MAIL_MIN - REPLY_GAP;
  const pane: MailOutlet = { split: true, replying, setReplying, beside, shiftList, draftMax };
  const outlet = useOutlet(pane);
  return (
    <div ref={rowRef} className="relative flex min-h-0 flex-1 overflow-x-clip">
      <>
        <div
          ref={columnRef}
          style={
            open
              ? {
                  width: listWidth ?? half ?? LIST_WIDTH,
                  maxWidth: `calc(100% - ${mailMin}px)`,
                }
              : undefined
          }
          className={cn(
            // `@container`: its head and rows drop columns by its width (`MailInbox`).
            '@container flex min-h-0 flex-col',
            LIST_AT_FOOT,
            open ? 'shrink-0' : 'min-w-0 flex-1',
          )}
        >
          {/* The column names (one line): they stay, the rows roll away under them. */}
          <div ref={setHeadSlot} className="shrink-0" />
          <div
            ref={listRef}
            data-mail-scroll
            // As high as the page leaves in both apps: an empty state stands in the middle of
            // it. A focused row's ring inside the row (`ring-inset`).
            className={cn(
              // `relative`: the old folder's list wipes out over it (`MailInbox`). Its top in the
              // round of a row: one rolled under the column names is cut round (the user,
              // 2026-12-20) – below it goes on.
              'relative flex min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto overscroll-contain rounded-t-md',
              LIST_FOOT_ROOM,
            )}
          >
            {fetching.can && <PullSign pull={pull} busy={fetching.busy} />}
            <MailInbox view={view} headSlot={headSlot} />
          </div>
        </div>
        {open && (
          // Between list and mail as beside every card (`even`), the grip in its middle.
          <BarHandle
            axis="x"
            before
            even
            label="Breite der Mail-Liste"
            target={columnRef}
            min={LIST_MIN}
            max={() =>
              Math.max(LIST_MIN, (columnRef.current?.parentElement?.clientWidth ?? 0) - mailMin)
            }
            onSize={setListWidth}
            onReset={() => setListWidth(null)}
          />
        )}
      </>
      {open && (
        // Its own: Cloud's page would start a selection box where text is being selected. Opens
        // and closes at once – no slide for now (the user, 2026-12-20).
        <div
          ref={mailRef}
          // Its reply field 8px over the window's foot (`FIELD_AT_FOOT`).
          className={cn('flex min-h-0 min-w-0 flex-1 flex-col', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {outlet}
        </div>
      )}
    </div>
  );
}
