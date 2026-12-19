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
import { prefetchMailFolder, useMailFolder, useMailThreads, useSyncMailAccount } from '@/lib/api';
import { isTextTarget, tabStep } from '@/lib/dom';
import { FIELD_AT_FOOT, LIST_AT_FOOT, LIST_FOOT_ROOM, useKeptWidth } from '@/features/cloud';
import { onSidePanelMoved } from '@/lib/page-give';
import { motion, useReducedMotion } from 'motion/react';
import { BarHandle } from '@/shell/BarHandle';
import { redrawDots, useDotsEnd } from '@/components/page-dots';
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
import {
  folderDragging,
  folderShift,
  holdFolderDrag,
  settleFolder,
  slideToFolder,
} from '../../lib/folder-slide';
import { PULL_AT, usePullToRefresh } from '../../hooks/usePullToRefresh';
import { NewMailButton } from './MailCompose';
import { MailboxNameInput } from './MailboxNameInput';
import { MailInbox } from './MailInbox';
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
  IconAlertOctagon,
  IconArchive,
  IconClock,
  IconFolder,
  IconMail,
  IconMailExclamation,
  IconPencil,
  IconRefresh,
  IconSend,
  IconTrash,
  type TablerIcon,
} from '@tabler/icons-react';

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
            { label: 'Umbenennen', icon: <IconPencil />, onSelect: () => setRenaming(named.id) },
          ]}
        />
      )}
    </span>
  );
}

const ROLE_ICONS: Record<MailFolderRole, TablerIcon> = {
  inbox: IconMail,
  sent: IconSend,
  archive: IconArchive,
  spam: IconAlertOctagon,
  trash: IconTrash,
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
  // bar's count, from its list), how many wait in „Postausgang“.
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
  // The other folders ahead: picked, their list wipes in with its mails, not empty (the user,
  // 2026-12-19). Fresh for 30s (`prefetchMailFolder`); its list asks again as it shows.
  const queryClient = useQueryClient();
  const keys = folders.map((each) => each.key).join('\n');
  useEffect(() => {
    if (!scope) return;
    for (const key of keys.split('\n'))
      if (key && key !== folder) prefetchMailFolder(queryClient, ui.workspace.id, scope, key);
  }, [keys, folder, scope, queryClient, ui.workspace.id]);
  // A click or a key: the list wipes out and the next folder's in, the way its tab lies.
  const go = (key: string) => {
    if (key === folder || folderDragging()) return;
    const at = folders.findIndex((each) => each.key === folder);
    const to = folders.findIndex((each) => each.key === key);
    slideToFolder(at === -1 || to === -1 ? 0 : Math.sign(to - at), () => setFolder(key));
  };
  const latest = useRef({ folders, folder, go });
  useEffect(() => {
    latest.current = { folders, folder, go };
  });
  // Held and drawn over the tabs (finger or mouse): the list follows, folder by folder, as far as
  // the pointer goes from tab to tab; let go, it settles on the nearest – a flick on the next.
  const tabsRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; at: number; place: number } | null>(null);
  const placeOf = (x: number) => {
    const centers = [...(tabsRef.current?.querySelectorAll('[role="tab"]') ?? [])].map((tab) => {
      const box = tab.getBoundingClientRect();
      return box.left + box.width / 2;
    });
    if (centers.length < 2) return 0;
    let i = 0;
    while (i < centers.length - 2 && x > (centers[i + 1] ?? 0)) i++;
    const left = centers[i] ?? 0;
    const right = centers[i + 1] ?? left + 1;
    return i + (x - left) / (right - left);
  };
  // The picked tab's black ground (React Aria's SelectionIndicator, shadcn's tabs) along with the
  // pointer while drawn: moved and widened from its tab to where the drag stands between two;
  // let go, its own glide takes it to its tab.
  const moved = useRef<HTMLElement | null>(null);
  const letIndicatorGo = () => {
    const ground = moved.current;
    moved.current = null;
    if (!ground) return;
    ground.style.translate = '';
    ground.style.width = '';
    ground.style.transition = '';
  };
  const followIndicator = (place: number) => {
    const tabs = [...(tabsRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    const picked = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true');
    const ground = picked?.firstElementChild;
    if (!picked || !(ground instanceof HTMLElement)) return;
    if (moved.current !== ground) letIndicatorGo();
    moved.current = ground;
    const lower = Math.floor(place);
    const part = place - lower;
    const from = tabs[lower]?.getBoundingClientRect();
    const to = (tabs[lower + 1] ?? tabs[lower])?.getBoundingClientRect();
    if (!from || !to) return;
    const left = from.left + (to.left - from.left) * part;
    const width = from.width + (to.width - from.width) * part;
    ground.style.transition = 'none';
    ground.style.translate = `${left - picked.getBoundingClientRect().left}px 0`;
    // `-inset-px`: a pixel over each side, as it stands.
    ground.style.width = `${width + 2}px`;
  };
  const dragTo = (event: PointerEvent) => {
    const now = drag.current;
    if (!now) return 0;
    const place = Math.min(
      special.length - 1,
      Math.max(0, now.at + placeOf(event.clientX) - now.from),
    );
    const shown = Math.round(place);
    const key = special[shown]?.key;
    if (key && key !== latest.current.folder) {
      setFolder(key);
      // The new tab's ground glides in from the old one (React Aria), a frame later its own
      // place again: put along with the pointer once that is done.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (drag.current) followIndicator(drag.current.place);
        }),
      );
    }
    folderShift.set(place - shown);
    followIndicator(place);
    now.place = place;
    return place;
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = tabStep(event);
      const now = latest.current;
      if (!step || now.folders.length < 2) return;
      event.preventDefault();
      const at = now.folders.findIndex((each) => each.key === now.folder);
      const next = now.folders[(at + step + now.folders.length) % now.folders.length];
      if (next) now.go(next.key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    // The special folders as shadcn's tabs, the others in shadcn's select beside them.
    // `data-mail-folders`: stays as it is through a mailbox switch (`watchEntering`).
    <div className="flex max-w-full min-w-0 shrink-0 items-center gap-2" data-mail-folders>
      <motion.div
        ref={tabsRef}
        // No text picked up as the mouse draws over the tabs; drawn, the closed hand („grabbing“)
        // over the tabs and wherever the pointer goes (`data-dragging`, set as it starts).
        className="flex max-w-full min-w-0 select-none data-dragging:cursor-grabbing data-dragging:**:cursor-grabbing"
        // Drawn sideways it is ours; up and down the page still scrolls (a finger).
        style={{ touchAction: 'pan-y' }}
        onPanStart={(event, info) => {
          const at = special.findIndex((each) => each.key === folder);
          if (at === -1) return;
          holdFolderDrag(Infinity);
          tabsRef.current?.setAttribute('data-dragging', '');
          document.documentElement.style.cursor = 'grabbing';
          drag.current = { from: placeOf(event.clientX - info.offset.x), at, place: at };
          dragTo(event);
        }}
        onPan={(event) => dragTo(event)}
        onPanEnd={(_event, info) => {
          const now = drag.current;
          drag.current = null;
          holdFolderDrag(150);
          tabsRef.current?.removeAttribute('data-dragging');
          letIndicatorGo();
          document.documentElement.style.cursor = '';
          if (!now) return;
          const flick = Math.abs(info.velocity.x) > 500;
          const target = Math.min(
            special.length - 1,
            Math.max(
              0,
              flick
                ? info.velocity.x > 0
                  ? Math.ceil(now.place)
                  : Math.floor(now.place)
                : Math.round(now.place),
            ),
          );
          const key = special[target]?.key;
          if (key && key !== latest.current.folder) setFolder(key);
          folderShift.set(now.place - target);
          settleFolder();
        }}
      >
        <SegmentedControl
          label="Ordner"
          value={folder}
          onChange={go}
          segments={special.map((each) => ({
            value: each.key,
            label: each.name,
            icon: each.key === MAIL_OUTBOX ? IconClock : ROLE_ICONS[each.role ?? 'inbox'],
            count: countOf(each.key),
            iconOnly: narrow,
          }))}
        />
      </motion.div>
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
            <IconFolder />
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
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 pl-8 max-sm:contents">
        <ViewSearch
          label="Mails durchsuchen"
          value={view.query}
          onChange={view.setQuery}
          fill
          className="max-sm:order-last"
        />
        <NewMailButton className="shrink-0" />
      </div>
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
      className="aria-pressed:bg-muted aria-pressed:text-foreground"
    >
      <IconMailExclamation data-icon="inline-start" />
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
 * arrows turn meanwhile.
 */
export function FetchMailButton({ view }: { view: MailViewState }) {
  const fetching = useFetchMailboxes(view);
  if (!fetching.can) return null;
  return (
    <Button
      title="Postfächer jetzt abrufen"
      variant="ghost"
      aria-busy={fetching.busy}
      onPress={fetching.fetch}
      className={cn('shrink-0')}
    >
      <IconRefresh data-icon="inline-start" />
      Aktualisieren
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
        <IconRefresh
          className={cn('size-4 shrink-0', pull >= PULL_AT && 'text-muted-foreground')}
        />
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

/**
 * The open mail's way in from the right and out again: a sheet's curve – quick away, settling
 * softly – and no fading, it slides whole (the user, 2026-12-19: „so mittel“ before).
 */
const SLIDE_IN = { duration: 0.35, ease: [0.32, 0.72, 0, 1] } as const;
/** The list's width beside an open mail as one pulls it, kept in this browser. */
const LIST_WIDTH_KEY = 'slider.mail.listWidth';
/** Before it is measured: the list's width till the mail starts in the window's middle. */
const LIST_WIDTH = 396;
/** Between the list and the mail: the handle (`even`), 16px as between the side bar and the page. */
const HANDLE = 16;
/**
 * Pulled in as far as it goes: the picture and the time alone (a page row's 4px, picture 24, a gap
 * of 12, the empty name, 12, time 96, 8, menu 28, 4).
 */
const LIST_MIN = 188;
/** What the open mail keeps at least when the list is pulled wide. */
const MAIL_MIN = 480;

/**
 * Not pulled (or double-clicked back): the list as wide as starts the mail in the middle of the
 * window – measured again as the window changes or the side bar folds (where its slide will end, so the
 * list has its width from the slide's first frame).
 */
function useListToMiddle(columnRef: RefObject<HTMLDivElement | null>, on: boolean) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!on) return;
    const fit = () => {
      const column = columnRef.current;
      if (!column) return;
      const left = column.getBoundingClientRect().left;
      setWidth(Math.max(LIST_MIN, Math.round(window.innerWidth / 2 - HANDLE - left)));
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
  // Opening or closing, the list moves (in this very render, so its move has its curve); closing,
  // the mail stays till the list has grown over its place.
  const [was, setWas] = useState(open);
  const [moving, setMoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  if (was !== open) {
    setWas(open);
    setMoving(true);
    setLeaving(!open);
  }
  const beside = open || leaving;
  useDotsEnd(mailRef, beside);
  const still = useReducedMotion();
  const half = useListToMiddle(columnRef, open && listWidth === null);
  // Pulled down at its top by touch, the list fetches what is new, as a phone's mail (no wheel).
  const pull = usePullToRefresh(listRef, fetching.fetch, fetching.can);
  const pane: MailOutlet = { split: true };
  // The mail as last open: closing, its route is gone at once, but it slides out as it was.
  const outlet = useOutlet(pane);
  const shown = useRef(outlet);
  if (open) shown.current = outlet;
  // The whole width: the list's without a mail, the list's and the mail's with one.
  const rootRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState<number | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setFull(root.clientWidth);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    return () => resize.disconnect();
  }, []);
  // The list's width: all of it without a mail; with one, as pulled or to the middle – the mail
  // keeping at least its least. The mail takes the rest, beside the handle.
  const wide = full ?? 0;
  const besideWidth = Math.max(
    LIST_MIN,
    Math.min(listWidth ?? half ?? LIST_WIDTH, wide - MAIL_MIN - HANDLE),
  );
  const columnWidth = open ? besideWidth : wide;
  const mailWidth = useRef(0);
  if (open) mailWidth.current = Math.max(0, wide - besideWidth - HANDLE);
  return (
    // Clipped: the mail beside the list comes in over the page's right edge and goes out there.
    <div ref={rootRef} className="relative flex min-h-0 flex-1 overflow-x-clip">
      {/* Opening, the list narrows and draws the mail in after it; closing, it grows and pushes
          the mail out – one move, the same curve (the user, 2026-12-19). Pulled by the handle or
          as the window changes: at once. */}
      <motion.div
        ref={columnRef}
        initial={false}
        animate={{ width: full === null ? '100%' : columnWidth }}
        transition={moving && !still ? SLIDE_IN : { duration: 0 }}
        onUpdate={redrawDots}
        onAnimationComplete={() => {
          setMoving(false);
          setLeaving(false);
        }}
        className={cn(
          // `@container`: its head and rows drop columns by its width (`MailInbox`).
          '@container flex min-h-0 shrink-0 flex-col',
          full === null && 'min-w-0 flex-1',
          LIST_AT_FOOT,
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
            // `relative`: the old folder's list wipes out over it (`MailInbox`).
            'relative flex min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto overscroll-contain',
            LIST_FOOT_ROOM,
          )}
        >
          {fetching.can && <PullSign pull={pull} busy={fetching.busy} />}
          <MailInbox view={view} headSlot={headSlot} />
        </div>
      </motion.div>
      {beside && (
        // Between list and mail as beside every card (`even`), the grip in its middle.
        <BarHandle
          axis="x"
          before
          even
          label="Breite der Mail-Liste"
          target={columnRef}
          min={LIST_MIN}
          max={() => Math.max(LIST_MIN, wide - MAIL_MIN - HANDLE)}
          onSize={setListWidth}
          onReset={() => setListWidth(null)}
        />
      )}
      {beside && (
        // Its own: Cloud's page would start a selection box where text is being selected. Its
        // width fixed while the list moves it; another mail opened in it changes in place.
        // Closing it stays as the list pushes it out, then goes.
        <div
          ref={mailRef}
          style={{ width: mailWidth.current }}
          // Its reply field 8px over the window's foot (`FIELD_AT_FOOT`).
          className={cn('flex min-h-0 shrink-0 flex-col', FIELD_AT_FOOT)}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {open ? outlet : shown.current}
        </div>
      )}
    </div>
  );
}
