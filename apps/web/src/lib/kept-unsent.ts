import { readJson, readString, writeJson, writeString } from './storage';

/**
 * What was sent and not answered yet – messages, to-dos –, kept in `localStorage` per account
 * until the server has it (`lib/api/unsent.ts`): one entry each, so two tabs never overwrite
 * each other's.
 */
export interface Unsent<Args = unknown, Input = unknown> {
  id: string;
  /** What it is (`unsentKind`). */
  kind: string;
  /** The order they were made in. */
  at: number;
  /** The tab that sends it. */
  tab: string;
  args: Args;
  input: Input;
  /** The server's answer for good: why not. It waits for „Erneut senden“ or „Löschen“. */
  refused?: string;
}

const PREFIX = 'slider.unsent:';
const keyOf = (account: string, id: string) => `${PREFIX}${account}:${id}`;

const parse = (value: unknown): Unsent | null => {
  const entry = value as Unsent | null;
  return typeof entry?.id === 'string' &&
    typeof entry.kind === 'string' &&
    typeof entry.tab === 'string' &&
    typeof entry.at === 'number' &&
    typeof entry.input === 'object'
    ? entry
    : null;
};

function keys(prefix: string): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).flatMap(
      (key) => (key?.startsWith(prefix) ? [key] : []),
    );
  } catch {
    return [];
  }
}

export const keepUnsent = (account: string, entry: Unsent) =>
  writeJson(keyOf(account, entry.id), entry);

export const isKeptUnsent = (account: string, id: string) =>
  readString(keyOf(account, id)) !== null;

export const dropUnsent = (account: string, id: string) => writeString(keyOf(account, id), null);

/** The account's, in the order they were made. */
export const keptUnsent = (account: string): Unsent[] =>
  keys(`${PREFIX}${account}:`)
    .flatMap((key) => readJson(key, parse, null) ?? [])
    .sort((a, b) => a.at - b.at);

/** Drops what who signed out left unsent. `null` – nobody did: it waits for its account. */
export function forgetUnsent(signedOut: null | 'everyone' | { userId: string }): void {
  if (signedOut === null) return;
  const prefix = signedOut === 'everyone' ? PREFIX : `${PREFIX}${signedOut.userId}:`;
  for (const key of keys(prefix)) writeString(key, null);
}
