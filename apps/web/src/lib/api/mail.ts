import { deleteEach } from './delete-each';
import type {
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
  MailRuleKind,
  MailRuleMatch,
  MailSignature,
  MailAutoAction,
  MailAutoRule,
  MailContact,
  MailSync,
  MailThread,
  MailThreadSummary,
  MailUpload,
} from '@slider/shared';
import { ALL_MAILBOXES, withSignature } from '@slider/shared';
import { useCallback, useSyncExternalStore } from 'react';
import {
  keepPreviousData,
  notifyManager,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api, apiRequest, uploadWithProgress } from '../api-client';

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
  search: (workspaceId: string, query: string, accountId: string, inText: boolean) =>
    ['chat', workspaceId, 'mail', 'threads', 'search', accountId, inText, query] as const,
  thread: (workspaceId: string, threadId: string) =>
    ['chat', workspaceId, 'mail', 'thread', threadId] as const,
  /** How many mails lie in the Posteingang (or „Archiv“) – under `threads`, told as the list is. */
  inboxCount: (workspaceId: string, accountId: string, folder: 'inbox' | 'archive' = 'inbox') =>
    ['chat', workspaceId, 'mail', 'threads', 'inbox-count', accountId, folder] as const,
  /** The AI panel beside it – under its conversation: what tells that (a new mail) tells this. */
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
    queryFn: () => api.get<MailAccount[]>(`/workspaces/${workspaceId}/mail/accounts`),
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
      // Without one's own sent mails: as the list shows it (they stand in „Gesendet“).
      asked.set('own', '0');
      const search = asked.toString();
      return api.get<{ count: number; unread: number }>(
        `/workspaces/${workspaceId}/mail/inbox-count${search ? `?${search}` : ''}`,
      );
    },
    enabled: accountId !== '',
    refetchInterval: THREADS_MS,
  });

/**
 * The conversations that hold every word – in any folder, of one mailbox or all (`accountId`):
 * subject, names and addresses, with `inText` what the mails say too (as Cloud's „in what files
 * say“); the newest 200. Nothing asked while the query is empty.
 */
export const useMailSearch = (
  workspaceId: string,
  query: string,
  {
    accountId = '',
    inText = false,
    enabled = true,
    // A row per mail (Post's list), not per conversation (the header's hits).
    perMail = false,
  } = {},
) =>
  useQuery({
    queryKey: [
      ...mailKeys.search(workspaceId, query, accountId, inText),
      ...(perMail ? ['mails'] : []),
    ],
    queryFn: () =>
      api.get<MailThreadSummary[]>(
        `/workspaces/${workspaceId}/mail/threads?q=${encodeURIComponent(query)}${accountParam(accountId)}${inText ? '&in=all' : ''}${perMail ? '&rows=mail' : ''}`,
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
    mutationFn: ({
      query,
      accountId,
      inText,
    }: {
      query: string;
      accountId: string;
      inText: boolean;
    }) =>
      api.post<void>(
        `/workspaces/${workspaceId}/mail/search?q=${encodeURIComponent(query)}${accountParam(accountId)}${inText ? '&in=all' : ''}`,
      ),
    onSuccess: (_none, { query, accountId, inText }) =>
      queryClient.invalidateQueries({
        queryKey: mailKeys.search(workspaceId, query, accountId, inText),
      }),
  });
};

/**
 * Column heads typed into, settled: what the open folder holds of them on the server below what
 * was ever read (each column in its fields there), fetched – the folder's lists asked again.
 */
export const useMailColumnsOnServer = (workspaceId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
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
export interface MailColumns {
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
  queryFn: () =>
    api.get<MailThreadSummary[]>(
      // A row per mail (the user, 2026-12-20): each its own, opened at that mail.
      `/workspaces/${workspaceId}/mail/threads?rows=mail&folder=${encodeURIComponent(folder)}${accountParam(accountId)}${limit > MAIL_LISTED ? `&limit=${limit}` : ''}${oldestFirst ? '&turn=reversed' : ''}${columnParams(columns)}`,
    ),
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
  queryFn: () => api.get<MailThread>(`/mail/threads/${threadId}`),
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

export const useAddMailSignature = (workspaceId: string) =>
  useMailChange(workspaceId, (input: { name: string; text: string }) =>
    api.post<MailSignature>(`/workspaces/${workspaceId}/mail/signatures`, input),
  );

/** Renamed or reworded – its words go into every mailbox that has it (the server). */
export const useUpdateMailSignature = (workspaceId: string) =>
  useMailChange(workspaceId, ({ id, ...patch }: { id: string; name?: string; text?: string }) =>
    api.patch<MailSignature>(`/mail/signatures/${id}`, patch),
  );

export const useDeleteMailSignature = (workspaceId: string) =>
  useMailChange(workspaceId, (id: string) => api.delete(`/mail/signatures/${id}`));

/** One's mailboxes' rules: answer a mail that comes in, pass it on. */
export const useMailAutoRules = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.autoRules(workspaceId),
    queryFn: () => api.get<MailAutoRule[]>(`/workspaces/${workspaceId}/mail/auto-rules`),
    enabled: workspaceId !== '',
  });

export const useAddMailAutoRule = (workspaceId: string) =>
  useMailChange(workspaceId, (input: { accountId: string; action: MailAutoAction }) =>
    api.post<MailAutoRule>(`/workspaces/${workspaceId}/mail/auto-rules`, input),
  );

export const useUpdateMailAutoRule = (workspaceId: string) =>
  useMailChange(
    workspaceId,
    ({
      id,
      ...patch
    }: { id: string } & Partial<
      Pick<
        MailAutoRule,
        | 'accountId'
        | 'match'
        | 'value'
        | 'text'
        | 'html'
        | 'to'
        | 'on'
        | 'startsAt'
        | 'endsAt'
        | 'againDays'
      >
    >) => api.patch<MailAutoRule>(`/mail/auto-rules/${id}`, patch),
  );

export const useDeleteMailAutoRule = (workspaceId: string) =>
  useMailChange(workspaceId, (id: string) => api.delete(`/mail/auto-rules/${id}`));

export const useMailContacts = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.contacts(workspaceId),
    queryFn: () => api.get<MailContact[]>(`/workspaces/${workspaceId}/mail/contacts`),
    enabled: workspaceId !== '',
    staleTime: 60_000,
  });

type ContactFields = Pick<MailContact, 'name' | 'address' | 'company' | 'phone' | 'note'>;

/** Kept at once in the list (no spinner); the server's answer replaces it, a refusal undoes it. */
function useContactChange<T>(
  workspaceId: string,
  send: (input: T) => Promise<unknown>,
  shown: (list: MailContact[], input: T) => MailContact[],
) {
  const queryClient = useQueryClient();
  const key = mailKeys.contacts(workspaceId);
  return useMutation({
    mutationFn: send,
    onMutate: async (input: T) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<MailContact[]>(key);
      if (before) queryClient.setQueryData(key, shown(before, input));
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Kept – the address one has already: that one (the server). */
export const useAddMailContact = (workspaceId: string) =>
  useContactChange(
    workspaceId,
    (input: Partial<ContactFields> & { address: string }) =>
      api.post<MailContact>(`/workspaces/${workspaceId}/mail/contacts`, { name: '', ...input }),
    (list) => list,
  );

export const useUpdateMailContact = (workspaceId: string) =>
  useContactChange(
    workspaceId,
    ({ id, ...patch }: Partial<ContactFields> & { id: string }) =>
      api.patch<MailContact>(`/mail/contacts/${id}`, patch),
    (list, { id, ...patch }) => list.map((each) => (each.id === id ? { ...each, ...patch } : each)),
  );

export const useDeleteMailContact = (workspaceId: string) =>
  useContactChange(
    workspaceId,
    (id: string) => api.delete(`/mail/contacts/${id}`),
    (list, id) => list.filter((each) => each.id !== id),
  );

export const useUpdateMailAccount = (workspaceId: string) =>
  useMailChange(workspaceId, ({ id, ...input }: Partial<MailAccountInput> & { id: string }) =>
    api.patch<MailAccount>(`/mail/accounts/${id}`, input),
  );

/**
 * A mailbox's own name, where it shows: at once in every list (`label`, empty: its default) – a
 * refusal puts the old one back.
 */
export function useRenameMailAccount(workspaceId: string) {
  const queryClient = useQueryClient();
  const key = mailKeys.accounts(workspaceId);
  return useMutation({
    mutationFn: ({ id, label }: { id: string; label: string }) =>
      api.patch<MailAccount>(`/mail/accounts/${id}`, { label }),
    onMutate: async ({ id, label }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<MailAccount[]>(key);
      queryClient.setQueryData<MailAccount[]>(key, (now) =>
        now?.map((one) => (one.id === id ? { ...one, label: label.trim() || null } : one)),
      );
      return { before };
    },
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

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

/** Set at once (optimistic); refused, back as it was. */
export function useSetMailSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (minutes: MailSync['minutes']) => api.put<MailSync>('/mail/sync', { minutes }),
    onMutate: async (minutes) => {
      await queryClient.cancelQueries({ queryKey: mailSyncKey });
      const before = queryClient.getQueryData<MailSync>(mailSyncKey);
      queryClient.setQueryData<MailSync>(mailSyncKey, { minutes });
      return { before };
    },
    onError: (_error, _minutes, context) => queryClient.setQueryData(mailSyncKey, context?.before),
    onSuccess: (now) => queryClient.setQueryData(mailSyncKey, now),
  });
}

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
export type MailTarget = string | { threadId: string; messageId?: string | undefined };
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

/** Opened: nothing new in it (or in that mail) – the count goes at once. */
export function useReadMailThread(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: MailTarget) =>
      api.post<void>(`/mail/threads/${targetOf(target).threadId}/read${mailParam(target)}`),
    onMutate: (target) =>
      updateMailLists(queryClient, workspaceId, (list) =>
        list.map((each) => (isTarget(each, target) ? { ...each, unread: 0 } : each)),
      ),
  });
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

/** New again (its latest mail, or that mail): the count is back at once. */
export function useUnreadMailThread(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: MailTarget) =>
      api.post<void>(`/mail/threads/${targetOf(target).threadId}/unread${mailParam(target)}`),
    onMutate: (target) =>
      updateMailLists(queryClient, workspaceId, (list) => {
        const { messageId } = targetOf(target);
        // The conversation's: its newest row new again, as the server does.
        const newest = messageId ? undefined : list.find((each) => isTarget(each, target));
        return list.map((each) =>
          (messageId ? isTarget(each, target) : each === newest)
            ? { ...each, unread: Math.max(each.unread, 1) }
            : each,
        );
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) }),
  });
}

/** Spam or not: it moves at once. */
export function useMailSpam(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      messageId,
      spam,
    }: {
      threadId: string;
      /** That mail alone: out of its conversation into one of its own, spam. */
      messageId?: string | undefined;
      spam: boolean;
    }) =>
      api.post<void>(`/mail/threads/${threadId}/spam${mailParam({ threadId, messageId })}`, {
        spam,
      }),
    onMutate: ({ threadId, messageId, spam }) => {
      updateMailLists(queryClient, workspaceId, (list) =>
        list.map((each) =>
          isTarget(each, { threadId, messageId }) ? { ...each, spam, spamBy: 'person' } : each,
        ),
      );
      queryClient.setQueryData<MailThread>(mailKeys.thread(workspaceId, threadId), (thread) =>
        thread ? { ...thread, spam, spamBy: 'person' } : thread,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/**
 * Archived (inbox zero), or back in the inbox: gone at once from the folder it leaves – that mail,
 * or the conversation's rows there (`messageId` left out).
 */
export function useMailArchive(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      messageId,
      archive,
    }: {
      threadId: string;
      messageId?: string | undefined;
      archive: boolean;
    }) =>
      api.post<{ moved: string[] }>(
        `/mail/threads/${threadId}/archive${mailParam({ threadId, messageId })}`,
        { archive },
      ),
    onMutate: ({ threadId, messageId, archive }) => {
      const leaves = archive ? 'inbox' : 'archive';
      queryClient.setQueriesData<MailThreadSummary[]>(
        {
          queryKey: mailKeys.threads(workspaceId),
          // A folder's list: `[…threads, accountId, folder, …]`.
          predicate: (query) => query.queryKey[5] === leaves,
        },
        (list) => list?.filter((each) => !isTarget(each, { threadId, messageId })),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/**
 * „Später“ (inbox zero): put off until `until` – gone from the Posteingang at once; `until: null`
 * takes it out of „Später“ back into the Posteingang now.
 */
export function useMailSnooze(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      messageId,
      until,
    }: {
      threadId: string;
      messageId?: string | undefined;
      until: string | null;
    }) =>
      api.post<{ moved: string[] }>(
        `/mail/threads/${threadId}/snooze${mailParam({ threadId, messageId })}`,
        { until },
      ),
    onMutate: ({ threadId, messageId, until }) => {
      const leaves = until ? 'inbox' : 'later';
      queryClient.setQueriesData<MailThreadSummary[]>(
        {
          queryKey: mailKeys.threads(workspaceId),
          predicate: (query) => query.queryKey[5] === leaves,
        },
        (list) =>
          list?.filter(
            (each) =>
              // One's own named: its reminder – its row stays where it is.
              !isTarget(each, { threadId, messageId }) || (!!messageId && !!each.outgoing),
          ),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/**
 * Several deleted at once (picked together) – conversations, or single mails of them (a row per
 * mail): gone at once, asked again once.
 */
export function useDeleteMailThreads(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targets: readonly MailTarget[]) =>
      deleteEach(targets, (target) => {
        const { threadId, messageId } = targetOf(target);
        return api.delete(
          messageId
            ? `/mail/threads/${threadId}/messages/${encodeURIComponent(messageId)}`
            : `/mail/threads/${threadId}`,
        );
      }),
    onMutate: (targets) =>
      updateMailLists(queryClient, workspaceId, (list) =>
        list.filter((each) => !targets.some((target) => isTarget(each, target))),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) }),
  });
}

const PENDING = 'pending:';
export const isPendingMail = (message: MailMessage) => message.id.startsWith(PENDING);

/**
 * An answer stands in the conversation at once (faint until the mail server took it); refused, it
 * goes again and the caller says why.
 */
/** Whom a written mail goes to, as set in its fields. */
// Types, not interfaces: a request's body takes them as they are (`JsonBody`).
export type MailRecipients = {
  to: string[];
  cc: string[];
  bcc: string[];
};

/** A reply as written: to whom (`all`, or the addresses as set) and how long it waits. */
type MailReplyInput = Partial<MailRecipients> & {
  text: string;
  /** Its words with fonts, colours and places – its HTML part (`text` its plain one). */
  html?: string;
  all: boolean;
  delay: number;
  /** Files put on it – sent as their ids, shown on it at once. */
  uploads?: MailUpload[];
  /** The mail it answers (its id) – none, the latest that came in. */
  answers?: string;
};

/** Only the ids of files put on a mail go to the server. */
const withUploadIds = <T extends { uploads?: MailUpload[] }>({ uploads, ...rest }: T) => ({
  ...rest,
  uploads: (uploads ?? []).map((one) => one.id),
});

const peopleOf = (addresses: string[] | undefined) =>
  (addresses ?? []).map((address) => ({ address: address.toLowerCase(), name: '' }));

export function useReplyMail(
  workspaceId: string,
  threadId: string,
  me: MailMessage['from'],
  /** The mailbox's, under the words as the server puts it (`withSignature`). */
  signature?: string | null,
) {
  const queryClient = useQueryClient();
  const key = mailKeys.thread(workspaceId, threadId);
  return useMutation({
    mutationFn: (input: MailReplyInput) =>
      api.post<MailMessage>(`/mail/threads/${threadId}/reply`, withUploadIds(input)),
    onMutate: ({ text, to, cc, bcc, uploads }) => {
      const id = `${PENDING}${crypto.randomUUID()}`;
      queryClient.setQueryData<MailThread>(key, (thread) =>
        thread
          ? {
              ...thread,
              messages: [
                ...thread.messages,
                {
                  id,
                  from: me,
                  to: peopleOf(to),
                  cc: peopleOf(cc),
                  ...(bcc?.length ? { bcc: peopleOf(bcc) } : {}),
                  subject: '',
                  text: withSignature(text, signature),
                  sentAt: new Date().toISOString(),
                  outgoing: true,
                  auth: 'pass',
                  attachments: uploads ?? [],
                },
              ],
            }
          : thread,
      );
      return { id };
    },
    onSuccess: (message, _input, context) =>
      queryClient.setQueryData<MailThread>(key, (thread) =>
        thread
          ? {
              ...thread,
              messages: thread.messages.map((each) => (each.id === context.id ? message : each)),
            }
          : thread,
      ),
    onError: (_error, _input, context) =>
      queryClient.setQueryData<MailThread>(key, (thread) =>
        thread && context
          ? { ...thread, messages: thread.messages.filter((each) => each.id !== context.id) }
          : thread,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.threads(workspaceId) }),
  });
}

export const useSendMail = (workspaceId: string) =>
  useMailChange(
    workspaceId,
    (
      input: MailRecipients & {
        accountId: string;
        subject: string;
        text: string;
        /** Its words with fonts, colours and places – its HTML part (`text` its plain one). */
        html?: string;
        delay: number;
        forward?: { threadId: string; messageId: string };
        uploads?: MailUpload[];
      },
    ) =>
      api.post<{ threadId: string; message: MailMessage }>(
        `/workspaces/${workspaceId}/mail/send`,
        withUploadIds(input),
      ),
  );

/** What a mail taken back out of the outbox said – for its field again. */
interface MailTakenBack extends MailRecipients {
  text: string;
  /** Its words as written with fonts and colours; `null`: `text` alone. */
  html: string | null;
  /** Its files, back on the mail being written. */
  uploads: MailUpload[];
  subject: string;
  threadGone: boolean;
  /** The signature that went under it (`null`: none, or one no longer kept). */
  signatureId: string | null;
}

/** Takes a mail back out of the outbox before it goes: gone from the conversation at once. */
export function useTakeBackMail(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, messageId }: { threadId: string; messageId: string }) =>
      apiRequest<MailTakenBack>(`/mail/threads/${threadId}/messages/${messageId}/outbox`, {
        method: 'DELETE',
      }),
    onMutate: ({ threadId, messageId }) =>
      queryClient.setQueryData<MailThread>(mailKeys.thread(workspaceId, threadId), (thread) =>
        thread
          ? { ...thread, messages: thread.messages.filter((each) => each.id !== messageId) }
          : thread,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** A mail that did not go: out again right away – on its way at once. */
export function useSendMailAgain(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, messageId }: { threadId: string; messageId: string }) =>
      api.post<void>(`/mail/threads/${threadId}/messages/${messageId}/outbox/retry`),
    onMutate: ({ threadId, messageId }) =>
      queryClient.setQueryData<MailThread>(mailKeys.thread(workspaceId, threadId), (thread) =>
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
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** Puts a file on a mail being written from this mailbox – `onProgress` from 0 to 1. */
export const uploadMailFile = (
  accountId: string,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) => {
  const form = new FormData();
  form.append('file', file);
  return uploadWithProgress<MailUpload>(
    `/mail/accounts/${accountId}/uploads`,
    form,
    onProgress,
    signal,
  );
};

/** Takes a file off a mail being written – gone on the server too (never awaited by the field). */
export const dropMailUpload = (uploadId: string) =>
  apiRequest<void>(`/mail/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => undefined);

export const useMailRules = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.rules(workspaceId),
    queryFn: () => api.get<MailRule[]>(`/workspaces/${workspaceId}/mail/rules`),
  });

/**
 * A rule for the sender of a conversation's latest mail: the server places its conversations
 * (blocked to spam, trusted out of it), the lists follow.
 */
export function useAddMailRule(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      kind,
      match,
    }: {
      threadId: string;
      kind: MailRuleKind;
      match: MailRuleMatch;
    }) => api.post<MailRuleAdded>(`/mail/threads/${threadId}/rule`, { kind, match }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/**
 * A sender's label set („Label“ in a row's menu): every row of that sender shows it at once;
 * `null` hands it back to the rules (what they say comes with the list's next fetch).
 */
export function useSetSenderLabel(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      threadId,
      messageId,
      label,
    }: {
      threadId: string;
      messageId?: string | undefined;
      address: string;
      label: string | null;
    }) =>
      api.put<{ label: string | null }>(`/mail/threads/${threadId}/label`, { label, messageId }),
    onMutate: ({ address, label }) => {
      if (label)
        updateMailLists(queryClient, workspaceId, (list) =>
          list.map((one) =>
            (one.messageId ? one.person.address : one.ruleSender?.address)?.toLowerCase() ===
            address.toLowerCase()
              ? { ...one, label, labelSet: true }
              : one,
          ),
        );
      // The open conversations' mails of that sender too (the open mail's menu).
      if (label)
        queryClient.setQueriesData<MailThread>(
          { queryKey: [...mailKeys.all(workspaceId), 'thread'] },
          (thread) =>
            thread && {
              ...thread,
              messages: thread.messages.map((one) =>
                !one.outgoing && one.from.address.toLowerCase() === address.toLowerCase()
                  ? { ...one, label, labelSet: true }
                  : one,
              ),
            },
        );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** A rule gone at once: its sender's mails stay where they lie, their mark goes. */
export function useDeleteMailRule(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ruleId: string) => api.delete(`/mail/rules/${ruleId}`),
    onMutate: (ruleId) => {
      queryClient.setQueryData<MailRule[]>(mailKeys.rules(workspaceId), (rules) =>
        rules?.filter((one) => one.id !== ruleId),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailKeys.all(workspaceId) }),
  });
}

/** One's mailboxes' pictures over their page's head, by the mailbox's id. */
export const useMailboxCovers = (workspaceId: string) =>
  useQuery({
    queryKey: mailKeys.covers(workspaceId),
    queryFn: () => api.get<MailboxCovers>(`/workspaces/${workspaceId}/mail/covers`),
    enabled: workspaceId !== '',
    staleTime: 5 * 60_000,
  });

/**
 * A mailbox's picture picked (a file) or dropped (`null`): there at once – the picked file shown
 * from the browser till the server's drawing of it comes; refused, as it was.
 */
export function useSetMailboxCover(workspaceId: string) {
  const queryClient = useQueryClient();
  const key = mailKeys.covers(workspaceId);
  return useMutation({
    mutationFn: ({
      accountId,
      file,
      preset,
    }: {
      accountId: string;
      file: File | null;
      /** One of the app's own banners instead of a file (`MailboxCover.preset`). */
      preset?: string;
    }) => {
      if (preset) {
        const form = new FormData();
        form.append('preset', preset);
        return apiRequest<MailboxCover>(`/mail/accounts/${accountId}/cover`, {
          method: 'PUT',
          body: form,
        });
      }
      if (!file)
        return apiRequest<void>(`/mail/accounts/${accountId}/cover`, { method: 'DELETE' }).then(
          () => null,
        );
      const form = new FormData();
      form.append('file', file);
      return apiRequest<MailboxCover>(`/mail/accounts/${accountId}/cover`, {
        method: 'PUT',
        body: form,
      });
    },
    onMutate: async ({ accountId, file, preset }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<MailboxCovers>(key);
      // A banner of ours: shown at once, as the server will keep it.
      if (preset) {
        queryClient.setQueryData<MailboxCovers>(key, (covers = {}) => ({
          ...covers,
          [accountId]: { url: `/covers/${preset}-hell.webp`, dark: null, preset },
        }));
        return { before, shown: null };
      }
      // An iPhone's photo (HEIC) not every browser shows: the one before till the server's.
      if (file && /\.hei[cf]$|image\/hei[cf]/i.test(`${file.name} ${file.type}`))
        return { before, shown: null };
      const shown = file ? URL.createObjectURL(file) : null;
      queryClient.setQueryData<MailboxCovers>(key, (covers = {}) => {
        const { [accountId]: _was, ...rest } = covers;
        // Its tone not yet measured: the page's own till the server's answer.
        return shown ? { ...rest, [accountId]: { url: shown, dark: null } } : rest;
      });
      return { before, shown };
    },
    onSuccess: (cover, { accountId }) =>
      queryClient.setQueryData<MailboxCovers>(key, (covers = {}) => {
        const { [accountId]: _was, ...rest } = covers;
        return cover ? { ...rest, [accountId]: cover } : rest;
      }),
    onError: (_error, _input, context) => queryClient.setQueryData(key, context?.before),
    onSettled: (_data, _error, _input, context) => {
      // The server's picture has loaded by then or will from its own link.
      if (context?.shown) setTimeout(() => URL.revokeObjectURL(context.shown!), 60_000);
    },
  });
}
