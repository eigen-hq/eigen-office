import { useCallback, useState, useSyncExternalStore } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  ALL_MAILBOXES,
  allMailboxFolders,
  MAIL_OUTBOX,
  mailboxLabels,
  type MailAccount,
  type MailFolder,
} from '@slider/shared';
import { useMailAccounts, useMailFolder } from '@/lib/api';
import { createStoredStore } from '@/lib/storage';
import { useMediaQuery } from '@/hooks/use-media-query';
import { INBOX, mailViewOf, mailViewSearch, NEW_MAIL } from '../lib/mail';
import { useSender } from './useSender';

/**
 * From this width an opened mail stands beside the list; below, it takes the page (with back):
 * beside, it has 30 % of the window, at least 300px (the user, 2026-12-20).
 */
const SPLIT_QUERY = '(min-width: 1000px)';

/** Where `#hinzufuegen` points on the Postfächer page: its „Postfach hinzufügen“ form. */
export const ADD_MAILBOX_HASH = '#hinzufuegen';

export interface MailViewState {
  /** `undefined` while loading. */
  accounts: MailAccount[] | undefined;
  /** The open mailbox – `null` in „Alle“ and without any. */
  account: MailAccount | null;
  /** „Alle“: every mailbox at once (from two on, the default) – their special folders. */
  all: boolean;
  labels: Map<string, string>;
  folders: MailFolder[];
  folder: string;
  /** Only the unread ones – one switch for every mailbox and folder, remembered in this browser. */
  unread: boolean;
  /** Only mails of this label (the toolbar's filter, `mail-labels`), kept in this browser – `null`: all. */
  /** The labels picked in „Filter“ – several at once; none: every mail. */
  kinds: readonly string[];
  setKinds: (kinds: readonly string[]) => void;
  /** One's own replies in the Posteingang („Filter“, the user, 2026-12-20): shown or not. */
  own: boolean;
  setOwn: (own: boolean) => void;
  /**
   * The page's search, as typed: while it holds words the list is what they find in the open
   * mailbox, every folder. Kept while a mail opens and closes; gone with the page.
   */
  query: string;
  setQuery: (query: string) => void;
  threadId: string | undefined;
  /** Which mail of it was opened (`?mail=`, a row per mail): open, the others closed. */
  mailId: string | undefined;
  /** Wide enough for the list and an opened mail side by side. */
  wide: boolean;
  /** The list's address for a mailbox or „Alle“ (`ALL_MAILBOXES`), and folder; the open mail closes. */
  listHref: (accountId: string, folder?: string) => string;
  /** An opened mail's address – the list beside it keeps its mailbox and folder. */
  threadHref: (threadId: string, mailId?: string) => string;
  /** The list as it is, without the open mail. */
  closeHref: string;
  setFolder: (folder: string) => void;
  setUnread: (unread: boolean) => void;
  /** The open mail's reply drafted beside it (R, „Antworten“): „Neue Mail“ is then „Senden“. */
  replying: boolean;
  setReplying: (replying: boolean) => void;
}

/** „Ungelesen“ on or off: for every mailbox and folder, kept through a switch and the next visit. */
const unreadStore = createStoredStore<boolean>({
  key: 'slider.mail.unread',
  parse: (value) => value === true,
  fallback: false,
});

/** The label filter (`MailLabelFilter`): kept through a switch of tab or mailbox and the next visit. */
const KIND = /^[a-z]{2,20}$/;
const kindStore = createStoredStore<readonly string[]>({
  key: 'slider.mail.label',
  // Several (the user, 2026-12-20); one kept from before as one.
  parse: (value) =>
    Array.isArray(value)
      ? value.filter((each): each is string => typeof each === 'string' && KIND.test(each))
      : typeof value === 'string' && KIND.test(value)
        ? [value]
        : [],
  fallback: [],
});

/** One's own replies in the Posteingang (`MailLabelFilter`): on unless switched off, kept. */
const ownStore = createStoredStore<boolean>({
  key: 'slider.mail.own',
  parse: (value) => value !== false,
  fallback: true,
});

/**
 * Which mailbox and folder the mail page shows (`?postfach=&ordner=`, see `mailViewOf`) and the
 * mail open beside it (`…/mail/:threadId`). Without a mailbox named: „Alle“ from two mailboxes on
 * (as the left-most of a page's views), else the one – so a mail opened in „Alle“ stays there.
 */
export function useMailView(): MailViewState {
  const ui = useSender();
  const navigate = useNavigate();
  const { threadId } = useParams();
  const [params] = useSearchParams();
  const wide = useMediaQuery(SPLIT_QUERY);
  const accounts = useMailAccounts(ui.workspace.id).data;
  const asked = mailViewOf(params);
  const withAll = (accounts?.length ?? 0) > 1;
  const fallback = withAll ? ALL_MAILBOXES : (accounts?.[0]?.id ?? '');
  const named =
    (asked.accountId === ALL_MAILBOXES && withAll) ||
    accounts?.some((each) => each.id === asked.accountId);
  const current = named && asked.accountId ? asked.accountId : fallback;
  const all = current === ALL_MAILBOXES;
  const account = all ? null : (accounts?.find((each) => each.id === current) ?? null);
  const kept = all ? allMailboxFolders(accounts ?? []) : (account?.folders ?? []);
  // „Postausgang“ while anything written here has not gone: after the special folders.
  const outbox = useMailFolder(ui.workspace.id, current, MAIL_OUTBOX).data ?? [];
  const folders =
    outbox.length > 0
      ? [
          ...kept.filter((each) => each.role),
          { key: MAIL_OUTBOX, name: 'Postausgang', role: null },
          ...kept.filter((each) => !each.role),
        ]
      : kept;
  // A folder that is not (any more, as „Übersicht“'s `uebersicht`): the Posteingang.
  const folder = folders.some((each) => each.key === asked.folder) ? asked.folder : INBOX;
  const unread = useSyncExternalStore(unreadStore.subscribe, unreadStore.getSnapshot);
  const kinds = useSyncExternalStore(kindStore.subscribe, kindStore.getSnapshot);
  const own = useSyncExternalStore(ownStore.subscribe, ownStore.getSnapshot);
  const [query, setQuery] = useState('');
  // By its mail: another one opened starts without (`MailThreadView` opens it again where a draft
  // has words).
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const setReplying = useCallback(
    (on: boolean) => setReplyingTo(on && threadId ? threadId : null),
    [threadId],
  );
  const searchOf = (accountId: string, key: string) =>
    mailViewSearch({ accountId, folder: key }, accountId === fallback);
  const search = current ? searchOf(current, folder) : '';
  const listHref = (accountId: string, key = INBOX) => `${ui.mailPath}${searchOf(accountId, key)}`;
  return {
    accounts,
    account,
    all,
    labels: mailboxLabels(accounts ?? []),
    folders,
    folder,
    unread,
    kinds,
    setKinds: kindStore.set,
    own,
    setOwn: ownStore.set,
    query,
    setQuery,
    threadId,
    mailId: threadId ? (params.get('mail') ?? undefined) : undefined,
    wide,
    listHref,
    threadHref: (id, mail) =>
      `${ui.mailThreadPath(id)}${search}${mail ? `${search ? '&' : '?'}mail=${encodeURIComponent(mail)}` : ''}`,
    closeHref: `${ui.mailPath}${search}`,
    setFolder: (key) => {
      if (current) void navigate(listHref(current, key), { replace: true });
    },
    // The open mail stays open: only the list beside it changes.
    setUnread: unreadStore.set,
    replying: !!threadId && replyingTo === threadId,
    setReplying,
  };
}

/** What the conversation route hears from the list around it: it stands in the pane beside. */
export interface MailOutlet {
  split: boolean;
  /** The open mail's reply drafted in a column of its own (R, „Antworten“). */
  replying: boolean;
  setReplying: (replying: boolean) => void;
  /** Room for the draft beside the mail; without, the draft takes the mail's place. */
  beside: boolean;
  /**
   * The draft dragged wider by `delta` px (narrower: less than 0): the list gives it first, the
   * mail moving along as it is – only the list at its least, the mail narrows (the user, 2026-12-20).
   */
  shiftList?: (delta: number) => void;
  /** The widest the draft may be: the list at its least, the mail at its least. */
  draftMax?: () => number;
}

/** Whether the opened mail stands beside the list (the pane gives its height) or as the page. */
export const useMailSplit = () => useOutletContext<MailOutlet | undefined>()?.split ?? false;

/** Beside the list: its pane; as the page: none. */
export const useMailPane = () => useOutletContext<MailOutlet | undefined>();

/** A conversation open – not the new mail's form. */
export const isMailThreadOpen = (threadId: string | undefined) =>
  !!threadId && threadId !== NEW_MAIL;
