import { useSyncExternalStore } from 'react';

/*
 * The workspace's own emoji where one is drawn – in a message, on a reaction, in the picker: their
 * pictures by name. A module store as `people-pictures.ts`: a conversation has hundreds of places
 * asking. Filled by `WorkspaceEmojiSync` while a workspace is open.
 */

export interface OwnEmoji {
  /** Its picture by its name (without the colons), in the list's order. */
  urls: ReadonlyMap<string, string>;
  /** Whether one may add another (the workspace's settings › „Emoji“). */
  canAdd: boolean;
}

const NONE: OwnEmoji = { urls: new Map(), canAdd: false };
let current = NONE;
const listeners = new Set<() => void>();

export function setOwnEmoji(next: OwnEmoji | null): void {
  current = next ?? NONE;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The open workspace's own emoji. */
export const useOwnEmoji = (): OwnEmoji =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  );
