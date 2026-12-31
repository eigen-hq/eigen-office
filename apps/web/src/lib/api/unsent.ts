import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { ApiError, currentAccount } from '../api-client';
import { dropUnsent, isKeptUnsent, keepUnsent, keptUnsent, type Unsent } from '../kept-unsent';
import { retryDelay, sendOutcome } from '../outbox';
import { showToast } from '../toast';

/*
 * What must not get lost on its way – messages, mails, changes to to-dos. TanStack's mutations
 * send it, one after the other per `scope`, again and again while the server is out of reach; beside them
 * each one is kept in this browser until the server has it (`lib/kept-unsent.ts`) and goes on
 * after a reload (`restoreUnsent`). What waits is laid over what the server's lists say
 * (`waitingUnsent`), so an answer from before does not take it away.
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
}: Pick<UnsentKind<Args, Input, Answer>, 'name' | 'scope' | 'idOf' | 'send' | 'show'> & {
  over: readonly string[];
  /** Puts the server's answer where it belongs. */
  placed?: (queryClient: QueryClient, entry: Unsent<Args, Input>, answer: Answer) => void;
  /** Asks anew for what it changed: refused, or the last of its line through. */
  settle: (queryClient: QueryClient, args: Args) => void;
  /** Refused: takes back what `settle` does not ask for. */
  undone?: (queryClient: QueryClient, entry: Unsent<Args, Input>) => void;
  /** Not done by hand: refused, nothing is said. */
  quiet?: (input: Input) => boolean;
}) => {
  const line = kind.scope;
  return unsentKind<Args, Input, Answer>({
    ...kind,
    sent: (queryClient, entry, answer) => {
      placed?.(queryClient, entry, answer);
      layUnsent(queryClient, kind.over);
      const waits = [...waiting.values()].some(
        (each) =>
          each.refused === undefined && kinds.get(each.kind)?.scope(each.args) === line(entry.args),
      );
      if (!waits) settle(queryClient, entry.args);
    },
    refused: (queryClient, entry, error) => {
      if (!quiet?.(entry.input)) showToast(error.message, 'danger');
      undone?.(queryClient, entry);
      settle(queryClient, entry.args);
    },
  });
};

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

/** Takes back what waits, never sent then; `null`: it is on its way just now, or gone. */
export function withdrawUnsent<Args, Input>(id: string): Unsent<Args, Input> | null {
  const entry = waiting.get(id) as Unsent<Args, Input> | undefined;
  if (!entry || flying.has(id)) return null;
  discardUnsent(id);
  return entry;
}

let last = 0;
/** Now – later than the one before, made within the same millisecond. */
const nextAt = () => (last = Math.max(last + 1, Date.now()));

function keep(entry: Unsent) {
  waiting.set(entry.id, entry);
  const account = currentAccount();
  if (account) keepUnsent(account, entry);
}

/** Sent, or thrown away: not kept any more. */
export function discardUnsent(id: string): void {
  waiting.delete(id);
  failures.delete(id);
  const account = currentAccount();
  if (account) dropUnsent(account, id);
}

/** Out of reach this long at most between two tries: the server back, it goes soon. */
const AGAIN_MS = 10_000;

function sending<Args, Input extends object, Answer>(
  queryClient: QueryClient,
  kind: UnsentKind<Args, Input, Answer>,
  args: Args,
): UseMutationOptions<Answer, Error, Input> {
  const entryOf = (input: Input) => entries.get(input) as Unsent<Args, Input>;
  return {
    // Its own key: TanStack hands one on its way the hook's new options otherwise.
    mutationKey: ['unsent', kind.name, kind.scope(args)],
    scope: { id: `unsent ${kind.scope(args)}` },
    // Without a connection it waits – as every other change does, only that one is not kept.
    networkMode: 'online',
    onMutate: (input) => {
      const known = entries.get(input) as Unsent<Args, Input> | undefined;
      const entry = known ?? {
        id: kind.idOf?.(input) ?? crypto.randomUUID(),
        kind: kind.name,
        at: nextAt(),
        tab: TAB,
        args,
        input,
      };
      entries.set(input, entry);
      holdTab();
      // Sent again, it is the latest.
      waiting.delete(entry.id);
      keep(entry);
      kind.show(queryClient, entry);
    },
    mutationFn: async (input) => {
      const entry = entryOf(input);
      if (!waiting.has(entry.id)) throw new WithdrawnError();
      flying.add(entry.id);
      try {
        return await kind.send(entry);
      } catch (error) {
        const tries = (failures.get(entry.id) ?? 0) + 1;
        // Anything but an answer of the server's is a fault of ours: not tried forever.
        const outcome = error instanceof ApiError ? sendOutcome(error, tries) : 'refused';
        if (outcome === 'retry') failures.set(entry.id, tries);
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
      discardUnsent(entry.id);
      // Signed out meanwhile, nothing of it is written again.
      if (kind.keepsRefused && kept) keep({ ...entry, refused: error.message });
      kind.refused(queryClient, entry, error);
    },
  };
}

/** Sends one of its kind: shown at once, kept until the server has it. */
export function useUnsent<Args, Input extends object, Answer>(
  kind: UnsentKind<Args, Input, Answer>,
  args: Args,
) {
  const queryClient = useQueryClient();
  return useMutation(sending(queryClient, kind, args));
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
    .build(queryClient, sending(queryClient, kind, entry.args))
    .execute(entry.input as object)
    .catch(() => {});
}

/** „Erneut senden“: one refused goes once more. */
export function sendUnsentAgain(queryClient: QueryClient, id: string): void {
  const entry = waiting.get(id);
  if (entry?.refused === undefined) return;
  const { refused: _, ...again } = entry;
  go(queryClient, again);
}

const watched = new Set([TAB]);

/**
 * Goes on with what pages before this one left unsent, once it is known who is signed in: at once
 * where the page is gone, else as it goes (another tab sends its own). Returns how to stop
 * looking for more.
 */
export function restoreUnsent(queryClient: QueryClient, account: string): () => void {
  holdTab();
  const take = (tab: string) => {
    for (const entry of keptUnsent(account)) {
      if (entry.tab !== tab) continue;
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
      else take(tab);
    }
  };
  look();
  window.addEventListener('storage', look);
  return () => window.removeEventListener('storage', look);
}
