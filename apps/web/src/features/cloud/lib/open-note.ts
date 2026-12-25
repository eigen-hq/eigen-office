import { useSyncExternalStore } from 'react';

/*
 * The note open beside its list, as it reads this moment: its row shows what is typed at once (the
 * user, 2026-12-25), before the file and the list from the server say so. The editor's text lies
 * outside React, so its row reads it as a store – that row alone is drawn again, not the page.
 */

interface OpenNote {
  id: string;
  /** What its heading or first line calls it; null: it keeps the name it has. */
  name: string | null;
  /** The top of its words. */
  words: string;
}

const notes = new Map<string, OpenNote>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const tell = () => {
  for (const listener of listeners) listener();
};

/** What the open note says now. */
export function showOpenNote(next: OpenNote) {
  const note = notes.get(next.id);
  if (note?.name === next.name && note.words === next.words) return;
  notes.set(next.id, next);
  tell();
}

/** Closed, and the list has read it since: its row shows the list's again – unless typed in anew. */
export function dropOpenNote(note: OpenNote) {
  if (notes.get(note.id) !== note) return;
  notes.delete(note.id);
  tell();
}

export const openNote = (id: string) => notes.get(id);

export const useOpenNote = (id: string) => useSyncExternalStore(subscribe, () => notes.get(id));
