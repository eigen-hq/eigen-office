import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react';
import { Link, Outlet, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ALL_MAILBOXES, MAIL_OUTBOX, mailThreadKind, type MailFolderRole } from '@slider/shared';
import { prefetchMailFolder, useMailFolder, useMailThreads, useSyncMailAccount } from '@/lib/api';
import { isTextTarget, tabStep } from '@/lib/dom';
import { readString, writeString } from '@/lib/storage';
import { FIELD_AT_FOOT, useKeptWidth } from '@/features/cloud';
import { onSidePanelMoved, stillToSlide } from '@/lib/page-give';
import { BarHandle } from '@/shell/BarHandle';
import {
  HeaderPopover,
  startViewSwitch,
  useViewSwitchTop,
  VIEW_LINK_CLASS,
  VIEW_TITLE_CLASS,
  ViewSearch,
} from '@/features/workspaces';
import { SegmentedControl } from '@/components/segmented-control';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';
import { useMediaQuery } from '@/hooks/use-media-query';
import { isMailThreadOpen, type MailOutlet, type MailViewState } from '../../hooks/useMailView';
import { useMailListLook, type MailLines } from '../../hooks/useMailListLook';
import { useSender } from '../../hooks/useSender';
import { PULL_AT, usePullToRefresh } from '../../hooks/usePullToRefresh';
import { MailAsideButton } from './MailAside';
import { NewMailButton } from './MailCompose';
import { MailboxNameInput } from './MailboxNameInput';
import { MailInbox } from './MailInbox';
import { overlayOpen } from '@/lib/overlays';
import { Button } from '@/components/ui/button';
import { ActionContextMenu } from '@/components/action-menu';
import { Card } from '@/components/ui/card';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';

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
 * as a workspace's views (`ViewTitles`): switching morphs the names into each other and the mail
 * list flips like a departure board (`styles/index.css`). Its own name or its default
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
  // „Alle“ first, from two mailboxes on: the names after it morph by their place one further.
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
    <span className="-m-1 flex min-w-0 items-baseline gap-5 overflow-x-auto p-1 [scrollbar-width:none] max-sm:pr-8 max-sm:mask-r-from-80%">
      {lead > 0 &&
        (view.all ? (
          <span
            aria-current="page"
            title="Alle Postfächer"
            data-label="Alle"
            className={cn('shrink-0', VIEW_TITLE_CLASS)}
          >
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
            data-label="Alle"
            className={cn(
              VIEW_LINK_CLASS,
              VIEW_TITLE_CLASS,
              'shrink-0 rounded-control-sm outline-none focus-visible:ring-2 focus-visible:ring-focus',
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
              className={cn(
                'w-auto shrink-0 field-sizing-content',
                account.id !== current && VIEW_LINK_CLASS,
              )}
            />
          );
        return account.id === current ? (
          <span
            key={account.id}
            aria-current="page"
            title={account.address}
            data-label={label}
            className={cn('shrink-0', VIEW_TITLE_CLASS)}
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
            data-label={label}
            className={cn(
              VIEW_LINK_CLASS,
              VIEW_TITLE_CLASS,
              'shrink-0 rounded-control-sm outline-none focus-visible:ring-2 focus-visible:ring-focus',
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
          actions={[{ label: 'Umbenennen', icon: 'edit', onSelect: () => setRenaming(named.id) }]}
        />
      )}
    </span>
  );
}

const ROLE_ICONS: Record<MailFolderRole, IconName> = {
  inbox: 'mail',
  sent: 'send',
  archive: 'archive',
  spam: 'report',
  trash: 'delete',
};

/**
 * The open mailbox's folders: Posteingang, Gesendet, Archiv, Spam, Papierkorb as a row, one's own
 * (however many) behind „Weitere“ – so the row stays as short as it is and nothing is cut at its
 * edge. On a phone (beside „Neue Mail“) icons only, the picked one backed, its name in its
 * tooltip. Tab with nothing focused steps through all.
 */
function MailFolderPicker({ view }: { view: MailViewState }) {
  const ui = useSender();
  const narrow = useMediaQuery('(max-width: 639px)');
  const { folders, folder, setFolder } = view;
  const special = folders.filter((each) => each.role || each.key === MAIL_OUTBOX);
  const own = folders.filter((each) => !each.role && each.key !== MAIL_OUTBOX);
  // How many conversations are unread where new mail arrives (Posteingang, Spam – as the side
  // bar's count, from its list), how many wait in „Postausgang“ (the user, 2026-12-17).
  const scope = view.all ? ALL_MAILBOXES : (view.account?.id ?? '');
  const threads = useMailThreads(ui.workspace.id).data ?? [];
  const outbox = useMailFolder(ui.workspace.id, scope, MAIL_OUTBOX).data ?? [];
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
  const latest = useRef({ folders, folder, setFolder });
  useEffect(() => {
    latest.current = { folders, folder, setFolder };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = tabStep(event);
      const now = latest.current;
      if (!step || now.folders.length < 2) return;
      event.preventDefault();
      const at = now.folders.findIndex((each) => each.key === now.folder);
      const next = now.folders[(at + step + now.folders.length) % now.folders.length];
      if (next) now.setFolder(next.key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    // As Cloud's filter (`ViewToolbar`): the segments in a glass pill, „Weitere“ one of them.
    // `data-mail-folders`: stays as it is through a mailbox switch (`watchEntering`).
    <Card
      // As every pill of choices (`SegmentedControl`): 12px round, its segments 8px within.
      className="flex w-fit max-w-full shrink-0 flex-row items-center gap-1 overflow-visible rounded-control! p-1"
      data-mail-folders
    >
      <SegmentedControl
        label="Ordner"
        bare="pill"
        value={folder}
        onChange={setFolder}
        segments={special.map((each) => ({
          value: each.key,
          label: each.name,
          icon: each.key === MAIL_OUTBOX ? 'schedule' : ROLE_ICONS[each.role ?? 'inbox'],
          count: countOf(each.key),
          iconOnly: narrow,
        }))}
      />
      {own.length > 0 && (
        <HeaderPopover
          label={picked ? `Ordner: ${picked.name}` : 'Weitere Ordner'}
          className="min-w-0"
          triggerClassName={cn(
            // A segment's look (md, in a pill): picked backed, else bare until hover.
            'flex h-7 max-w-56 min-w-0 items-center gap-1.5 rounded-control pr-2 pl-2.5 text-body outline-none focus-visible:ring-2 focus-visible:ring-focus aria-expanded:bg-hover',
            picked ? 'bg-selected font-medium text-fg' : 'text-fg-muted',
          )}
          trigger={() => (
            <>
              <Icon name="folder" size={18} className="shrink-0" />
              <span className={cn('truncate', narrow && !picked && 'sr-only')}>
                {picked?.name ?? 'Weitere'}
              </span>
              <Icon name="expandMore" size={16} className="shrink-0" />
            </>
          )}
        >
          {(close) => (
            // The folder picked here ticked (as `PickList`): a press opens one and closes the
            // list – on the ticked one too.
            <ListBox
              aria-label="Weitere Ordner"
              selectionMode="single"
              selectedKeys={picked ? [picked.key] : []}
              escapeKeyBehavior="none"
              autoFocus
              onSelectionChange={(keys) => {
                if (keys === 'all') return;
                const key = [...keys][0] ?? picked?.key;
                close();
                if (key !== undefined) setFolder(String(key));
              }}
              className="-m-1 max-h-80"
            >
              {own.map((each) => (
                <ListBoxItem key={each.key} id={each.key} textValue={each.name} className="h-7">
                  <Icon name="folder" />
                  <span title={each.name} className="min-w-0 flex-1 truncate">
                    {each.name}
                  </span>
                </ListBoxItem>
              ))}
            </ListBox>
          )}
        </HeaderPopover>
      )}
    </Card>
  );
}

const LINE_SEGMENTS = [
  // The other pages' „Ansicht“ (`AgentViewToggle`): two rows as their tiles, one as their list.
  { value: '2', label: 'Kachelansicht', icon: 'gridView' },
  { value: '1', label: 'Listenansicht', icon: 'viewList' },
] as const satisfies readonly { value: `${MailLines}`; label: string; icon: IconName }[];

/** How many of the page's rows a mail takes in the list – as a page's „Ansicht“, icons only. */
function MailLinesPicker() {
  const [look, setLook] = useMailListLook();
  return (
    <SegmentedControl
      label="Ansicht"
      iconOnly
      segments={LINE_SEGMENTS}
      value={String(look.lines) as `${MailLines}`}
      onChange={(lines) => setLook({ lines: Number(lines) as MailLines })}
      className="shrink-0"
    />
  );
}

/**
 * The row under the mailboxes: the folders, „Neue Mail“, on the right the search (⌘F; Esc in it
 * keeps the open mail), how many rows a mail takes – and wide, at its
 * end, the switch for the AI beside the open mail (where the mail is the page, it is in the mail's
 * head).
 */
export function MailToolbar({ view }: { view: MailViewState }) {
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 max-sm:flex-wrap">
      <MailFolderPicker view={view} />
      <NewMailButton className="shrink-0" />
      <ViewSearch
        label="Mails durchsuchen"
        value={view.query}
        onChange={view.setQuery}
        // On a phone on a line of its own, under the folders – as a chat's search.
        className="ml-auto max-sm:order-last max-sm:ml-0"
      />
      <MailLinesPicker />
      {view.wide && <MailAsideButton disabled={!isMailThreadOpen(view.threadId)} />}
    </div>
  );
}

/**
 * „Ungelesen“: only the unread mails – one press on, one off, as a comment filter. In the page's
 * head beside „Postfächer“: it holds for every mailbox and folder (`useMailView`).
 */
export function UnreadFilter({ view }: { view: MailViewState }) {
  const narrow = useMediaQuery('(max-width: 639px)');
  if (!view.account && !view.all) return null;
  return (
    // Free on the page as „Postfächer“ beside it; on, it stands out as a picked choice.
    <Button
      variant="ghost"
      aria-pressed={view.unread}
      title={view.unread ? 'Nur Ungelesene – alle zeigen' : 'Nur Ungelesene zeigen'}
      onPress={() => view.setUnread(!view.unread)}
      className="aria-pressed:bg-selected aria-pressed:text-fg"
    >
      <Icon name="markEmailUnread" data-icon="inline-start" />
      <span className={cn(narrow && 'sr-only')}>Ungelesen</span>
    </Button>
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
      void Promise.allSettled(ready.map((each) => sync.mutateAsync(each.id))).finally(() =>
        setBusy(false),
      );
    },
  };
}

/**
 * „Aktualisieren“ in the page's head between „Ungelesen“ and „Postfächer“ – it reads every one of
 * one's mailboxes, not the open one only: as the list pulled down, from their servers now; its
 * arrows turn meanwhile (the user, 2026-12-16, its place 2026-12-17).
 */
export function FetchMailButton({ view }: { view: MailViewState }) {
  const fetching = useFetchMailboxes(view);
  if (!fetching.can) return null;
  return (
    <Button
      aria-label="Aktualisieren"
      title="Aktualisieren – Postfächer jetzt abrufen"
      variant="ghost"
      size="icon"
      aria-busy={fetching.busy}
      onPress={fetching.fetch}
      className={cn('shrink-0')}
    >
      <Icon name="sync" />
    </Button>
  );
}

/** Above the list: the sign of it pulled down – turning with the pull, then while it fetches. */
function PullSign({ pull, busy }: { pull: number; busy: boolean }) {
  const shown = busy ? 40 : pull;
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-end justify-center overflow-hidden text-fg-subtle',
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
        <Icon name="sync" size={20} className={cn(pull >= PULL_AT && 'text-fg-muted')} />
      </span>
    </div>
  );
}

/**
 * Wide: ↑/↓ and j/k step through the list and open the next or previous mail (while the focus is
 * in the list, or on nothing with a mail open). Never while typing, with a menu or dialog open,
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
  const { wide, threadId } = view;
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
      if (!list.contains(target) && !(now.threadId && target === document.body)) return;
      const rows = [...list.querySelectorAll<HTMLElement>('[data-mail-thread]')];
      const ids = rows.map((row) => row.dataset.mailThread ?? '');
      if (ids.length === 0) return;
      event.preventDefault();
      const from = ids.indexOf(
        aimed.current ??
          now.threadId ??
          (document.activeElement as HTMLElement | null)?.dataset.mailThread ??
          '',
      );
      const next = ids[from < 0 ? 0 : Math.min(ids.length - 1, Math.max(0, from + step))];
      if (!next || next === (aimed.current ?? now.threadId)) return;
      stepped.current = true;
      aimed.current = next;
      void navigate(now.threadHref(next), { replace: !!now.threadId });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wide, navigate, listRef]);
  // The open one in sight in the list – and focused, where the keys took it there.
  useLayoutEffect(() => {
    if (!threadId || threadId === aimed.current) aimed.current = null;
    if (!threadId) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-mail-thread="${CSS.escape(threadId)}"]`,
    );
    row?.scrollIntoView({ block: 'nearest' });
    if (stepped.current) row?.focus({ preventScroll: true });
    stepped.current = false;
  }, [threadId, listRef]);
}

/** „Vergrößern“ on an open mail: remembered in this browser, for the next one too. */
const EXPANDED_KEY = 'slider.mail.expanded';
/** The list's width beside an open mail as one pulls it, kept in this browser. */
const LIST_WIDTH_KEY = 'slider.mail.listWidth';
/** Before it is measured: the list's width till the handle stands in the window's middle. */
const LIST_WIDTH = 396;
/**
 * From the list's right edge to the handle's grip: the list's -8px and the handle's -8px (its
 * ring room) under the handle's 36px, the grip in their middle.
 */
const GRIP_FROM_LIST = 2;
/**
 * Pulled in as far as it goes: the picture and the time alone, the date over every column (the
 * row's 6px, picture 24, a gap of 12, time 96, 8, menu 28, 4 – and the 8px of ring room each side).
 * One px more and a letter of the sender shows (the user, 2026-12-17).
 */
const LIST_MIN = 194;
/** What the open mail keeps at least when the list is pulled wide. */
const MAIL_MIN = 480;

/**
 * Not pulled (or double-clicked back): the list as wide as puts the handle's grip in the middle of
 * the window (the user, 2026-12-17: „per Default der Trenner genau in der Mitte vom Bildschirm“) –
 * measured again as the window changes or the side bar folds (where its slide will end, so the
 * list has its width from the slide's first frame).
 */
function useListToMiddle(columnRef: RefObject<HTMLDivElement | null>, on: boolean) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    const fit = () => {
      const column = columnRef.current;
      if (!column) return;
      const left = column.getBoundingClientRect().left + stillToSlide(column);
      setWidth(Math.max(LIST_MIN, Math.round(window.innerWidth / 2 - GRIP_FROM_LIST - left)));
    };
    fit();
    window.addEventListener('resize', fit);
    const off = onSidePanelMoved(fit);
    return () => {
      window.removeEventListener('resize', fit);
      off();
    };
  }, [columnRef, on]);
  return width;
}

/**
 * Under the folders: the list – and wide, with a mail open, the same list narrower on the left
 * and the mail beside it in the page (the conversation route, `Outlet`), a handle between them (as
 * beside an agent's chat); „Vergrößern“ there gives the mail the whole width, the list hidden.
 * The list scrolls in itself in both apps – the same list, its rows rolling away at the top as a
 * chat's messages do.
 */
export function MailBody({ view }: { view: MailViewState }) {
  const listRef = useRef<HTMLDivElement>(null);
  // The list's column (its width, what the handle sizes) and the place over its scroller where
  // the one-line view's column names stand still (`MailInbox`).
  const columnRef = useRef<HTMLDivElement>(null);
  const [headSlot, setHeadSlot] = useState<HTMLDivElement | null>(null);
  const [expanded, setExpandedState] = useState(() => readString(EXPANDED_KEY) === '1');
  const [listWidth, setListWidth] = useKeptWidth(LIST_WIDTH_KEY);
  useMailKeys(view, listRef);
  const fetching = useFetchMailboxes(view);
  // One tree whether a mail is open or not: the list stays the same element (its scroll, its
  // place – no shift as a mail opens), only narrowing to its width; the mail comes in beside it.
  const open = !!view.threadId && view.wide;
  const half = useListToMiddle(columnRef, open && listWidth === null);
  // Pulled down at its top by touch, the list fetches what is new, as a phone's mail (no wheel).
  const pull = usePullToRefresh(listRef, fetching.fetch, fetching.can && !(open && expanded));
  const pane: MailOutlet = {
    split: true,
    expanded,
    setExpanded: (next) => {
      setExpandedState(next);
      writeString(EXPANDED_KEY, next ? '1' : null);
    },
  };
  return (
    <div className="flex min-h-0 flex-1">
      {!(open && expanded) && (
        <>
          <div
            ref={columnRef}
            style={
              open
                ? {
                    width: listWidth ?? half ?? LIST_WIDTH,
                    maxWidth: `calc(100% - ${MAIL_MIN}px)`,
                  }
                : undefined
            }
            // Down to the page's foot, over its 24px (`-mb-6`), its last row scrolled up into
            // view by its own. Up: the rows end 20px under the toolbar (`-mt-5` and the slot's
            // `pt-5`), under the column names where they stand – never under the toolbar, in
            // either view (the user, 2026-12-17).
            className={cn(
              '-mx-2 -mt-5 -mb-6 flex min-h-0 flex-col',
              open ? 'shrink-0' : 'min-w-0 flex-1',
            )}
          >
            {/* The column names (one line): they stay, the rows roll away under them. */}
            <div ref={setHeadSlot} className="shrink-0 px-2 pt-5" />
            <div
              ref={listRef}
              data-mail-scroll
              // As high as the page leaves in both apps: an empty state stands in the middle of
              // it. Room for a focused row's ring at the sides: as much padding, so nothing is cut
              // and nothing scrolls sideways; the rows themselves stand at the page's edge.
              className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2 pb-6"
            >
              {fetching.can && <PullSign pull={pull} busy={fetching.busy} />}
              <MailInbox view={view} headSlot={headSlot} />
            </div>
          </div>
          {open && (
            // Between list and mail exactly a row's height (36px), the grip in its middle: from
            // the rows' edge (over the list's 8px of ring room), no more for being a handle.
            <BarHandle
              axis="x"
              before
              even
              className="-ml-2 w-9!"
              label="Breite der Mail-Liste"
              target={columnRef}
              min={LIST_MIN}
              max={() =>
                Math.max(LIST_MIN, (columnRef.current?.parentElement?.clientWidth ?? 0) - MAIL_MIN)
              }
              onSize={setListWidth}
              onReset={() => setListWidth(null)}
            />
          )}
        </>
      )}
      {open && (
        // Its own: Cloud's page would start a selection box where text is being selected. Comes
        // in from the right as it opens; another mail opened in it changes in place.
        <div
          // Its reply field 8px over the window's foot (`FIELD_AT_FOOT`).
          className={cn('flex min-h-0 min-w-0 flex-1 flex-col', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <Outlet context={pane} />
        </div>
      )}
    </div>
  );
}
