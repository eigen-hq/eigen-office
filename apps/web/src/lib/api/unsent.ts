import {
  useMutation,
  useQueryClient,
  type MutateOptions,
  type QueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { ApiError, currentAccount } from '../api-client';
import { pagesToMake } from '../kept-pages';
import { dropUnsent, isKeptUnsent, keepUnsent, keptUnsent, type Unsent } from '../kept-unsent';
import { dropFile, heldFile, keepFile, keptFile, sweepFiles } from '../kept-files';
import { t } from '../i18n';
import { retryDelay, sendOutcome } from '../outbox';
import { showToast } from '../toast';

/*
 * What must not get lost on its way – messages, mails, changes to to-dos. TanStack's mutations
 * send it, one after the other per `scope`, again and again while the server is out of reach; beside them
 * each one is kept in this browser until the server has it (`lib/kept-unsent.ts`) and goes on
 * after a reload (`restoreUnsent`). What waits is laid over what the server's lists say
 * (`waitingUnsent`), so an answer from before does not take it away. What names something that is
 * itself still on its way – a file in a folder just made, a message with its attachment – goes
 * after it (`namedFirst`).
 */

interface UnsentKind<Args, Input extends object, Answer> {
  name: string;
  /** Those of one scope go one after the other, in the order they were made. */
  scope: (args: Args) => string;
  /** Its own id, where it names one. */
  idOf?: (input: Input) => string | undefined;
  /** Sent more than once if an answer got lost: the server has to take it as one (`entry.id`). */
  send: (entry: Unsent<Args, Input>) => Promise<Answer>;
  /** Shows it at once – again after a reload. */
  show: (queryClient: QueryClient, entry: Unsent<Args, Input>) => void;
  sent: (queryClient: QueryClient, entry: Unsent<Args, Input>, answer: Answer) => void;
  /** The server's answer for good. */
  refused: (queryClient: QueryClient, entry: Unsent<Args, Input>, error: Error) => void;
  /** The file it brings along, by what its bytes are kept under (`keepUnsentFile`). */
  fileOf?: (input: Input) => string | undefined;
  /** Refused, it stays with why – until sent again or thrown away (`discardUnsent`). */
  keepsRefused?: boolean;
  /**
   * Shown by laying `show` over whatever of these is read (the start of their keys), kept from
   * before or anew (`watchUnsent`) – doing it twice changes nothing. Without: its lists lay it
   * themselves.
   */
  over?: readonly string[];
}

/** Every kind by its name, for what is found after a reload. */
const kinds = new Map<string, UnsentKind<unknown, object, unknown>>();

export function unsentKind<Args, Input extends object, Answer>(
  kind: UnsentKind<Args, Input, Answer>,
): UnsentKind<Args, Input, Answer> {
  kinds.set(kind.name, kind as unknown as UnsentKind<unknown, object, unknown>);
  return kind;
}

/**
 * A change in the usual way: laid over what is read of `over` until the server has it, refused it
 * says why – here: after a reload nobody else is there to (a toast said twice is one).
 */
export const unsentChange = <Args, Input extends object, Answer = unknown>({
  placed,
  settle,
  undone,
  quiet,
  ...kind
}: Pick<
  UnsentKind<Args, Input, Answer>,
  'name' | 'scope' | 'idOf' | 'fileOf' | 'keepsRefused' | 'send' | 'show'
> & {
  over: readonly string[];
  /** Puts the server's answer where it belongs. */
  placed?: (queryClient: QueryClient, entry: Unsent<Args, Input>, answer: Answer) => void;
  /** Asks anew for what it changed: refused, or the last of its line through. */
  settle: (queryClient: QueryClient, args: Args) => void;
  /** Refused: takes back what `settle` does not ask for. */
  undone?: (queryClient: QueryClient, entry: Unsent<Args, Input>) => void;
  /** Not done by hand, or said by who asked for it: refused, nothing is said here. */
  quiet?: (input: Input, id: string) => boolean;
}) => {
  const line = kind.scope;
  /** What its line asks for anew at its end: each kind's own, once. */
  const asks = (queryClient: QueryClient, args: Args) => {
    const at = line(args);
    const due = owed.get(at) ?? new Map<string, () => void>();
    owed.set(
      at,
      due.set(kind.name, () => settle(queryClient, args)),
    );
    if ([...waiting.values()].some((each) => each.refused === undefined && lineOf(each) === at))
      return;
    owed.delete(at);
    due.forEach((ask) => ask());
  };
  return unsentKind<Args, Input, Answer>({
    ...kind,
    sent: (queryClient, entry, answer) => {
      placed?.(queryClient, entry, answer);
      layUnsent(queryClient, kind.over);
      asks(queryClient, entry.args);
    },
    refused: (queryClient, entry, error) => {
      if (!quiet?.(entry.input, entry.id)) showToast(error.message, 'danger');
      undone?.(queryClient, entry);
      settle(queryClient, entry.args);
      asks(queryClient, entry.args);
    },
  });
};

/** Lines not through yet, with what is to be asked for anew once they are. */
const owed = new Map<string, Map<string, () => void>>();
const lineOf = (entry: Unsent) => kinds.get(entry.kind)?.scope(entry.args);

/** Deleted, or not there any more: deleted the first time, the answer lost. */
export const goneIsDone = (deleting: Promise<unknown>) =>
  deleting.catch((error: unknown) => {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  });

/** Lays what waits over what is held, in the order it was done. */
function layUnsent(queryClient: QueryClient, over: readonly string[]) {
  for (const entry of [...waiting.values()]) {
    const kind = kinds.get(entry.kind);
    if (kind?.over?.some((root) => over.includes(root)))
      kind.show(queryClient, entry as Unsent<unknown, object>);
  }
}

/**
 * A list asked for with the server out of reach, nothing of it ever kept: begun empty, so what is
 * done to it now shows. Else what is there – `undefined`: not read yet, it is laid over once it is.
 */
export function heldList<T>(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
): T[] | undefined {
  // Not `onlineManager`: loaded without a connection, the page believes it has one.
  const { data, error } = queryClient.getQueryState<T[]>(queryKey) ?? {};
  if (data) return data;
  return error instanceof ApiError && sendOutcome(error) === 'unreachable' ? [] : undefined;
}

/** Every answer read has what waits laid over it before anyone sees it. */
export function watchUnsent(queryClient: QueryClient): void {
  queryClient.getQueryCache().subscribe((event) => {
    if (waiting.size === 0 || event.type !== 'updated') return;
    if (event.action.type !== 'success' || event.action.manual) return;
    layUnsent(queryClient, [String(event.query.queryKey[0])]);
  });
}

/** This tab's: on their way or refused, in the order they were made. */
const waiting = new Map<string, Unsent>();
/** The entry a mutation's input belongs to. */
const entries = new WeakMap<object, Unsent>();
/** By entry: the server's failed answers so far (`sendOutcome`). */
const failures = new Map<string, number>();
/** What became of a try, by its error. */
const outcomes = new WeakMap<object, ReturnType<typeof sendOutcome>>();

/** From before a reload: whoever asked for it is not there any more to hear the answer. */
const restored = new Set<string>();
export const isRestored = (id: string): boolean => restored.has(id);

export const waitingUnsent = (): readonly Unsent[] => [...waiting.values()];

/** With a request on its way just now: what becomes of it is not known. */
const flying = new Set<string>();

/** Being taken back on the server just now (`takeBackUnsent`): not sent again meanwhile. */
const heldBack = new Set<string>();

/** Sent before and not answered: the server may have it as it was. */
export const maybeSent = (id: string): boolean => {
  const entry = waiting.get(id);
  return !!entry?.tried && entry.refused === undefined;
};

/** Taken back before it went: nobody is told, nothing is shown of it. */
class WithdrawnError extends Error {}
export const isWithdrawn = (error: unknown): boolean => error instanceof WithdrawnError;

/** What waits is changed before it goes; `null`: it is on its way just now, or gone. */
export function changeUnsent<Args, Input extends object>(
  id: string,
  change: Partial<Input>,
): Unsent<Args, Input> | null {
  const entry = waiting.get(id) as Unsent<Args, Input> | undefined;
  if (!entry || flying.has(id)) return null;
  // The same object: its mutation holds it.
  Object.assign(entry.input, change);
  keep(entry);
  return entry;
}

/**
 * Takes back what waits, never sent then; `null`: it is on its way just now, or gone. The server may
 * have it all the same (`tried`): that is the caller's to undo.
 */
export function withdrawUnsent<Args, Input>(id: string): Unsent<Args, Input> | null {
  const entry = waiting.get(id) as Unsent<Args, Input> | undefined;
  if (!entry || flying.has(id)) return null;
  discardUnsent(id);
  return entry;
}

/**
 * Takes back what must not go out twice: from the server first (`undo`, `null`: it is not there),
 * where it may have it. Throws where that cannot be asked – it waits on then. `null`: it is on its
 * way just now, or gone.
 */
export async function takeBackUnsent<T>(
  id: string,
  undo: () => Promise<T | null>,
): Promise<{ there: T | null } | null> {
  const entry = waiting.get(id);
  if (!entry || flying.has(id) || heldBack.has(id)) return null;
  if (!entry.tried) {
    discardUnsent(id);
    return { there: null };
  }
  heldBack.add(id);
  try {
    const there = await undo();
    discardUnsent(id);
    return { there };
  } finally {
    heldBack.delete(id);
  }
}

let last = 0;
/** Now – later than the one before, made within the same millisecond. */
const nextAt = () => (last = Math.max(last + 1, Date.now()));

let full = false;
function keep(entry: Unsent) {
  waiting.set(entry.id, entry);
  const account = currentAccount();
  if (!account || keepUnsent(account, entry) || full) return;
  // Said once: with a connection it is through in a moment.
  full = true;
  showToast(
    t('Im Browser ist kein Platz: Lass diese Seite offen, bis alles gesendet ist.'),
    'danger',
  );
}

/** Sent, or thrown away: not kept any more. `fileStays`: refused, its bytes may go once more. */
export function discardUnsent(id: string, fileStays = false): void {
  const entry = waiting.get(id);
  waiting.delete(id);
  failures.delete(id);
  const account = currentAccount();
  if (account) dropUnsent(account, id);
  const file = entry && kinds.get(entry.kind)?.fileOf?.(entry.input as object);
  if (account && file && !fileStays) dropFile(account, file);
  lines.delete(id);
  through.get(id)?.forEach((go) => go());
  through.delete(id);
}

/** The files it names that were refused: their bytes are here still, it is not whole without them. */
const refusedFiles = (input: object): Unsent[] => {
  const files = [...waiting.values()].filter(
    (each) => each.refused !== undefined && kinds.get(each.kind)?.fileOf,
  );
  if (files.length === 0) return [];
  const named = JSON.stringify(input);
  return files.filter((each) => named.includes(each.id));
};

/** One refused thrown away by hand, the files it brought with it. */
export function discardWithFiles(id: string): void {
  const entry = waiting.get(id);
  if (entry) refusedFiles(entry.input as object).forEach((file) => discardUnsent(file.id));
  discardUnsent(id);
}

/** Whether one of these files waits here still: what names it goes behind it, not past it. */
export const filesWait = (files: readonly { id: string }[] = []): boolean =>
  files.some(({ id }) => waiting.has(id));

/** Who waits for an entry to be gone: sent, refused, thrown away. */
const through = new Map<string, (() => void)[]>();
const untilThrough = (id: string) =>
  new Promise<void>((resolve) => through.set(id, [...(through.get(id) ?? []), resolve]));

const soon = () => new Promise((resolve) => setTimeout(resolve, 1000));

/** Resolves once nothing on its way goes by one of these ids any more, here or in another tab. */
export async function untilSent(ids: readonly (string | null | undefined)[]): Promise<void> {
  const account = currentAccount();
  const elsewhere = (id: string) =>
    !waiting.has(id) &&
    !!account &&
    keptUnsent(account).some((entry) => entry.id === id && entry.refused === undefined);
  for (const id of ids) {
    if (!id) continue;
    if (waiting.has(id) && waiting.get(id)?.refused === undefined) await untilThrough(id);
    while (elsewhere(id)) await soon();
  }
}

/** A page made here without a connection that it names: nothing can be done to that on the server yet. */
const pageNamed = (input: object): string | undefined => {
  const account = currentAccount();
  const pages = account ? pagesToMake(account) : [];
  if (pages.length === 0) return undefined;
  const named = JSON.stringify(input);
  return pages.find(({ id }) => named.includes(id))?.id;
};

/** What it names was made before it, in another line maybe, and is not there yet: that one first. */
async function namedFirst(entry: Unsent): Promise<void> {
  while (pageNamed(entry.input as object)) await soon();
  const named = JSON.stringify([entry.args, entry.input]);
  const account = currentAccount();
  await untilSent(
    // Another tab's too.
    [...waiting.values(), ...(account ? keptUnsent(account) : [])]
      .filter(
        (each) =>
          each.at < entry.at &&
          named.includes(each.id) &&
          // Taken over from a tab that is gone it stands behind this one: it would wait forever.
          (!lines.has(each.id) || lines.get(each.id) !== lines.get(entry.id)),
      )
      .map((each) => each.id),
  );
}
/** By entry: the line it is sent in (`scope`). */
const lines = new Map<string, string>();

/**
 * Keeps a file's bytes for the entry that brings it (`fileOf`): before the entry is made, for
 * without them it is worth nothing. Throws, in words, where the browser has no room.
 */
export async function keepUnsentFile(id: string, file: File): Promise<void> {
  const account = currentAccount();
  try {
    if (!account) throw new Error('Nobody is signed in');
    await keepFile(account, id, file);
  } catch {
    throw new Error(
      t('„{{name}}“ kann ohne Verbindung nicht warten: Im Browser ist kein Platz.', {
        name: file.name,
      }),
    );
  }
}

/** The file of an entry, for its `send`. */
export async function unsentFile(id: string): Promise<File> {
  const account = currentAccount();
  const file = heldFile(id) ?? (account && (await keptFile(account, id)));
  if (!file) throw new Error(t('Eine Datei ist nicht mehr da: Der Browser hat sie gelöscht.'));
  return file;
}

/** Out of reach this long at most between two tries: the server back, it goes soon. */
const AGAIN_MS = 10_000;

function sending<Args, Input extends object, Answer>(
  queryClient: QueryClient,
  kind: UnsentKind<Args, Input, Answer>,
  args: Args,
  /** What is done to a page not there yet waits in a line of its own: the page may be waiting for this one. */
  page?: string,
): UseMutationOptions<Answer, Error, Input> {
  const entryOf = (input: Input) => entries.get(input) as Unsent<Args, Input>;
  const line = `unsent ${page ? `page:${page}` : kind.scope(args)}`;
  return {
    // Its own key: TanStack hands one on its way the hook's new options otherwise.
    mutationKey: ['unsent', kind.name, kind.scope(args)],
    scope: { id: line },
    // Without a connection it waits; every other change fails at once (`app/query-client.ts`).
    networkMode: 'online',
    onMutate: (input) => {
      const known = entries.get(input) as Unsent<Args, Input> | undefined;
      // Its files first, once more.
      if (!known) refusedFiles(input).forEach((file) => sendUnsentAgain(queryClient, file.id));
      const entry = known ?? {
        id: kind.idOf?.(input) ?? crypto.randomUUID(),
        kind: kind.name,
        at: nextAt(),
        tab: TAB,
        args,
        input,
      };
      entries.set(input, entry);
      lines.set(entry.id, line);
      holdTab();
      // Sent again, it is the latest.
      waiting.delete(entry.id);
      keep(entry);
      kind.show(queryClient, entry);
    },
    mutationFn: async (input) => {
      const entry = entryOf(input);
      if (waiting.has(entry.id)) await namedFirst(entry);
      while (heldBack.has(entry.id)) await soon();
      if (!waiting.has(entry.id)) throw new WithdrawnError();
      const [missing] = refusedFiles(input);
      if (missing) throw new Error(missing.refused);
      flying.add(entry.id);
      // Written down before it goes: the page may be gone before the answer.
      if (navigator.onLine && !entry.tried) {
        entry.tried = true;
        keep(entry);
      }
      try {
        return await kind.send(entry);
      } catch (error) {
        const tries = (failures.get(entry.id) ?? 0) + 1;
        // Anything but an answer of the server's is a fault of ours: not tried forever.
        const outcome = error instanceof ApiError ? sendOutcome(error, tries) : 'refused';
        // Too many at once (429) is no failure.
        if (outcome === 'retry' && (error as ApiError).status !== 429)
          failures.set(entry.id, tries);
        // Said no, in so many words: it is not there.
        if (outcome === 'refused' && error instanceof ApiError && error.status < 500)
          entry.tried = false;
        const said = error instanceof Error ? error : new Error(String(error));
        outcomes.set(said, outcome);
        throw said;
      } finally {
        flying.delete(entry.id);
      }
    },
    retry: (_count, error) => {
      const outcome = outcomes.get(error);
      return outcome === 'unreachable' || outcome === 'retry';
    },
    retryDelay: (count) => Math.min(AGAIN_MS, retryDelay(count + 1)),
    onSuccess: (answer, input) => {
      const entry = entryOf(input);
      discardUnsent(entry.id);
      kind.sent(queryClient, entry, answer);
    },
    onError: (error, input) => {
      if (isWithdrawn(error)) return;
      // The session ended: kept until its account is signed in again.
      if (outcomes.get(error) === 'signedOut') return;
      const entry = entryOf(input);
      const account = currentAccount();
      const kept = !account || isKeptUnsent(account, entry.id);
      // Signed out meanwhile, nothing of it is written again.
      const stays = !!kind.keepsRefused && kept;
      discardUnsent(entry.id, stays);
      if (stays) keep({ ...entry, refused: error.message });
      kind.refused(queryClient, entry, error);
    },
  };
}

/** Sends one of its kind from where no hook knew yet what it is about (`useUnsent`). */
export const startUnsent = <Args, Input extends object, Answer>(
  queryClient: QueryClient,
  kind: UnsentKind<Args, Input, Answer>,
  args: Args,
  input: Input,
): Promise<Answer> =>
  queryClient
    .getMutationCache()
    .build(queryClient, sending(queryClient, kind, args, pageNamed(input)))
    .execute(input);

/** Sends one of its kind: shown at once, kept until the server has it. */
export function useUnsent<Args, Input extends object, Answer>(
  kind: UnsentKind<Args, Input, Answer>,
  args: Args,
) {
  const queryClient = useQueryClient();
  const mutation = useMutation(sending(queryClient, kind, args));
  const latest = useRef(args);
  useLayoutEffect(() => {
    latest.current = args;
  });
  const { mutate: send, mutateAsync: sendAsync } = mutation;
  /** Not in its scope's line: it names a page that is to be made first. */
  const aside = useCallback(
    (input: Input) => {
      const page = pageNamed(input);
      return page
        ? queryClient
            .getMutationCache()
            .build(queryClient, sending(queryClient, kind, latest.current, page))
            .execute(input)
        : null;
    },
    [kind, queryClient],
  );
  type Then = MutateOptions<Answer, Error, Input>;
  const mutateAsync = useCallback(
    (input: Input, then?: Then): Promise<Answer> =>
      aside(input) ?? (sendAsync as (input: Input, then?: Then) => Promise<Answer>)(input, then),
    [aside, sendAsync],
  );
  const mutate = useCallback(
    (input: Input, then?: Then): void => {
      const waits = aside(input);
      if (waits) waits.catch(() => {});
      else (send as (input: Input, then?: Then) => void)(input, then);
    },
    [aside, send],
  );
  return { ...mutation, mutate, mutateAsync };
}

/** This page load. It sends its own; others take them once it is gone (`restoreUnsent`). */
const TAB = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
const lockOf = (tab: string) => `slider-unsent:${tab}`;
let held = false;
/** Held while the page lives: whoever gets it knows it is gone. */
function holdTab() {
  if (held) return;
  held = true;
  if (typeof navigator !== 'undefined')
    navigator.locks?.request(lockOf(TAB), () => new Promise(() => {})).catch(() => {});
}

/** The page goes, nothing can be sent now: the next one sends it (`restoreUnsent`). */
export function leaveUnsent<Args, Input extends object>(
  { name }: { name: string },
  args: Args,
  input: Input,
): void {
  holdTab();
  keep({ id: crypto.randomUUID(), kind: name, at: nextAt(), tab: TAB, args, input });
}

/** Sends an entry kept from before – shown anew, in the line of its scope. */
function go(queryClient: QueryClient, entry: Unsent): void {
  const kind = kinds.get(entry.kind);
  if (!kind) return;
  entries.set(entry.input as object, entry);
  queryClient
    .getMutationCache()
    .build(queryClient, sending(queryClient, kind, entry.args, pageNamed(entry.input as object)))
    .execute(entry.input as object)
    .catch(() => {});
}

/** „Erneut senden“: one refused goes once more. */
export function sendUnsentAgain(queryClient: QueryClient, id: string): void {
  const entry = waiting.get(id);
  if (entry?.refused === undefined) return;
  // Its files first.
  refusedFiles(entry.input as object).forEach((file) => {
    if (file.id !== id) sendUnsentAgain(queryClient, file.id);
  });
  const { refused: _, ...again } = entry;
  // The latest: nothing of its line that names it may wait for it.
  go(queryClient, { ...again, at: nextAt() });
}

const watched = new Set([TAB]);

/**
 * Goes on with what pages before this one left unsent, once it is known who is signed in: at once
 * where the page is gone, else as it goes (another tab sends its own). Returns how to stop
 * looking for more.
 */
export function restoreUnsent(queryClient: QueryClient, account: string): () => void {
  holdTab();
  const take = async (tab: string) => {
    const left = keptUnsent(account).filter((entry) => entry.tab === tab);
    // At hand before anything is shown of them.
    for (const { kind, input } of left) {
      const file = kinds.get(kind)?.fileOf?.(input as object);
      if (file) await keptFile(account, file);
    }
    for (const entry of left) {
      const kind = kinds.get(entry.kind);
      // Of a release long gone.
      if (!kind) {
        dropUnsent(account, entry.id);
        continue;
      }
      const mine = { ...entry, tab: TAB };
      last = Math.max(last, mine.at);
      restored.add(mine.id);
      keep(mine);
      if (mine.refused !== undefined) kind.show(queryClient, mine as Unsent<unknown, object>);
      else go(queryClient, mine);
    }
  };
  const look = () => {
    for (const { tab } of keptUnsent(account)) {
      if (watched.has(tab)) continue;
      watched.add(tab);
      // No locks (an insecure origin): taken at once – sent twice at worst, taken as one.
      if (navigator.locks) navigator.locks.request(lockOf(tab), () => take(tab)).catch(() => {});
      else void take(tab);
    }
  };
  look();
  void sweepFiles(
    account,
    new Set(
      keptUnsent(account).flatMap(
        ({ kind, input }) => kinds.get(kind)?.fileOf?.(input as object) ?? [],
      ),
    ),
  );
  window.addEventListener('storage', look);
  return () => window.removeEventListener('storage', look);
}
