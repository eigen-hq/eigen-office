import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ALL_MAILBOXES, mailThreadKind, type MailThreadSummary } from '@slider/shared';
import {
  MAIL_LISTED,
  MAIL_LISTED_MAX,
  prefetchMailThread,
  useDeleteMailThreads,
  useMailFolder,
  useMailSearch,
  useMailSearchOnServer,
  useMailSpam,
  useOlderMail,
  useReadMailThread,
  useUnreadMailThread,
} from '@/lib/api';
import { Empty, usePagePicks, useStoredChoice } from '@/features/cloud';
import { formatRelativeTime } from '@/lib/format';
import { GridList, GridListItem, itemControlProps, SELECT_ID } from '@/components/ui/grid-list';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import { cn } from '@/lib/utils';
import { highlightedRowClass, selectedRowClass } from '@/lib/selection-classes';
import { Icon } from '@/components/icon';
import { rowMarkClass } from '@/lib/page-row';
import { useDebounced } from '@/hooks/use-debounced';
import { useMailListLook, type MailLines } from '../../hooks/useMailListLook';
import { useMailRuleActions } from '../../hooks/useMailRuleActions';
import { usePinAction } from '../../hooks/usePinAction';
import { ROW_MENU_CLASS, useRowMenu } from '../../hooks/useRowMenu';
import { useNoMailboxMessage } from '../../hooks/useNoMailboxMessage';
import { useSender } from '../../hooks/useSender';
import { mailGroupName, mailName, spamActions, spamMarkOf } from '../../lib/mail';
import { pinnedFirst } from '../../lib/pins';
import { dateTimeOf } from '../../lib/time';
import { PinnedMark } from '../PinnedMark';
import { Unread } from '../Unread';
import { MailAvatar } from './MailAvatar';
import { SpamMark } from './SpamMark';
import type { MailViewState } from '../../hooks/useMailView';
import { LinkButton } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { ColumnLabel, ListHeader } from '@/components/list-header';
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';

/**
 * „Ansicht“ (`MailLinesPicker`): a mail's height in the page's rows – 36px each, 2px between
 * (as a note's two, `FileBrowser`). The first holds the picture (24px, as every row's mark) with
 * the name beside it in its middle, as time and menu; the rows under it subject and words, as many
 * lines as fit. `!` because `cn` merges nothing (design-system §1.4).
 */
const LINE_HEIGHTS: Record<MailLines, string> = {
  1: 'h-9! py-0!',
  2: 'h-[4.625rem]! py-0! items-start!',
};
/**
 * „Listenansicht“: only „Datum“ sorts it – newest first, clicked the oldest first (the user,
 * 2026-12-17: by sender or subject is what the search is for). Pinned ones stay on top. The tiles
 * keep the newest first (they show no column to sort by).
 */
const MAIL_TURNS = ['as-is', 'reversed'] as const;
type MailTurn = (typeof MAIL_TURNS)[number];
const byDateOf = (list: readonly MailThreadSummary[], oldestFirst: boolean) =>
  [...list].sort((a, b) =>
    oldestFirst ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt),
  );

/**
 * One line (the user, 2026-12-17): columns as a table's, under their names (`ListHeader`) – the
 * sender and the subject each a width of their own, so a long one never pushes the rest; past it
 * „…“. The words take what is left. Narrowed (pulled beside an open mail), the date goes over
 * them from the right, one after the other – the words, then the subject, then the sender, till the
 * picture and the time are all (the user, 2026-12-17: „keine Sondertreatments … man schiebt das
 * einfach so“). Each column holds the 12px before it (`pl-3`; the row's own gaps off, `gap-0!`)
 * and stands in a box that cuts it (`rest`): gone, it takes its gap along – all of them gone, the
 * picture and the time one gap apart (the user, 2026-12-17: „der Umfang davon soll die
 * Minimum-Breite sein“).
 */
const ONE_LINE = {
  row: 'gap-0!',
  sender: 'min-w-0 flex-[0_1_204px] overflow-hidden pl-3',
  /** What follows a column: takes what is left, nothing before the column before it is whole. */
  rest: 'flex min-w-0 flex-1 overflow-hidden',
  subject: 'min-w-0 flex-[0_1_268px] truncate pl-3',
  words: 'min-w-0 flex-1 truncate pl-3',
  // „17. Dez 26 14:32“ (`dateTimeOf`): date and time, not „vor 3 Std.“ – at the column's start
  // under its name, as every column's; as wide as it (about 93px) (the user, 2026-12-17).
  time: 'w-24 shrink-0 tabular-nums',
  /** Before the time: the gap the row no longer has. */
  end: 'pl-3',
} as const;
/** „Absender“ over the picture too – it is the sender's: the picture's 24px, at least, then its. */
const SENDER_HEAD = 'min-w-6 flex-[0_1_228px]';

/** The words under the subject: one line in two rows; in one, beside it in their column. */
const WORD_LINES: Record<MailLines, string> = {
  1: '',
  2: 'line-clamp-1',
};

/**
 * A mail in the list (its GridList's item): its menu also at the pointer – right click, long
 * press, Shift+F10 –, on one of several picked their shared one.
 */
function MailItem({
  id,
  textValue,
  menuLabel,
  actions,
  several,
  onSelectionMenu,
  onFetch,
  className,
  children,
}: {
  id: string;
  textValue: string;
  menuLabel: string;
  actions: readonly MenuAction[];
  /** Picked with others: a right click is for all of them. */
  several: boolean;
  onSelectionMenu: ((at: { x: number; y: number }) => void) | undefined;
  /** Fetched ahead under the pointer or the focus: opened, it is there at once. */
  onFetch: () => void;
  className: string;
  children: ReactNode;
}) {
  const menu = useRowMenu();
  return (
    <GridListItem
      id={id}
      textValue={textValue}
      {...{ [SELECT_ID]: id, 'data-mail-thread': id }}
      {...menu.props}
      onContextMenu={(event: MouseEvent<HTMLElement>) => {
        if (several && onSelectionMenu && !event.shiftKey) {
          event.preventDefault();
          return onSelectionMenu({ x: event.clientX, y: event.clientY });
        }
        menu.props.onContextMenu(event);
      }}
      onMouseEnter={onFetch}
      onFocus={onFetch}
      className={cn(className, ROW_MENU_CLASS)}
    >
      {children}
      {menu.at && (
        <ActionContextMenu label={menuLabel} actions={actions} at={menu.at} onClose={menu.close} />
      )}
    </GridListItem>
  );
}

/** How far ahead of the list's end its next part is fetched – before one gets there. */
const AHEAD_PX = 600;
/**
 * Searches asked of the server lately (mailbox and words) – back from a mail, the same search is
 * not swept through the server again.
 */
const searchedOnServer = new Map<string, number>();
const SEARCHED_MS = 10 * 60_000;

/**
 * The list's end: as it comes near, more of the newest kept here (`limit`), and once none are left
 * here, older ones from the server – again and again while it stays in view and there are older
 * ones, as the chats bring older messages („Ältere laden …“). Refused: said so, tried again on a
 * click.
 */
function ListEnd({
  accountId,
  folder,
  count,
  limit,
  waiting,
  grows,
  onLonger,
}: {
  accountId: string;
  folder: string;
  /** The conversations the list has (before its filters). */
  count: number;
  limit: number;
  /** The list is being fetched (longer, or anew): asked again once it is here. */
  waiting: boolean;
  /** Off: the list stays as it is („Ungelesen“ – short, its end is always in view). */
  grows: boolean;
  onLonger: () => void;
}) {
  const ui = useSender();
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
  useEffect(() => {
    if (!near || waiting || asking || done || failed || !grows) return;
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
  }, [near, waiting, asking, done, failed, count, limit, grows, accountId, folder]);
  return (
    <div ref={endRef}>
      {asking && <p className="py-3 text-center text-xs text-fg-subtle">Ältere laden …</p>}
      {failed && (
        <p className="py-3 text-center text-xs text-fg-subtle">
          Ältere Mails ließen sich nicht laden.{' '}
          <InlineButton onPress={() => setFailed(false)} className="font-medium text-fg-muted">
            Erneut versuchen
          </InlineButton>
        </p>
      )}
    </div>
  );
}

/**
 * One folder of one mailbox, the latest first – pinned ones above them, the latest pinned first –
 * who, what about, its latest words; unread ones as Sender's side bar shows them (name semibold
 * in full ink, the count), the subject in ink too, read ones quiet (name muted, subject and words
 * subtle). A click opens it; its menu („…“, right click, long press) pins it, marks it spam (or
 * not) and deletes it. Beside an open mail it is the same list, only narrower (each line cut
 * short where it ends) – the open one picked. Without a mailbox: the way to add one. How many of
 * the page's rows a mail takes is the person's (`useMailListLook`, two unless chosen): two –
 * subject and words under the sender; one – a table, sender, subject and words in columns.
 */
export function MailInbox({
  view,
  headSlot,
}: {
  view: MailViewState;
  /** Over the list's scroller: where the column names stand still (`MailBody`). */
  headSlot?: HTMLElement | null | undefined;
}) {
  const ui = useSender();
  const noMailbox = useNoMailboxMessage(
    'Trag dein Postfach ein – Gmail, Outlook, iCloud oder jeden anderen Mail-Server. Mails von Kollegen landen dann im Chat mit ihnen, alle anderen hier.',
  );
  const [look] = useMailListLook();
  const queryClient = useQueryClient();
  const { account, folder } = view;
  // One mailbox's, or every one's („Alle“) – what the list, its search and its end ask for.
  const scope = view.all ? ALL_MAILBOXES : (account?.id ?? '');
  // Scrolled down to its end: more of the newest – from the start again in another folder.
  const listKey = `${scope}|${folder}`;
  const [longer, setLonger] = useState({ key: listKey, limit: MAIL_LISTED });
  const limit = longer.key === listKey ? longer.limit : MAIL_LISTED;
  // „Datum“ clicked (one line, `ListHeader`): the oldest first – the server's, over the folder.
  const [turn, setTurn] = useStoredChoice<MailTurn>('slider.mail.sort-turn', MAIL_TURNS, 'as-is');
  const oldestFirst = look.lines === 1 && turn === 'reversed';
  const threads = useMailFolder(ui.workspace.id, scope, folder, limit, oldestFirst);
  // Searched (the toolbar's field): what the words find in this mailbox (in „Alle“ in every one),
  // whatever its folder – in what the mails say too.
  const query = useDebounced(view.query.trim(), 150);
  const found = useMailSearch(ui.workspace.id, query, {
    accountId: scope,
    inText: true,
    enabled: scope !== '',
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
    !!query &&
    onServer.isPending &&
    onServer.variables?.query === query &&
    onServer.variables.accountId === accountId;
  const searchingLine = searchingServer && (
    <p className="py-3 text-center text-xs text-fg-subtle">Ältere Mails werden durchsucht …</p>
  );
  const spam = useMailSpam(ui.workspace.id);
  const read = useReadMailThread(ui.workspace.id);
  const unreadAgain = useUnreadMailThread(ui.workspace.id);
  const remove = useDeleteMailThreads(ui.workspace.id);
  const pinAction = usePinAction(ui.workspace.id, ui.notify);
  const ruleActions = useMailRuleActions(ui.workspace.id, ui.notify);
  const [deleting, setDeleting] = useState<readonly MailThreadSummary[] | null>(null);
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // „Ungelesen“: a mail read while the filter is on (opened, stepped past) stays in the list
  // until the filter, folder or mailbox changes – rows don't jump away under the pointer.
  const filterKey = `${scope}|${folder}|${view.unread}|${query}`;
  const unreadNow = view.unread
    ? (listed ?? []).filter((each) => each.unread > 0).map((each) => each.id)
    : [];
  const [kept, setKept] = useState({ key: filterKey, ids: new Set(unreadNow) });
  if (kept.key !== filterKey) setKept({ key: filterKey, ids: new Set(unreadNow) });
  else if (unreadNow.some((id) => !kept.ids.has(id)))
    setKept({ key: filterKey, ids: new Set([...kept.ids, ...unreadNow]) });
  const isSpam = folder === 'spam';
  // Marked spam or not, it moves at once (the server's list follows). In the Posteingang, one with
  // colleagues only on it stands among the chats, as a group.
  const byDate = {
    on: true,
    reversed: oldestFirst,
    onSort: () => setTurn(turn === 'as-is' ? 'reversed' : 'as-is'),
  };
  const shown = pinnedFirst(
    byDateOf(
      (listed ?? []).filter(
        (each) =>
          // Found: wherever it lies, spam too.
          (query
            ? true
            : isSpam
              ? each.spam
              : !each.spam && (folder !== 'inbox' || mailThreadKind(each.people) === 'mail')) &&
          (!view.unread || each.unread > 0 || kept.ids.has(each.id)),
      ),
      oldestFirst,
    ),
  );
  const pickedOf = (ids: readonly string[]) => shown.filter((each) => ids.includes(each.id));
  // Picked as files are, in Cloud and in Sender – a box, ⌘/Shift-click, ⌘A –, then read, new again or
  // deleted together.
  const selection = usePagePicks({
    ids: shown.map((each) => each.id),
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
              icon: 'mail',
              onSelect: () => {
                for (const each of unreadOnes) read.mutate(each.id, { onError: fail });
              },
            }
          : {
              label: 'Als ungelesen markieren',
              icon: 'markEmailUnread',
              onSelect: () => {
                for (const each of picked) unreadAgain.mutate(each.id, { onError: fail });
              },
            },
        { label: 'Löschen', icon: 'delete', tone: 'danger', onSelect: () => setDeleting(picked) },
      ];
    },
    remove: (ids) => {
      const picked = pickedOf(ids);
      return picked.length > 0 ? () => setDeleting(picked) : undefined;
    },
  });
  // As Mail: the open one is the one picked – stepped to by j/k, or opened from elsewhere.
  const navigate = useNavigate();
  const openId = view.threadId;
  const pickOne = selection?.pickOne;
  const pickedCount = selection?.selected.size ?? 0;
  useEffect(() => {
    if (openId && pickOne && pickedCount <= 1) pickOne(openId);
    // Only when another one opens: a pick of several stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  if (!view.accounts) return null;
  if (!scope) {
    return (
      // In the middle in Sender; on a Cloud page at the height of every empty list there.
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon="mail"
          title="Noch kein Postfach"
          message={noMailbox}
          action={
            <LinkButton href={ui.newMailboxPath} size="lg">
              <Icon name="add" data-icon="inline-start" />
              Postfach hinzufügen
            </LinkButton>
          }
        />
      </div>
    );
  }
  if (!listed) return null;
  const folderName = view.folders.find((each) => each.key === folder)?.name ?? 'Posteingang';
  if (shown.length === 0) {
    if (searchingServer) return searchingLine;
    return (
      <div className="m-auto in-data-empty-frame:my-0">
        <Empty
          icon={query ? 'search' : 'mail'}
          title={
            query
              ? 'Nichts gefunden'
              : view.unread
                ? 'Alles gelesen'
                : isSpam
                  ? 'Kein Spam'
                  : 'Keine Mails'
          }
          message={
            query
              ? `Keine${view.unread ? ' ungelesene' : ''} Mail ${account ? `in „${view.labels.get(account.id) ?? account.address}“` : 'in deinen Postfächern'} sagt „${query}“ – weder im Betreff noch im Text, bei keinem Namen und keiner Adresse.`
              : view.unread
                ? `In „${folderName}“ ist keine Mail ungelesen.`
                : isSpam
                  ? 'Was nach Spam oder Phishing aussieht, legt die KI hierher.'
                  : folder === 'inbox'
                    ? 'Neue Mails kommen jede Minute.'
                    : `In „${folderName}“ liegt keine Mail.`
          }
        />
      </div>
    );
  }
  // Opened beside the list – stepping from one open mail to the next, back still leads to the list.
  const open = (id: string) => void navigate(view.threadHref(id), { replace: !!view.threadId });
  const ids = shown.map((each) => each.id);
  // As the Finder and Mail: a click picks – one alone opens beside –, ⌘/⇧ pick more, a double
  // click or Enter opens. Outside a page that picks, a click opens.
  const listProps = {
    ...(selection && {
      ...gridSelectionProps(selection, ids),
      onSelectionChange: (keys: Parameters<NonNullable<typeof selection>['select']>[0]) => {
        const picked = keys === 'all' ? ids : [...keys].map(String);
        // Esc on the open one: the list's Esc lets go of it and closes it, as one Esc did before.
        if (picked.length === 0 && view.threadId && selection.selected.has(view.threadId))
          void navigate(view.closeHref);
        selection.select(keys, ids);
        if (picked.length === 1 && picked[0] && picked[0] !== view.threadId) open(picked[0]);
      },
    }),
    onAction: (key: unknown) => open(String(key)),
    // j/k step through the mails (`useMailKeys`): no jumping to a sender by its first letter.
    disallowTypeAhead: true,
  };
  // One line: the columns' names – over the scroller where it has a place for them, so they
  // stay as the rows scroll.
  const columnNames = look.lines === 1 && shown.length > 0 && (
    // Over the rows' columns, as wide as they are: the sender's with its picture, then theirs.
    <ListHeader className="flex gap-3">
      <span className="flex min-w-0 flex-1">
        <ColumnLabel label="Absender" className={SENDER_HEAD} />
        <span className={ONE_LINE.rest}>
          <ColumnLabel label="Betreff" className={ONE_LINE.subject} />
          <span className={ONE_LINE.rest}>
            <ColumnLabel label="Inhalt" className={ONE_LINE.words} />
          </span>
        </span>
      </span>
      <span className="flex shrink-0 gap-2">
        <ColumnLabel label="Datum" sort={byDate} className={ONE_LINE.time} />
        <span aria-hidden className="w-7" />
      </span>
    </ListHeader>
  );
  return (
    <>
      {columnNames && (headSlot ? createPortal(columnNames, headSlot) : columnNames)}
      {/* `data-mail-list`: its rows flip on a switch of mailbox (`styles/index.css`). */}
      <GridList
        {...listProps}
        // As a page's rows (`pageRowClass`, `pageRowsClass`): the picked look at the page's edge,
        // its 12px inset inside; 2px apart, so each row of a mail stands level with one of the
        // side bar's.
        className="flex w-full flex-col gap-0.5"
        aria-label={query ? 'Treffer' : folderName}
        data-mail-list
      >
        {shown.map((thread) => {
          const group = mailThreadKind(thread.people) === 'group';
          const unread = thread.unread > 0;
          const name = group ? mailGroupName(thread) : mailName(thread.person);
          const isOpen = thread.id === view.threadId;
          const picked = selection?.selected.has(thread.id) ?? false;
          // Who it is with, as the conversation knows them: a colleague's id, signed or not.
          const on = thread.people.find((each) => each.address === thread.person.address);
          // Unread: all its words in `fg` (the user, 2026-12-17) – read, a step back each. The
          // subject bold and the name medium either way.
          const subjectClass = cn('font-semibold', unread && 'text-fg');
          const snippetClass = unread ? 'text-fg' : '';
          const marks =
            thread.pinnedAt || spamMarkOf(thread) ? (
              <>
                {thread.pinnedAt && <PinnedMark />}
                <SpamMark thread={thread} />
              </>
            ) : undefined;
          // The same in its „…“ menu and at the pointer: pin it first, as a presentation's.
          const actions: MenuAction[] = [
            pinAction('mail', thread.id, thread.pinnedAt),
            // As a mail program: read or new again, its row bold at once.
            unread
              ? {
                  label: 'Als gelesen markieren',
                  icon: 'mail',
                  onSelect: () => read.mutate(thread.id, { onError: fail }),
                }
              : {
                  label: 'Als ungelesen markieren',
                  icon: 'markEmailUnread',
                  onSelect: () => unreadAgain.mutate(thread.id, { onError: fail }),
                },
            ...spamActions(thread, (isSpam, toast) =>
              spam.mutate(
                { threadId: thread.id, spam: isSpam },
                { onSuccess: () => ui.notify(toast), onError: fail },
              ),
            ),
            // A rule for its sender – a group's only from the open mail, where its sender shows.
            ...(group ? [] : ruleActions(thread.id, thread.ruleSender, thread.spam)),
            {
              label: 'Löschen',
              icon: 'delete',
              tone: 'danger',
              onSelect: () => setDeleting([thread]),
            },
          ];
          return (
            <MailItem
              key={thread.id}
              id={thread.id}
              textValue={name}
              menuLabel={`Aktionen für „${name}“`}
              actions={actions}
              several={picked && (selection?.selected.size ?? 0) > 1}
              onSelectionMenu={selection?.onSelectionMenu}
              onFetch={() => prefetchMailThread(queryClient, ui.workspace.id, thread.id)}
              // The open one: a list's picked row (`surface-2`); picked alone, lit as a file.
              className={cn(
                'relative flex rounded-control data-focus-visible:ring-2 data-focus-visible:ring-focus data-focus-visible:ring-inset',
                isOpen && 'bg-surface-2',
                picked &&
                  ((selection?.selected.size ?? 0) === 1 ? highlightedRowClass : selectedRowClass),
              )}
            >
              <Item
                size="sm"
                className={cn(
                  'flex-nowrap',
                  cn(
                    // The picture as near the edge as a mark in the side bar, the menu as near the
                    // other (the user, 2026-12-17).
                    'pr-1! pl-1.5!',
                    // Several lines: avatar, time and menu stand in the first, by the name.
                    LINE_HEIGHTS[look.lines],
                    look.lines === 1 && ONE_LINE.row,
                  ),
                )}
              >
                <ItemMedia>
                  {/* 24px as every row's mark (an area's, an agent's, a person's – `SIDEBAR_MARK`), its
                     corners a quarter of it (`markRadius`) – in the middle of the first row, however
                     many a mail takes; a group's sign in the same 24px, so names stand in one line.
                     Read: the picture faded (the user, 2026-12-17) – only the unread ones stand out. */}
                  <span className={cn(rowMarkClass, !unread && 'opacity-50')}>
                    {group ? (
                      <Icon name="groups" size={20} className="text-fg-muted" />
                    ) : (
                      <MailAvatar
                        person={{ ...thread.person, userId: on?.userId }}
                        vouched={!!on?.vouched}
                        size={24}
                      />
                    )}
                  </span>
                </ItemMedia>
                <ItemContent className="min-w-0 gap-0">
                  <ItemTitle
                    className={cn('max-w-full min-w-0', !unread && 'text-muted-foreground')}
                  >
                    <span className="truncate">
                      {/* In one line sender, subject and words each in their column (`ONE_LINE`). */}
                      <span className={cn(look.lines === 1 && 'flex min-w-0')}>
                        <span
                          className={cn(
                            look.lines === 1 && cn('flex items-center gap-2', ONE_LINE.sender),
                          )}
                        >
                          <span
                            className={cn(
                              look.lines === 1
                                ? 'min-w-0 truncate'
                                : 'inline-block h-[29px] max-w-full truncate align-top leading-9',
                            )}
                          >
                            {name}
                          </span>
                          {/* In one line its marks in its own column, after the name. */}
                          {look.lines === 1 && marks}
                        </span>
                        {look.lines === 1 && (
                          <span className={ONE_LINE.rest}>
                            <span
                              className={cn(
                                'text-body',
                                ONE_LINE.subject,
                                subjectClass,
                                !unread && 'text-fg-subtle',
                              )}
                            >
                              {group ? '' : thread.subject}
                            </span>
                            <span className={ONE_LINE.rest}>
                              <span
                                className={cn(
                                  'text-body font-normal',
                                  ONE_LINE.words,
                                  unread ? snippetClass : 'text-fg-subtle',
                                )}
                              >
                                {thread.snippet}
                              </span>
                            </span>
                          </span>
                        )}
                      </span>
                    </span>
                    {look.lines === 1 ? undefined : marks}
                  </ItemTitle>
                  {look.lines !== 1 && (
                    <ItemDescription
                      className="line-clamp-none truncate"
                      title={`${thread.subject}\n${thread.snippet}`}
                    >
                      <>
                        {/* Rows 36px, 2px apart: the name in the first's middle (18px), the words'
                        first line in the second's (56px), the subject between them (37px) and a
                        little bigger – 13px over the words' 12px. The name's box ends at 29px (its
                        line 36px high, so its middle stays): the subject's 16px line comes right
                        under it, nothing pulled up and cut. A group's subject is its name. */}
                        {!group && (
                          <span className={cn('block truncate text-body leading-4', subjectClass)}>
                            {thread.subject}
                          </span>
                        )}
                        <span
                          className={cn(
                            // `line-clamp-*` is its display: no `block` beside it.
                            'leading-4 whitespace-normal',
                            group ? 'mt-[19px]' : 'mt-[3px]',
                            WORD_LINES[look.lines],
                            snippetClass,
                          )}
                        >
                          {thread.snippet}
                        </span>
                      </>
                    </ItemDescription>
                  )}
                </ItemContent>
                <ItemActions>
                  <span
                    {...itemControlProps}
                    className={cn(
                      'relative flex h-9 items-center gap-2',
                      look.lines === 1 && ONE_LINE.end,
                    )}
                  >
                    <span
                      className={cn(
                        'text-xs whitespace-nowrap',
                        look.lines === 1 && ONE_LINE.time,
                        unread ? 'font-medium text-fg' : 'text-fg-subtle',
                      )}
                    >
                      {look.lines === 1
                        ? dateTimeOf(thread.updatedAt)
                        : formatRelativeTime(thread.updatedAt)}
                    </span>
                    {/* No count to see (the user, 2026-12-17): its words in `fg` say it's unread;
                      said only to screen readers. */}
                    <span className="sr-only">
                      <Unread count={thread.unread} />
                    </span>
                    <ActionMenu
                      label={`Aktionen für „${name}“`}
                      actions={actions}
                      triggerSize="icon-sm"
                    />
                  </span>
                </ItemActions>
              </Item>
            </MailItem>
          );
        })}
      </GridList>
      {searchingLine}
      {!query && (
        <ListEnd
          key={listKey}
          accountId={scope}
          folder={folder}
          count={threads.data?.length ?? 0}
          limit={limit}
          waiting={threads.isFetching || threads.isPlaceholderData}
          // „Ungelesen“: the unread among the newest – never the whole mailbox to find some.
          grows={!view.unread}
          onLonger={() => setLonger({ key: listKey, limit: limit + MAIL_LISTED })}
        />
      )}
      {deleting && deleting.length > 0 && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={deleting.length === 1 ? 'Mail löschen?' : `${deleting.length} Mails löschen?`}
          description={
            deleting.length === 1
              ? 'Sie verschwindet hier. Im Postfach auf dem Mail-Server bleibt sie.'
              : 'Sie verschwinden hier. Im Postfach auf dem Mail-Server bleiben sie.'
          }
          confirmLabel="Löschen"
          confirmIcon="delete"
          onConfirm={() => {
            const gone = deleting;
            setDeleting(null);
            remove
              .mutateAsync(gone.map((each) => each.id))
              .then(
                () =>
                  ui.notify(gone.length === 1 ? 'Mail gelöscht' : `${gone.length} Mails gelöscht`),
                fail,
              );
          }}
        />
      )}
    </>
  );
}
