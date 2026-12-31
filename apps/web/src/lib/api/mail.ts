import type {
  CalendarConnection,
  MailboxCover,
  MailboxCovers,
  LinkedMailAccount,
  MailAccount,
  MailAccountInput,
  MailMessage,
  MailPerson,
  MailPrepared,
  MailRule,
  MailRuleAdded,
  MailSignature,
  MailAutoAction,
  MailAutoRule,
  MailContact,
  MailSync,
  MailThread,
  MailThreadSummary,
  MailUpload,
} from '@slider/shared';
import {
  ALL_MAILBOXES,
  MAIL_AUTO_FIRST_REPLY,
  MAIL_OUTBOX,
  markupMailText,
  withSignature,
} from '@slider/shared';
import { useCallback, useSyncExternalStore } from 'react';
import {
  keepPreviousData,
  notifyManager,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api, ApiError, apiRequest, uploadWithProgress } from '../api-client';
import {
  coverFileOf,
  keepCover,
  sendCoverSet,
  shownCover,
  type CoverInput,
  type CoverSet,
} from './cloud';
import { notAttached } from './attachments';
import { showToast } from '../toast';
import type { Unsent } from '../kept-unsent';
import { unsentItems } from './unsent-items';
import {
  discardUnsent,
  goneIsDone,
  heldList,
  isWithdrawn,
  keepUnsentFile,
  sendUnsentAgain,
  unsentChange,
  unsentFile,
  unsentKind,
  useUnsent,
  waitingUnsent,
  takeBackUnsent,
  withdrawUnsent,
} from './unsent';
import { said, t } from '@/lib/i18n';

/*
 * Mail: one's mailboxes in a workspace and their conversations. Kept under the chats'
 * keys, so its live stream (`{ type: 'mail' }`) and its way back after a gap fetch them anew.
 */

/** Without the stream, the list asks again this often. */
const THREADS_MS = 60_000;

export const mailKeys = {
  all: (workspaceId: string) => ['chat', workspaceId, 'mail'] as const,
  accounts: (workspaceId: string) => ['chat', workspaceId, 'mail', 'accounts'] as const,
  /** One's signatures (Einstellungen › Signaturen) – under `all`: a mailbox's change tells it. */
  signatures: (workspaceId: string) => ['chat', workspaceId, 'mail', 'signatures'] as const,
  /** Its mailboxes' rules (Einstellungen › Automatisch) – under `all`, as the signatures. */
  autoRules: (workspaceId: string) => ['chat', workspaceId, 'mail', 'auto-rules'] as const,
  covers: (workspaceId: string) => ['chat', workspaceId, 'mail', 'covers'] as const,
  threads: (workspaceId: string) => ['chat', workspaceId, 'mail', 'threads'] as const,
  /** One mailbox's folder – under `threads`, so whatever tells the list tells these too. */
  folder: (workspaceId: string, accountId: string, folder: string) =>
    ['chat', workspaceId, 'mail', 'threads', accountId, folder] as const,
  /** What a search finds (in one mailbox, or all) – under `threads`, told as the list is. */
  search: (workspaceId: string, query: string, accountId: string) =>
    ['chat', workspaceId, 'mail', 'threads', 'search', accountId, query] as const,
  /** Every conversation read so far – over `thread`. */
  openThreads: (workspaceId: string) => ['chat', workspaceId, 'mail', 'thread'] as const,
  thread: (workspaceId: string, threadId: string) =>
    ['chat', workspaceId, 'mail', 'thread', threadId] as const,
  /** How many mails lie in the Posteingang (or „Archiv“) – under `threads`, told as the list is. */
  inboxCount: (workspaceId: string, accountId: string, folder: 'inbox' | 'archive' = 'inbox') =>
    ['chat', workspaceId, 'mail', 'threads', 'inbox-count', accountId, folder] as const,
  /** Whom one wrote with, offered as an address is typed. */
  addresses: (workspaceId: string) => ['chat', workspaceId, 'mail', 'addresses'] as const,
  /** What an agent got ready for „Neues Postfach“ (`prepare_mailbox`). */
  prepared: (workspaceId: string) => ['chat', workspaceId, 'mail', 'prepared'] as const,
  /** One's own rules for senders (blocked, trusted). */
  rules: (workspaceId: string) => ['chat', workspaceId, 'mail', 'rules'] as const,
  /** One's own contacts (people outside, „Als Kontakt speichern“). */
  contacts: (workspaceId: string) => ['chat', workspaceId, 'mail', 'contacts'] as const,
};

/** What the live stream says changed: the list, and the conversation named (all when none). */
export function mailChanged(
  queryClient: QueryClient,
  workspaceId: string,
  threadId: string | null,
) {
  void queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) });
  void queryClient.invalidateQueries({ queryKey: mailKeys.accounts(workspaceId) });
  void queryClient.invalidateQueries({
    queryKey: threadId ? mailKeys.thread(workspaceId, threadId) : mailKeys.all(workspaceId),
  });
}

/** `&account=` for one mailbox; none for every one (`''`, „Alle“'s `ALL_MAILBOXES`). */
const accountParam = (accountId: string) =>
  accountId && accountId !== ALL_MAILBOXES ? `&account=${encodeURIComponent(accountId)}` : '';

export const useMailAccounts = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.accounts(workspaceId),
    queryFn: async () => {
      const accounts = await api.get<MailAccount[]>(`/workspaces/${workspaceId}/mail/accounts`);
      // The folders Slider names itself, and why a mailbox does not answer, in the language chosen.
      return accounts.map((account) => ({
        ...account,
        error: account.error && said(account.error),
        folders: account.folders.map((one) => (one.role ? { ...one, name: said(one.name) } : one)),
      }));
    },
    enabled: workspaceId !== '',
  });

/** The cell keeps people's mailboxes and one has none there yet (an admin makes it). */
export const useCellMailboxMissing = () =>
  useQuery({
    queryKey: ['chat', 'mail', 'cell-mailbox'] as const,
    queryFn: () => api.get<{ missing: boolean }>('/mail/cell-mailbox'),
    select: (data) => data.missing,
  });

/** The mailbox an agent got ready for the form, while it waits (`null`: none). */
export const useMailPrepared = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.prepared(workspaceId),
    queryFn: () => api.get<MailPrepared | null>(`/workspaces/${workspaceId}/mail/prepared`),
  });

export const useMailThreads = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.threads(workspaceId),
    queryFn: () => api.get<MailThreadSummary[]>(`/workspaces/${workspaceId}/mail/threads`),
    refetchInterval: THREADS_MS,
  });

/**
 * How many mails lie in one mailbox's Posteingang, or every one's (`ALL_MAILBOXES`); with
 * `archive`, in its „Archiv“. `unread`: how many of them are.
 */
export const useMailInboxCount = (
  workspaceId: string,
  accountId: string,
  folder: 'inbox' | 'archive' = 'inbox',
) =>
  useQuery({
    queryKey: mailKeys.inboxCount(workspaceId, accountId, folder),
    queryFn: () => {
      const asked = new URLSearchParams();
      if (accountId !== ALL_MAILBOXES) asked.set('account', accountId);
      if (folder === 'archive') asked.set('folder', 'archive');
      return api.get<{ count: number; unread: number }>(
        `/workspaces/${workspaceId}/mail/inbox-count?${asked.toString()}`,
      );
    },
    enabled: accountId !== '',
    refetchInterval: THREADS_MS,
  });

/**
 * The mails that hold every word – in any folder, of one mailbox or all (`accountId`): subject,
 * names and addresses, what they say too; the newest 200. Nothing asked while the query is empty.
 */
export const useMailSearch = (
  workspaceId: string,
  query: string,
  { accountId, enabled }: { accountId: string; enabled: boolean },
) =>
  useQuery({
    queryKey: mailKeys.search(workspaceId, query, accountId),
    queryFn: () =>
      api.get<MailThreadSummary[]>(
        `/workspaces/${workspaceId}/mail/threads?q=${encodeURIComponent(query)}${accountParam(accountId)}&in=all&rows=mail`,
      ),
    enabled: enabled && query !== '',
    placeholderData: keepPreviousData,
  });

/**
 * A search settled: what it finds on the server below what was ever read (older mails), fetched
 * there – its list asked again once they are here.
 */
export const useMailSearchOnServer = (workspaceId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    // Nobody asked for it by hand: without a connection it waits for one.
    networkMode: 'online',
    mutationFn: ({ query, accountId }: { query: string; accountId: string }) =>
      api.post<void>(
        `/workspaces/${workspaceId}/mail/search?q=${encodeURIComponent(query)}${accountParam(accountId)}&in=all`,
      ),
    onSuccess: (_none, { query, accountId }) =>
      queryClient.invalidateQueries({ queryKey: mailKeys.search(workspaceId, query, accountId) }),
  });
};

/**
 * Column heads typed into, settled: what the open folder holds of them on the server below what
 * was ever read (each column in its fields there), fetched – the folder's lists asked again.
 */
export const useMailColumnsOnServer = (workspaceId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    // As `useMailSearchOnServer`.
    networkMode: 'online',
    mutationFn: ({
      accountId,
      folder,
      columns,
    }: {
      accountId: string;
      folder: string;
      columns: MailColumns;
    }) =>
      api.post<void>(
        `/workspaces/${workspaceId}/mail/search?folder=${encodeURIComponent(folder)}${accountParam(accountId)}${columnParams(columns)}`,
      ),
    onSuccess: (_none, { accountId, folder }) =>
      queryClient.invalidateQueries({
        queryKey: mailKeys.folder(workspaceId, accountId, folder),
      }),
  });
};

/** As many conversations as a list shows at first – scrolled down, this many more each time. */
export const MAIL_LISTED = 200;
/** The longest a list gets (the server's `MAX_LISTED`). */
export const MAIL_LISTED_MAX = 5000;

/** What Post's column heads were typed into: whom it is with, its subject, what it says. */
interface MailColumns {
  person: string;
  subject: string;
  text: string;
  /** „Anhang“: in its files' names. */
  file: string;
}

export const NO_MAIL_COLUMNS: MailColumns = { person: '', subject: '', text: '', file: '' };

const searchesColumns = (columns: MailColumns) =>
  columns.person !== '' || columns.subject !== '' || columns.text !== '' || columns.file !== '';

/** The column heads' words as the server takes them (`&from=&subject=&text=`). */
const columnParams = (columns: MailColumns) =>
  (
    [
      ['from', columns.person],
      ['subject', columns.subject],
      ['text', columns.text],
      ['file', columns.file],
    ] as const
  )
    .filter(([, value]) => value !== '')
    .map(([name, value]) => `&${name}=${encodeURIComponent(value)}`)
    .join('');

/**
 * What lies in one folder of one mailbox (a conversation shows where one of its mails lies) – the
 * newest `limit`; more than at first under a key of its own beneath the folder's. Column heads
 * typed into: those of the folder that hold their words (the server's search).
 */
const folderQuery = (
  workspaceId: string,
  accountId: string,
  folder: string,
  limit = MAIL_LISTED,
  oldestFirst = false,
  columns: MailColumns = NO_MAIL_COLUMNS,
) => ({
  // The oldest first (Post's „Datum“ clicked): from the server so, under a key of its own.
  queryKey: [
    ...mailKeys.folder(workspaceId, accountId, folder),
    ...(limit > MAIL_LISTED ? [limit] : []),
    ...(oldestFirst ? ['oldest'] : []),
    ...(searchesColumns(columns)
      ? ['columns', columns.person, columns.subject, columns.text, columns.file]
      : []),
  ],
  queryFn: async () =>
    withWaitingRows(
      await api.get<MailThreadSummary[]>(
        // A row per mail (the user, 2026-12-20): each its own, opened at that mail.
        `/workspaces/${workspaceId}/mail/threads?rows=mail&folder=${encodeURIComponent(folder)}${accountParam(accountId)}${limit > MAIL_LISTED ? `&limit=${limit}` : ''}${oldestFirst ? '&turn=reversed' : ''}${columnParams(columns)}`,
      ),
      workspaceId,
      accountId,
      folder,
    ),
  meta: {
    withWaiting: (list: unknown) =>
      withWaitingRows(list as MailThreadSummary[], workspaceId, accountId, folder),
  },
});

export const useMailFolder = (
  workspaceId: string,
  accountId: string,
  folder: string,
  limit = MAIL_LISTED,
  oldestFirst = false,
  columns: MailColumns = NO_MAIL_COLUMNS,
) =>
  useQuery({
    ...folderQuery(workspaceId, accountId, folder, limit, oldestFirst, columns),
    enabled: accountId !== '',
    // Searched by its columns: asked as they change and as the live stream says, not each round
    // (every ask a search, which the server counts).
    refetchInterval: searchesColumns(columns) ? false : THREADS_MS,
    // Scrolled further: the rows stand while the longer list comes (not another folder's).
    placeholderData: (previous, previousQuery) => {
      const key = mailKeys.folder(workspaceId, accountId, folder);
      return previousQuery?.queryKey.slice(0, key.length).join('\n') === key.join('\n')
        ? previous
        : undefined;
    },
  });

/**
 * The list's end reached with nothing older kept: older mails of the folder from the server – the
 * lists fetched anew once they are here. `more`: still older ones there.
 */
export const useOlderMail = (workspaceId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, folder }: { accountId: string; folder: string }) =>
      api.post<{ more: boolean; failed: boolean }>(
        `/workspaces/${workspaceId}/mail/older?folder=${encodeURIComponent(folder)}${accountParam(accountId)}`,
      ),
    // None older left (a short folder's end, in view at once): nothing to ask anew – had the last
    // ones come, the live stream says so (`mailChanged`).
    onSuccess: ({ more }) =>
      more ? queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) }) : undefined,
  });
};

/** A folder of a mailbox. */
interface MailPlace {
  accountId: string;
  folder: string;
}

/**
 * Fetched ahead (the other folders, the other mailboxes' Posteingang): switched to, their mails
 * stand there at once. The open one first, then one after the other – all at once they held up the
 * list one waits for. Gives back what stops it: those not asked for yet stay unasked.
 */
export function prefetchMailFolders(
  queryClient: QueryClient,
  workspaceId: string,
  open: MailPlace,
  others: readonly MailPlace[],
): () => void {
  let stopped = false;
  void (async () => {
    // The open one's own request, where it is on its way already.
    for (const { accountId, folder } of [open, ...others]) {
      if (stopped) return;
      await queryClient.prefetchQuery({
        ...folderQuery(workspaceId, accountId, folder),
        staleTime: 30_000,
      });
    }
  })();
  return () => {
    stopped = true;
  };
}

const threadQuery = (workspaceId: string, threadId: string) => ({
  queryKey: mailKeys.thread(workspaceId, threadId),
  queryFn: async () =>
    // Begun by a mail still waiting here: the server knows none.
    begunThread(threadId) ??
    withWaitingMails(await api.get<MailThread>(`/mail/threads/${threadId}`)),
  meta: { withWaiting: (thread: unknown) => withWaitingMails(thread as MailThread) },
});

/** One conversation – none asked for while `threadId` is empty. */
export const useMailThread = (workspaceId: string, threadId: string) =>
  useQuery({ ...threadQuery(workspaceId, threadId), enabled: threadId !== '' });

/** Fetched ahead (a row under the pointer): opened, it stands there at once. */
export const prefetchMailThread = (
  queryClient: QueryClient,
  workspaceId: string,
  threadId: string,
) => void queryClient.prefetchQuery({ ...threadQuery(workspaceId, threadId), staleTime: 30_000 });

/** The same, waited for (a row's menu needs the mail itself). */
export const fetchMailThread = (queryClient: QueryClient, workspaceId: string, threadId: string) =>
  queryClient.fetchQuery({ ...threadQuery(workspaceId, threadId), staleTime: 30_000 });

/**
 * Every list of conversations held – all of them, and each folder's. How many lie in a folder
 * (`inboxCount`) stands under the same key and is no list.
 */
export const updateMailLists = (
  queryClient: QueryClient,
  workspaceId: string,
  change: (list: MailThreadSummary[]) => MailThreadSummary[],
) =>
  queryClient.setQueriesData<MailThreadSummary[]>(
    { queryKey: mailKeys.threads(workspaceId) },
    (list) => (Array.isArray(list) ? change(list) : list),
  );

function useMailChange<Input, Output>(workspaceId: string, run: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** Tried with both servers before it is kept – the server says why not. */
export const useAddMailAccount = (workspaceId: string) =>
  useMailChange(workspaceId, (input: MailAccountInput) =>
    api.post<MailAccount>(`/workspaces/${workspaceId}/mail/accounts`, input),
  );

/** One's signatures, as many as one likes; a mailbox has one (`MailAccount.signatureId`). */
export const useMailSignatures = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.signatures(workspaceId),
    queryFn: () => api.get<MailSignature[]>(`/workspaces/${workspaceId}/mail/signatures`),
    enabled: workspaceId !== '',
  });

const patchAccounts = (
  queryClient: QueryClient,
  workspaceId: string,
  next: (account: MailAccount) => MailAccount,
) =>
  queryClient.setQueryData<MailAccount[]>(mailKeys.accounts(workspaceId), (list) =>
    list?.map(next),
  );

const ownThings = ({ workspaceId }: InMail) => `mail-own ${workspaceId}`;

const signatureKinds = unsentItems<InMail, MailSignature>({
  name: 'mail-signature',
  over: ['chat'],
  scope: ownThings,
  keyOf: ({ workspaceId }) => mailKeys.signatures(workspaceId),
  create: ({ workspaceId }, { id, name, text }) =>
    api.post<MailSignature>(`/workspaces/${workspaceId}/mail/signatures`, { id, name, text }),
  change: (id, patch) => api.patch(`/mail/signatures/${id}`, patch),
  remove: (id) => api.delete(`/mail/signatures/${id}`),
  gone: (queryClient, { workspaceId }, id) =>
    void patchAccounts(queryClient, workspaceId, (account) =>
      account.signatureId === id ? { ...account, signatureId: null, signature: null } : account,
    ),
  settle: (queryClient, { workspaceId }) => settleMail(queryClient, { workspaceId }),
});

/** A new one, there at once; its id. */
export function useAddMailSignature(workspaceId: string) {
  const { mutate } = useUnsent(signatureKinds.added, { workspaceId });
  return (input: { name: string; text: string }): string => {
    const id = crypto.randomUUID();
    mutate({ id, ...input, mailboxes: [] });
    return id;
  };
}

/** Renamed or reworded – its words go into every mailbox that has it (the server). */
export const useUpdateMailSignature = (workspaceId: string) =>
  useUnsent(signatureKinds.changed, { workspaceId });

export const useDeleteMailSignature = (workspaceId: string) =>
  useUnsent(signatureKinds.deleted, { workspaceId });

/** One's mailboxes' rules: answer a mail that comes in, pass it on. */
export const useMailAutoRules = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.autoRules(workspaceId),
    queryFn: () => api.get<MailAutoRule[]>(`/workspaces/${workspaceId}/mail/auto-rules`),
    enabled: workspaceId !== '',
  });

const autoRuleKinds = unsentItems<InMail, MailAutoRule>({
  name: 'mail-auto-rule',
  over: ['chat'],
  scope: ownThings,
  keyOf: ({ workspaceId }) => mailKeys.autoRules(workspaceId),
  create: ({ workspaceId }, { id, accountId, action }) =>
    api.post<MailAutoRule>(`/workspaces/${workspaceId}/mail/auto-rules`, { id, accountId, action }),
  change: (id, patch) => api.patch(`/mail/auto-rules/${id}`, patch),
  remove: (id) => api.delete(`/mail/auto-rules/${id}`),
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: mailKeys.autoRules(workspaceId) }),
});

/** A new one as the server begins it, there at once; its id. */
export function useAddMailAutoRule(workspaceId: string) {
  const { mutate } = useUnsent(autoRuleKinds.added, { workspaceId });
  return (input: { accountId: string; action: MailAutoAction }): string => {
    const id = crypto.randomUUID();
    mutate({
      id,
      ...input,
      match: 'all',
      value: '',
      text: input.action === 'reply' ? MAIL_AUTO_FIRST_REPLY : '',
      html: null,
      to: '',
      on: true,
      startsAt: null,
      endsAt: null,
      againDays: 4,
      createdAt: new Date().toISOString(),
    });
    return id;
  };
}

export const useUpdateMailAutoRule = (workspaceId: string) =>
  useUnsent(autoRuleKinds.changed, { workspaceId });

export const useDeleteMailAutoRule = (workspaceId: string) =>
  useUnsent(autoRuleKinds.deleted, { workspaceId });

export const useMailContacts = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.contacts(workspaceId),
    queryFn: () => api.get<MailContact[]>(`/workspaces/${workspaceId}/mail/contacts`),
    enabled: workspaceId !== '',
    staleTime: 60_000,
  });

const contactKinds = unsentItems<InMail, MailContact>({
  name: 'mail-contact',
  over: ['chat'],
  scope: ownThings,
  keyOf: ({ workspaceId }) => mailKeys.contacts(workspaceId),
  create: ({ workspaceId }, contact) =>
    api.post<MailContact>(`/workspaces/${workspaceId}/mail/contacts`, { ...contact }),
  change: (id, patch) => api.patch(`/mail/contacts/${id}`, patch),
  remove: (id) => api.delete(`/mail/contacts/${id}`),
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: mailKeys.contacts(workspaceId) }),
});

/** Kept, there at once; its id – the address one has already: that one's. */
export function useAddMailContact(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(contactKinds.added, { workspaceId });
  return (input: { name: string; address: string }): string => {
    const has = queryClient
      .getQueryData<MailContact[]>(mailKeys.contacts(workspaceId))
      ?.find((each) => each.address.toLowerCase() === input.address.toLowerCase());
    if (has) return has.id;
    const id = crypto.randomUUID();
    mutate({ id, company: '', phone: '', note: '', ...input });
    return id;
  };
}

export const useUpdateMailContact = (workspaceId: string) =>
  useUnsent(contactKinds.changed, { workspaceId });

export const useDeleteMailContact = (workspaceId: string) =>
  useUnsent(contactKinds.deleted, { workspaceId });

/** Its servers or password: tried before they are kept, never waiting in this browser. */
export const useUpdateMailAccount = (workspaceId: string) =>
  useMailChange(workspaceId, ({ id, ...input }: Partial<MailAccountInput> & { id: string }) =>
    api.patch<MailAccount>(`/mail/accounts/${id}`, input),
  );

interface AccountChange {
  id: string;
  /** What its person calls it – empty: its default. */
  label?: string;
  /** The name its mails go out under. */
  name?: string;
  signatureId?: string | null;
}
const accountChange = unsentChange<InMail, AccountChange>({
  name: 'mail-account-change',
  over: ['chat', 'calendar'],
  scope: ownThings,
  send: ({ input: { id, ...patch } }) => api.patch<void>(`/mail/accounts/${id}`, patch),
  show: (queryClient, { args: { workspaceId }, input: { id, label, name, signatureId } }) => {
    const called = label === undefined ? undefined : label.trim() || null;
    const signatures = queryClient.getQueryData<MailSignature[]>(mailKeys.signatures(workspaceId));
    patchAccounts(queryClient, workspaceId, (account) =>
      account.id === id
        ? {
            ...account,
            ...(called !== undefined && { label: called }),
            ...(name !== undefined && { name: name.trim() || account.address }),
            ...(signatureId !== undefined && {
              signatureId,
              signature: signatures?.find((each) => each.id === signatureId)?.text || null,
            }),
          }
        : account,
    );
    // The same account's calendars, called the same.
    if (called !== undefined)
      queryClient.setQueryData<CalendarConnection[]>(
        ['calendar', workspaceId, 'connections'],
        (list) => list?.map((one) => (one.accountId === id ? { ...one, label: called } : one)),
      );
    if (signatureId !== undefined)
      queryClient.setQueryData<MailSignature[]>(mailKeys.signatures(workspaceId), (list) =>
        list?.map((each) => {
          const mailboxes = each.mailboxes.filter((one) => one !== id);
          return { ...each, mailboxes: each.id === signatureId ? [...mailboxes, id] : mailboxes };
        }),
      );
  },
  settle: (queryClient, { workspaceId }) => {
    settleMail(queryClient, { workspaceId });
    void queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId, 'connections'] });
  },
});

/** A mailbox's names and signature, in every list at once – a refusal puts the old ones back. */
export const useChangeMailAccount = (workspaceId: string) =>
  useUnsent(accountChange, { workspaceId });

/** Removes a mailbox („Entfernen“ in Post) – its calendars, if on, stay in the calendar. */
export function useDeleteMailAccount(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/mail/accounts/${id}`),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId] }),
      ]),
  });
}

/** Calendars alone with a password become a mailbox again (tried on its servers first). */
export function useAddMailboxToCalendars(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<MailAccount>(`/mail/accounts/${id}/mailbox`),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId] }),
      ]),
  });
}

/** One's accounts at mail providers in every workspace and what each is linked for (Konto). */
export const useLinkedMailAccounts = (shown = true) =>
  useQuery({
    queryKey: ['me', 'mail-accounts'] as const,
    queryFn: () => api.get<LinkedMailAccount[]>('/me/mail-accounts'),
    enabled: shown,
  });

/**
 * How often one's mailboxes are read (Einstellungen › Mail › Aktualisieren) – for the account. Not
 * `shown` yet: asked once, so the answer is there by then.
 */
const mailSyncKey = ['mail', 'sync'] as const;
export const useMailSync = (shown = true) =>
  useQuery({
    queryKey: mailSyncKey,
    queryFn: () => api.get<MailSync>('/mail/sync'),
    enabled: (query) => shown || !query.state.data,
  });

const mailSync = unsentChange<null, MailSync, MailSync>({
  name: 'mail-sync',
  over: ['mail'],
  scope: () => 'mail-sync',
  send: ({ input: { minutes } }) => api.put<MailSync>('/mail/sync', { minutes }),
  show: (queryClient, { input }) => queryClient.setQueryData<MailSync>(mailSyncKey, input),
  placed: (queryClient, _entry, now) => queryClient.setQueryData(mailSyncKey, now),
  settle: (queryClient) => void queryClient.invalidateQueries({ queryKey: mailSyncKey }),
});

/** Set at once; refused, back as it was. */
export const useSetMailSync = () => useUnsent(mailSync, null);

export const useSyncMailAccount = (workspaceId: string) =>
  useMailChange(workspaceId, (id: string) =>
    api.post<void>(`/mail/accounts/${id}/sync?workspaceId=${encodeURIComponent(workspaceId)}`),
  );

/**
 * Whom one wrote with (those one wrote to first), for the address fields – fetched once the fields
 * are there, filtered as one types.
 */
export const useMailAddressBook = (workspaceId: string, enabled = true) =>
  useQuery({
    queryKey: mailKeys.addresses(workspaceId),
    queryFn: () => api.get<MailPerson[]>(`/workspaces/${workspaceId}/mail/addresses`),
    enabled,
    staleTime: 5 * 60_000,
  });

/** A conversation, or one mail of it (a row per mail: `messageId`). */
type MailTarget = string | { threadId: string; messageId?: string | undefined };
const targetOf = (target: MailTarget) =>
  typeof target === 'string' ? { threadId: target, messageId: undefined } : target;
/** Whether a list's row is the target – the mail's row, or every row of the conversation. */
const isTarget = (row: MailThreadSummary, target: MailTarget) => {
  const { threadId, messageId } = targetOf(target);
  return row.id === threadId && (!messageId || row.messageId === messageId);
};
const mailParam = (target: MailTarget) => {
  const { messageId } = targetOf(target);
  return messageId ? `?mail=${encodeURIComponent(messageId)}` : '';
};

// What is done to mails waits for the server as what is sent does (`unsent.ts`): shown at once,
// each by its server's own words, so done twice is done once.

interface InMail {
  workspaceId: string;
}
interface OneMail {
  threadId: string;
  /** That mail alone; left out, its conversation. */
  messageId?: string | undefined;
}
/** Read or new again – apart from the moves: the lists are not asked anew for each mail opened. */
const readLine = ({ workspaceId }: InMail) => `mail-read ${workspaceId}`;
const moveLine = ({ workspaceId }: InMail) => `mail-moves ${workspaceId}`;
const settleMail = (queryClient: QueryClient, { workspaceId }: InMail) =>
  void queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) });

const mailRead = unsentChange<InMail, OneMail>({
  name: 'mail-read',
  over: ['chat'],
  scope: readLine,
  send: ({ input }) => api.post<void>(`/mail/threads/${input.threadId}/read${mailParam(input)}`),
  show: (queryClient, { args: { workspaceId }, input }) =>
    updateMailLists(queryClient, workspaceId, (list) =>
      list.some((each) => each.unread > 0 && isTarget(each, input))
        ? list.map((each) => (isTarget(each, input) ? { ...each, unread: 0 } : each))
        : list,
    ),
  settle: () => {},
  // Opening it did it.
  quiet: () => true,
});

/** Opened: nothing new in it (or in that mail) – the count goes at once. */
export function useReadMailThread(workspaceId: string) {
  const { mutate } = useUnsent(mailRead, { workspaceId });
  return {
    mutate: useCallback(
      (target: MailTarget, options?: Parameters<typeof mutate>[1]) => {
        const { threadId, messageId } = targetOf(target);
        // Opened again while that still waits: said once.
        const last = waitingUnsent().findLast(
          ({ kind, input }) =>
            (kind === mailRead.name || kind === mailUnread.name) &&
            (input as OneMail).threadId === threadId,
        );
        if (
          !navigator.onLine &&
          last?.kind === mailRead.name &&
          (last.input as OneMail).messageId === messageId
        )
          return;
        mutate({ threadId, messageId }, options);
      },
      [mutate],
    ),
  };
}

/** Whether it is new in a list held – kept up to date as it is marked there or in the open mail. */
export function useIsMailUnread(workspaceId: string, target: MailTarget) {
  const queryClient = useQueryClient();
  return useSyncExternalStore(
    useCallback(
      (changed) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
      [queryClient],
    ),
    () =>
      queryClient
        .getQueriesData<MailThreadSummary[]>({ queryKey: mailKeys.threads(workspaceId) })
        .some(
          ([, list]) =>
            Array.isArray(list) && list.some((row) => row.unread > 0 && isTarget(row, target)),
        ),
  );
}

const mailUnread = unsentChange<InMail, OneMail>({
  name: 'mail-unread',
  over: ['chat'],
  scope: readLine,
  send: ({ input }) => api.post<void>(`/mail/threads/${input.threadId}/unread${mailParam(input)}`),
  show: (queryClient, { args: { workspaceId }, input }) =>
    updateMailLists(queryClient, workspaceId, (list) => {
      // The conversation's: its newest row new again, as the server does.
      const newest = input.messageId ? undefined : list.find((each) => isTarget(each, input));
      return list.map((each) =>
        (input.messageId ? isTarget(each, input) : each === newest)
          ? { ...each, unread: Math.max(each.unread, 1) }
          : each,
      );
    }),
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) }),
});

/** New again (its latest mail, or that mail): the count is back at once. */
export const useUnreadMailThread = (workspaceId: string) => useUnsent(mailUnread, { workspaceId });

/** `rows`: as the lists had them, shown where they go, too. */
type Moved<Input extends OneMail> = Input & { rows?: MailThreadSummary[] };

/** The target's rows as any folder held has them – `folder`: that one alone. */
function heldRows(queryClient: QueryClient, workspaceId: string, target: OneMail, folder?: string) {
  const rows = new Map<string, MailThreadSummary>();
  for (const [key, list] of queryClient.getQueriesData<MailThreadSummary[]>({
    queryKey: mailKeys.threads(workspaceId),
  }))
    if (Array.isArray(list) && (!folder || key[5] === folder))
      for (const row of list)
        if (isTarget(row, target)) rows.set(`${row.id} ${row.messageId ?? ''}`, row);
  return [...rows.values()];
}

/** Rows leave the folder `from` and stand in `to` – `null`: in none held. */
function moveRows(
  queryClient: QueryClient,
  workspaceId: string,
  leaves: (row: MailThreadSummary) => boolean,
  from: string | null,
  to: string | null,
  rows: readonly MailThreadSummary[],
) {
  for (const [key, list] of queryClient.getQueriesData<MailThreadSummary[]>({
    queryKey: mailKeys.threads(workspaceId),
  })) {
    if (!Array.isArray(list)) continue;
    // A folder's list: `[…threads, accountId, folder, …]`.
    const [, , , , accountId, folder] = key;
    if (folder === from && list.some(leaves))
      queryClient.setQueryData(
        key,
        list.filter((each) => !leaves(each)),
      );
    // Not among the oldest or what a search found.
    if (folder !== to || key.length > 6) continue;
    const added = rows.filter(
      (row) =>
        (accountId === ALL_MAILBOXES || accountId === row.accountId) &&
        !list.some((each) => each.id === row.id && each.messageId === row.messageId),
    );
    if (added.length > 0)
      queryClient.setQueryData(
        key,
        [...added, ...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
  }
}

/** Sends a move, with the rows it takes along. */
function useMailMove<Input extends OneMail>(
  kind: Parameters<typeof useUnsent<InMail, Moved<Input>, unknown>>[0],
  workspaceId: string,
  from: (input: Input) => string | undefined,
) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(kind, { workspaceId });
  return {
    mutate: (input: Input, options?: Parameters<typeof mutate>[1]) =>
      mutate({ ...input, rows: heldRows(queryClient, workspaceId, input, from(input)) }, options),
  };
}

type SpamMark = OneMail & { spam: boolean };
const mailSpam = unsentChange<InMail, Moved<SpamMark>>({
  name: 'mail-spam',
  over: ['chat'],
  scope: moveLine,
  send: ({ input: { threadId, messageId, spam } }) =>
    api.post<void>(`/mail/threads/${threadId}/spam${mailParam({ threadId, messageId })}`, { spam }),
  show: (queryClient, { args: { workspaceId }, input }) => {
    const { threadId, spam, rows = [] } = input;
    const marked = { spam, spamBy: 'person' as const };
    // Where it lay it stays, not shown there.
    updateMailLists(queryClient, workspaceId, (list) =>
      list.map((each) => (isTarget(each, input) ? { ...each, ...marked } : each)),
    );
    moveRows(
      queryClient,
      workspaceId,
      () => false,
      null,
      spam ? 'spam' : 'inbox',
      rows.map((row) => ({ ...row, ...marked })),
    );
    queryClient.setQueryData<MailThread>(mailKeys.thread(workspaceId, threadId), (thread) =>
      thread ? { ...thread, ...marked } : thread,
    );
  },
  settle: settleMail,
});

/**
 * Spam or not: it moves at once – with `messageId` that mail alone, out of its conversation into
 * one of its own, spam.
 */
export const useMailSpam = (workspaceId: string) =>
  useMailMove<SpamMark>(mailSpam, workspaceId, () => undefined);

type Archiving = OneMail & { archive: boolean };
const mailArchive = unsentChange<InMail, Moved<Archiving>>({
  name: 'mail-archive',
  over: ['chat'],
  scope: moveLine,
  send: ({ input: { threadId, messageId, archive } }) =>
    api.post<{ moved: string[] }>(
      `/mail/threads/${threadId}/archive${mailParam({ threadId, messageId })}`,
      { archive },
    ),
  show: (queryClient, { args: { workspaceId }, input }) =>
    moveRows(
      queryClient,
      workspaceId,
      (row) => isTarget(row, input),
      input.archive ? 'inbox' : 'archive',
      input.archive ? 'archive' : 'inbox',
      // One's own reminded of leave the Posteingang, they lie in „Gesendet“.
      (input.rows ?? []).filter((row) => !row.outgoing),
    ),
  settle: settleMail,
});

/**
 * Archived (inbox zero), or back in the inbox: gone at once from the folder it leaves – that mail,
 * or the conversation's rows there (`messageId` left out).
 */
export const useMailArchive = (workspaceId: string) =>
  useMailMove<Archiving>(mailArchive, workspaceId, ({ archive }) =>
    archive ? 'inbox' : 'archive',
  );

/** Its time went by before it could be sent: due now, the server brings it back in a moment. */
const DUE_MS = 60_000;

type Snoozing = OneMail & { until: string | null };
const mailSnooze = unsentChange<InMail, Moved<Snoozing>>({
  name: 'mail-snooze',
  over: ['chat'],
  scope: moveLine,
  send: ({ input: { threadId, messageId, until } }) =>
    api.post<{ moved: string[] }>(
      `/mail/threads/${threadId}/snooze${mailParam({ threadId, messageId })}`,
      {
        until:
          until && Date.parse(until) <= Date.now()
            ? new Date(Date.now() + DUE_MS).toISOString()
            : until,
      },
    ),
  show: (queryClient, { args: { workspaceId }, input }) => {
    const { until, messageId, rows = [] } = input;
    moveRows(
      queryClient,
      workspaceId,
      // One's own named: its reminder – its row stays where it is.
      (row) => isTarget(row, input) && !(messageId && row.outgoing),
      until ? 'inbox' : 'later',
      until ? 'later' : 'inbox',
      rows
        .filter((row) => !row.outgoing)
        .map(({ snoozedUntil: _until, ...row }) => ({
          ...row,
          ...(until && { snoozedUntil: until }),
        })),
    );
    // In „Später“ already: another time.
    if (until)
      updateMailLists(queryClient, workspaceId, (list) =>
        list.map((row) =>
          row.snoozedUntil && isTarget(row, input) ? { ...row, snoozedUntil: until } : row,
        ),
      );
  },
  settle: settleMail,
});

/**
 * „Später“ (inbox zero): put off until `until` – gone from the Posteingang at once; `until: null`
 * takes it out of „Später“ back into the Posteingang now.
 */
export const useMailSnooze = (workspaceId: string) =>
  useMailMove<Snoozing>(mailSnooze, workspaceId, ({ until }) => (until ? 'inbox' : 'later'));

const mailDelete = unsentChange<InMail, OneMail>({
  name: 'mail-delete',
  over: ['chat'],
  scope: moveLine,
  send: ({ input: { threadId, messageId } }) =>
    goneIsDone(
      api.delete(
        messageId
          ? `/mail/threads/${threadId}/messages/${encodeURIComponent(messageId)}`
          : `/mail/threads/${threadId}`,
      ),
    ),
  show: (queryClient, { args: { workspaceId }, input }) =>
    updateMailLists(queryClient, workspaceId, (list) =>
      list.some((each) => isTarget(each, input))
        ? list.filter((each) => !isTarget(each, input))
        : list,
    ),
  settle: settleMail,
});

/** Several deleted (picked together) – conversations, or single mails of them: gone at once. */
export function useDeleteMailThreads(workspaceId: string) {
  const queryClient = useQueryClient();
  const { mutate } = useUnsent(mailDelete, { workspaceId });
  return (targets: readonly MailTarget[]) => {
    for (const target of targets.map(targetOf)) {
      const waits = waitingIn(target.threadId, target.messageId);
      if (!waits) mutate(target);
      // One still waiting here never goes: now, not once there is a connection again.
      else
        takeBackUnsent(waits.id, () => outOfOutbox(waits)).then(
          (gone) => {
            if (!gone) showToast(UNDER_WAY, 'danger');
            mailsWait(queryClient, workspaceId);
          },
          (error: Error) => showToast(error.message, 'danger'),
        );
    }
    mailsWait(queryClient, workspaceId);
  };
}

const PENDING = 'pending:';
/** Still on its way from this browser: the server has it not yet. */
export const isPendingMail = (message: Pick<MailMessage, 'id'>) => message.id.startsWith(PENDING);
/** The server did not take it at the first try, or is not there: it waits for the connection. */
export const useMailWaits = (message: Pick<MailMessage, 'id'>): boolean =>
  useMutationState({
    filters: {
      mutationKey: ['unsent'],
      status: 'pending',
      predicate: ({ state }) =>
        `${PENDING}${(state.variables as { id?: string } | undefined)?.id}` === message.id,
    },
    select: ({ state }) => state.isPaused || state.failureCount > 0,
  }).some(Boolean);

/** Whom a written mail goes to, as set in its fields. */
// Types, not interfaces: a request's body takes them as they are (`JsonBody`).
export type MailRecipients = {
  to: string[];
  cc: string[];
  bcc: string[];
};

/** What every mail written here says. */
type MailWords = {
  text: string;
  /** Its words with fonts, colours and places – its HTML part (`text` its plain one). */
  html?: string;
  /** How long it waits in the outbox, once the server has it. */
  delay: number;
  rich?: boolean;
  /** Files put on it – sent as their ids, shown on it at once. */
  uploads?: MailUpload[];
  subject?: string;
  signatureId?: string | null;
};

/** A reply as written: to whom (`all`, or the addresses as set). */
type MailReplyInput = Partial<MailRecipients> &
  MailWords & {
    all: boolean;
    /** The mail it answers (its id) – none, the latest that came in. */
    answers?: string;
  };

type MailSendInput = MailRecipients &
  MailWords & {
    accountId: string;
    subject: string;
    forward?: { threadId: string; messageId: string };
  };

/** Only the ids of files put on a mail go to the server. */
const withUploadIds = <T extends { uploads?: MailUpload[] }>({ uploads, ...rest }: T) => ({
  ...rest,
  uploads: (uploads ?? []).map((one) => one.id),
});

const peopleOf = (addresses: string[] | undefined) =>
  (addresses ?? []).map((address) => ({ address: address.toLowerCase(), name: '' }));

/*
 * A mail written here stands in its conversation and in „Postausgang“ at once, faint until the
 * server has it, and is kept in this browser until then (`lib/api/unsent.ts`): out of reach or
 * after a reload it goes once the server is back – once, by its id. Until then it can be taken
 * back; refused, it stays with why.
 */
interface MailArgs {
  workspaceId: string;
  account: MailThread['account'];
  me: MailMessage['from'];
  /** The mailbox's, or the one picked: under the words as the server puts it (`withSignature`). */
  signature: string | null;
}
interface ReplyArgs extends MailArgs {
  threadId: string;
}
type WaitingMail = Unsent<MailArgs & { threadId?: string }, MailReplyInput | MailSendInput>;

const MAIL_KINDS = new Set(['mail-reply', 'mail-new']);
const waitingMails = () =>
  waitingUnsent().filter((entry) => MAIL_KINDS.has(entry.kind)) as WaitingMail[];
/** A new mail begins a conversation of its own id. */
const threadOf = ({ id, args }: WaitingMail) => args.threadId ?? id;
/** The mail waiting that is meant: named itself, or its conversation begun by it. */
const waitingIn = (threadId: string, messageId: string | undefined) =>
  waitingMails().find(
    (entry) => messageId === `${PENDING}${entry.id}` || (!messageId && entry.id === threadId),
  );

const waitingMessage = ({ id, args, input, at, refused }: WaitingMail): MailMessage => ({
  id: `${PENDING}${id}`,
  from: args.me,
  to: peopleOf(input.to),
  cc: peopleOf(input.cc),
  ...(input.bcc?.length ? { bcc: peopleOf(input.bcc) } : {}),
  subject: input.subject ?? '',
  text: withSignature(input.rich ? markupMailText(input.text) : input.text, args.signature),
  sentAt: new Date(at).toISOString(),
  outgoing: true,
  auth: 'pass',
  attachments: input.uploads ?? [],
  ...(refused !== undefined && {
    outbox: { state: 'failed', at: new Date(at).toISOString(), error: refused },
  }),
});

/** The conversation with one's own mails on their way under it; one the server has is not twice. */
function withWaitingMails(thread: MailThread): MailThread {
  const sent = thread.messages.filter((each) => !isPendingMail(each));
  const waits = waitingMails()
    .filter((entry) => threadOf(entry) === thread.id && !sent.some(({ id }) => id === entry.id))
    .map(waitingMessage);
  return waits.length === 0 && sent.length === thread.messages.length
    ? thread
    : { ...thread, messages: [...sent, ...waits] };
}

/** The conversation a waiting new mail begins. */
function begunThread(threadId: string): MailThread | null {
  const entry = waitingMails().find((each) => each.id === threadId);
  if (!entry) return null;
  const message = waitingMessage(entry);
  return {
    id: threadId,
    account: entry.args.account,
    subject: message.subject || t('(ohne Betreff)'),
    people: [...message.to, ...message.cc],
    spam: false,
    spamBy: null,
    messages: [message],
  };
}

/** „Postausgang“ with what waits here on top; any other list as it is. */
function withWaitingRows(
  list: MailThreadSummary[],
  workspaceId: string,
  accountId: string,
  folder: string,
): MailThreadSummary[] {
  if (folder !== MAIL_OUTBOX) return list;
  const sent = list.filter(({ messageId }) => !messageId?.startsWith(PENDING));
  const rows = waitingMails()
    .filter(
      ({ id, args }) =>
        args.workspaceId === workspaceId &&
        (accountId === ALL_MAILBOXES || accountId === args.account.id) &&
        !sent.some(({ messageId }) => messageId === id),
    )
    .map((entry): MailThreadSummary => {
      const message = waitingMessage(entry);
      return {
        id: threadOf(entry),
        messageId: message.id,
        accountId: entry.args.account.id,
        subject: message.subject || t('(ohne Betreff)'),
        person: message.to[0] ?? entry.args.me,
        people: [...message.to, ...message.cc],
        snippet: message.text.replace(/\s+/g, ' ').trim().slice(0, 200),
        unread: 0,
        spam: false,
        spamBy: null,
        outgoing: true,
        moreTo: Math.max(0, message.to.length - 1),
        attachments: message.attachments.length,
        updatedAt: message.sentAt,
      };
    })
    .reverse();
  return rows.length === 0 && sent.length === list.length ? list : [...rows, ...sent];
}

/** What waits, laid anew over the kept „Postausgang“ and conversations. */
function mailsWait(queryClient: QueryClient, workspaceId: string) {
  // Never asked for yet, and the server may be out of reach: begun with what waits.
  for (const { args } of waitingMails())
    if (args.workspaceId === workspaceId)
      for (const accountId of [args.account.id, ALL_MAILBOXES])
        queryClient.setQueryData<MailThreadSummary[]>(
          folderQuery(workspaceId, accountId, MAIL_OUTBOX).queryKey,
          (list) => list ?? [],
        );
  for (const [key, list] of queryClient.getQueriesData<MailThreadSummary[]>({
    queryKey: mailKeys.threads(workspaceId),
    predicate: ({ queryKey }) => queryKey[5] === MAIL_OUTBOX,
  }))
    if (list)
      queryClient.setQueryData(
        key,
        withWaitingRows(list, workspaceId, String(key[4]), MAIL_OUTBOX),
      );
  queryClient.setQueriesData<MailThread>(
    { queryKey: ['chat', workspaceId, 'mail', 'thread'] },
    (thread) => thread && (begunThread(thread.id) ?? withWaitingMails(thread)),
  );
}

const mailKind = <Args extends MailArgs, Input extends MailWords, Answer>(
  name: string,
  send: (entry: Unsent<Args, Input & { id: string }>) => Promise<Answer>,
  messageOf: (answer: Answer) => MailMessage,
) =>
  unsentKind<Args, Input & { id: string }, Answer>({
    name,
    scope: ({ workspaceId }) => `mail ${workspaceId}`,
    idOf: ({ id }) => id,
    send,
    show: (queryClient, entry) => {
      const { workspaceId } = entry.args;
      const begun = begunThread(entry.id);
      if (begun) queryClient.setQueryData(mailKeys.thread(workspaceId, entry.id), begun);
      mailsWait(queryClient, workspaceId);
    },
    sent: (queryClient, entry, answer) => {
      const { workspaceId } = entry.args;
      const message = messageOf(answer);
      const threadId = (entry.args as { threadId?: string }).threadId ?? entry.id;
      queryClient.setQueryData<MailThread>(
        mailKeys.thread(workspaceId, threadId),
        (thread) =>
          thread && {
            ...thread,
            messages: thread.messages.some((each) => each.id === message.id)
              ? thread.messages.filter((each) => each.id !== `${PENDING}${entry.id}`)
              : thread.messages.map((each) =>
                  each.id === `${PENDING}${entry.id}` ? message : each,
                ),
          },
      );
      mailsWait(queryClient, workspaceId);
      void queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) });
    },
    refused: (queryClient, { args: { workspaceId } }, error) => {
      // Said here: after a reload nobody else is there to.
      showToast(t('Nicht gesendet: {{message}}', { message: error.message }), 'danger');
      mailsWait(queryClient, workspaceId);
    },
    keepsRefused: true,
  });

const mailReply = mailKind<ReplyArgs, MailReplyInput, MailMessage>(
  'mail-reply',
  ({ args, input }) =>
    api.post<MailMessage>(`/mail/threads/${args.threadId}/reply`, withUploadIds(input)),
  (message) => message,
);

const mailNew = mailKind<MailArgs, MailSendInput, { threadId: string; message: MailMessage }>(
  'mail-new',
  ({ args, input }) =>
    api.post<{ threadId: string; message: MailMessage }>(
      `/workspaces/${args.workspaceId}/mail/send`,
      withUploadIds(input),
    ),
  ({ message }) => message,
);

/** Answers a conversation. */
export const useReplyMail = (args: ReplyArgs) => useUnsent(mailReply, args);
/** A new mail. */
export const useSendMail = (args: MailArgs) => useUnsent(mailNew, args);

/**
 * A mail that did not go while its writer is still here: whether its words go back where they
 * were written – then it leaves the outbox. Not where it was taken back, waits for its account to
 * be signed in again, or something else is being written there (`taken`): then it stays in the
 * outbox with why.
 */
export function useGiveBackMail(workspaceId: string) {
  const queryClient = useQueryClient();
  return (id: string, error: Error, taken: boolean): boolean => {
    if (isWithdrawn(error)) return false;
    const entry = waitingMails().find((each) => each.id === id);
    if (entry && (entry.refused === undefined || taken)) return false;
    discardUnsent(id);
    mailsWait(queryClient, workspaceId);
    return true;
  };
}

const UNDER_WAY = t('Diese Mail ist schon unterwegs.');

/** What a mail taken back out of the outbox said – for its field again. */
interface MailTakenBack extends MailRecipients {
  text: string;
  /** Its words as written with fonts and colours; `null`: `text` alone. */
  html: string | null;
  /** Its files, back on the mail being written. */
  uploads: MailUpload[];
  subject: string;
  threadGone: boolean;
  /**
   * The signature that went under it (`null`: none, or one no longer kept); not given, the
   * mailbox's.
   */
  signatureId?: string | null;
  /** Of one that had not left this browser: the mail it passes on, its files not copied yet. */
  forward?: { threadId: string; messageId: string };
}

const takeOut = (threadId: string, messageId: string) =>
  apiRequest<MailTakenBack>(`/mail/threads/${threadId}/messages/${messageId}/outbox`, {
    method: 'DELETE',
  });

/** One waiting here that the server may have as well, its answer lost; `null`: it has not. */
const outOfOutbox = (waits: WaitingMail) =>
  takeOut(threadOf(waits), waits.id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });

/** Taken back before it left this browser – or, the server having it already, before it left there. */
async function takeBackWaiting(
  queryClient: QueryClient,
  workspaceId: string,
  waits: WaitingMail,
): Promise<MailTakenBack> {
  const gone = await takeBackUnsent(waits.id, () => outOfOutbox(waits));
  mailsWait(queryClient, workspaceId);
  if (!gone) throw new Error(UNDER_WAY);
  if (gone.there) return gone.there;
  const { input } = waits;
  return {
    text: input.text,
    html: input.html ?? null,
    uploads: input.uploads ?? [],
    subject: input.subject ?? '',
    to: input.to ?? [],
    cc: input.cc ?? [],
    bcc: input.bcc ?? [],
    threadGone: waits.args.threadId === undefined,
    signatureId: input.signatureId,
    ...('forward' in input && input.forward && { forward: input.forward }),
  } satisfies MailTakenBack;
}

/** Takes a mail back out of the outbox before it goes: gone from the conversation at once. */
export function useTakeBackMail(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ threadId, messageId }: { threadId: string; messageId: string }) => {
      const waits = waitingIn(threadId, messageId);
      if (waits) return takeBackWaiting(queryClient, workspaceId, waits);
      return takeOut(threadId, messageId);
    },
    onMutate: ({ threadId, messageId }) => {
      const key = mailKeys.thread(workspaceId, threadId);
      const before = queryClient.getQueryData<MailThread>(key);
      queryClient.setQueryData<MailThread>(key, (thread) =>
        thread
          ? { ...thread, messages: thread.messages.filter((each) => each.id !== messageId) }
          : thread,
      );
      return () => queryClient.setQueryData(key, before);
    },
    onError: (_error, _mail, undo) => undo?.(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** A mail that did not go: out again right away – on its way at once. */
export function useSendMailAgain(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ threadId, messageId }: { threadId: string; messageId: string }) => {
      const waits = waitingIn(threadId, messageId);
      if (waits) return sendUnsentAgain(queryClient, waits.id);
      return api.post<void>(`/mail/threads/${threadId}/messages/${messageId}/outbox/retry`);
    },
    onMutate: ({ threadId, messageId }) => {
      const key = mailKeys.thread(workspaceId, threadId);
      const before = queryClient.getQueryData<MailThread>(key);
      queryClient.setQueryData<MailThread>(key, (thread) =>
        thread
          ? {
              ...thread,
              messages: thread.messages.map((each) =>
                each.id === messageId && each.outbox
                  ? { ...each, outbox: { ...each.outbox, state: 'sending' as const, error: null } }
                  : each,
              ),
            }
          : thread,
      );
      return () => queryClient.setQueryData(key, before);
    },
    onError: (_error, _mail, undo) => undo?.(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/**
 * Puts a file on a mail being written from this mailbox – `onProgress` from 0 to 1. `id`: its own,
 * as an attachment's (`uploadAttachment`).
 */
export const uploadMailFile = (
  accountId: string,
  id: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) =>
  uploadWithProgress<MailUpload>(
    `/mail/accounts/${accountId}/uploads?id=${id}`,
    file,
    onProgress,
    signal,
  );

/** One put on with the server out of reach: the mail waits for it (`useKeepAttachment`). */
const mailFileKept = unsentChange<{ accountId: string }, MailUpload, MailUpload>({
  name: 'mail-upload',
  over: [],
  scope: () => 'attachments',
  idOf: ({ id }) => id,
  fileOf: ({ id }) => id,
  keepsRefused: true,
  send: async ({ args: { accountId }, input: { id, name } }) => {
    const file = await unsentFile(id);
    return uploadMailFile(accountId, id, file, () => {}).catch((error: unknown) => {
      throw notAttached(name, error);
    });
  },
  show: () => {},
  settle: () => {},
});

export function useKeepMailFile(accountId: string) {
  const { mutate } = useUnsent(mailFileKept, { accountId });
  return useCallback(
    async (id: string, file: File): Promise<MailUpload> => {
      await keepUnsentFile(id, file);
      const type = file.type || 'application/octet-stream';
      const upload = { id, name: file.name || t('Datei'), type, size: file.size };
      mutate({ ...upload });
      return upload;
    },
    [mutate],
  );
}

/** Takes a file off a mail being written – gone on the server too (never awaited by the field). */
export const dropMailUpload = (uploadId: string) =>
  withdrawUnsent(uploadId)
    ? Promise.resolve()
    : apiRequest<void>(`/mail/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => undefined);

export const useMailRules = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.rules(workspaceId),
    queryFn: () => api.get<MailRule[]>(`/workspaces/${workspaceId}/mail/rules`),
  });

interface RuleSet extends Omit<MailRule, 'createdAt'> {
  threadId: string;
}
const ruleAdded = unsentChange<InMail, RuleSet, MailRuleAdded>({
  name: 'mail-rule-add',
  over: ['chat'],
  scope: moveLine,
  idOf: ({ id }) => id,
  send: ({ input: { threadId, id, kind, match } }) =>
    api.post<MailRuleAdded>(`/mail/threads/${threadId}/rule`, { id, kind, match }),
  show: (queryClient, { at, args: { workspaceId }, input: { threadId: _, ...rule } }) => {
    const { kind, match, value } = rule;
    const key = mailKeys.rules(workspaceId);
    const list = heldList<MailRule>(queryClient, key);
    if (list)
      queryClient.setQueryData<MailRule[]>(key, [
        { ...rule, createdAt: new Date(at).toISOString() },
        ...list.filter((each) => each.match !== match || each.value !== value),
      ]);
    // Its sender's conversations: blocked to „Spam“, trusted out of it.
    const spam = kind === 'block';
    const its = ({ ruleSender }: MailThreadSummary) =>
      (match === 'domain' ? ruleSender?.domain : ruleSender?.address)?.toLowerCase() === value;
    updateMailLists(queryClient, workspaceId, (rows) =>
      rows.map((row) => (its(row) ? { ...row, spam, spamBy: 'rule' as const } : row)),
    );
  },
  settle: settleMail,
});

/**
 * A rule for the sender of a conversation's latest mail (`value`: that address or its domain): its
 * conversations move at once (blocked to spam, trusted out of it).
 */
export function useAddMailRule(workspaceId: string) {
  const { mutate } = useUnsent(ruleAdded, { workspaceId });
  return {
    mutate: (rule: Omit<RuleSet, 'id'>, options?: Parameters<typeof mutate>[1]) =>
      mutate({ ...rule, id: crypto.randomUUID(), value: rule.value.toLowerCase() }, options),
  };
}

interface SenderLabel {
  threadId: string;
  messageId?: string | undefined;
  address: string;
  label: string | null;
}
const senderLabel = unsentChange<InMail, SenderLabel>({
  name: 'mail-label',
  over: ['chat'],
  scope: ({ workspaceId }) => `mail-labels ${workspaceId}`,
  send: ({ input: { threadId, label, messageId } }) =>
    api.put(`/mail/threads/${threadId}/label`, { label, messageId }),
  show: (queryClient, { args: { workspaceId }, input: { address, label } }) => {
    const its = (one: string | undefined) => one?.toLowerCase() === address.toLowerCase();
    // Back to the rules: what they say comes with the list's next fetch.
    const set = label ? { label, labelSet: true } : { labelSet: false };
    updateMailLists(queryClient, workspaceId, (list) =>
      list.map((one) =>
        its(one.messageId ? one.person.address : one.ruleSender?.address)
          ? { ...one, ...set }
          : one,
      ),
    );
    // The open conversations' mails of that sender too (the open mail's menu).
    queryClient.setQueriesData<MailThread>(
      { queryKey: mailKeys.openThreads(workspaceId) },
      (thread) =>
        thread && {
          ...thread,
          messages: thread.messages.map((one) =>
            !one.outgoing && its(one.from.address) ? { ...one, ...set } : one,
          ),
        },
    );
  },
  settle: settleMail,
});

/**
 * A sender's label set („Label“ in a row's menu): every row of that sender shows it at once;
 * `null` hands it back to the rules.
 */
export const useSetSenderLabel = (workspaceId: string) => useUnsent(senderLabel, { workspaceId });

const ruleDeleted = unsentChange<InMail, { id: string }>({
  name: 'mail-rule-delete',
  over: ['chat'],
  scope: moveLine,
  send: ({ input }) => goneIsDone(api.delete(`/mail/rules/${input.id}`)),
  show: (queryClient, { args: { workspaceId }, input }) =>
    queryClient.setQueryData<MailRule[]>(mailKeys.rules(workspaceId), (rules) =>
      rules?.filter((one) => one.id !== input.id),
    ),
  settle: settleMail,
});

/** A rule gone at once: its sender's mails stay where they lie, their mark goes. */
export const useDeleteMailRule = (workspaceId: string) => useUnsent(ruleDeleted, { workspaceId });

/** One's mailboxes' pictures over their page's head, by the mailbox's id. */
export const useMailboxCovers = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.covers(workspaceId),
    queryFn: () => api.get<MailboxCovers>(`/workspaces/${workspaceId}/mail/covers`),
    enabled: workspaceId !== '',
    staleTime: 5 * 60_000,
  });

const putCover = (
  queryClient: QueryClient,
  workspaceId: string,
  accountId: string,
  coverOf: (was: MailboxCover | null) => MailboxCover | null,
) =>
  queryClient.setQueryData<MailboxCovers>(mailKeys.covers(workspaceId), (covers = {}) => {
    const { [accountId]: was, ...rest } = covers;
    const cover = coverOf(was ?? null);
    return cover ? { ...rest, [accountId]: cover } : rest;
  });

const mailboxCover = unsentChange<{ workspaceId: string }, CoverSet, MailboxCover | null>({
  name: 'mail-cover',
  over: ['chat'],
  scope: ({ workspaceId }) => `mail-cover:${workspaceId}`,
  fileOf: (input) => coverFileOf(input),
  send: ({ input }) => sendCoverSet(`/mail/accounts/${input.id}/cover`, input),
  show: (queryClient, { args: { workspaceId }, input }) =>
    putCover(queryClient, workspaceId, input.id, (was) => shownCover(input, was)),
  placed: (queryClient, { args: { workspaceId }, input }, cover) =>
    putCover(queryClient, workspaceId, input.id, () => cover),
  settle: (queryClient, { workspaceId }) =>
    void queryClient.invalidateQueries({ queryKey: mailKeys.covers(workspaceId) }),
});

/**
 * A mailbox's picture picked (a file) or dropped (`null`): there at once – the picked file shown
 * from the browser till the server's drawing of it comes; refused, as it was.
 */
export function useSetMailboxCover(workspaceId: string) {
  const { mutateAsync } = useUnsent(mailboxCover, { workspaceId });
  return useCallback(
    async (input: CoverInput) => void (await mutateAsync(await keepCover(input))),
    [mutateAsync],
  );
}
