import { useSyncExternalStore } from 'react';
import { surfaceSchema, type Surface } from '@slider/shared';
import { createStoredStore, type StoredStore } from '@/lib/storage';

/*
 * The AI's surfaces (prototype), kept in this browser per person and workspace: each with what it
 * stood as before (one step back each, „Rückgängig“), the one open, the latest first.
 */

/** Steps back kept per surface. */
const MAX_PAST = 20;
/** Surfaces kept: the oldest beyond goes. */
const MAX_SURFACES = 12;

export interface KeptSurface {
  id: string;
  surface: Surface;
  past: Surface[];
}
export interface KeptSurfaces {
  current: string;
  surfaces: KeptSurface[];
}

/** What a new surface starts as: a line on what it is for, one's to-dos, dates and work. */
export const startSurface = (): Surface => ({
  title: 'Neue Fläche',
  blocks: [
    {
      id: 'start',
      kind: 'text',
      w: 12,
      markdown:
        'Schreib oben, woran du arbeiten willst – etwa „Ich will im Projekt Müller weitermachen“. Die Fläche stellt sich darauf um. Klick einen Block an, um nach genau ihm zu fragen.',
    },
    { id: 'todos', kind: 'widget', widget: 'todos', w: 6 },
    { id: 'events', kind: 'widget', widget: 'events', w: 6 },
    { id: 'continue', kind: 'widget', widget: 'continue', w: 12 },
  ],
});

const newId = () => crypto.randomUUID().slice(0, 8);

const fresh = (): KeptSurfaces => {
  const id = newId();
  return { current: id, surfaces: [{ id, surface: startSurface(), past: [] }] };
};

/** What was kept, as far as it still reads – a surface that no longer does is left out. */
function parse(value: unknown): KeptSurfaces {
  const kept = value as Partial<KeptSurfaces> | null;
  const surfaces = (Array.isArray(kept?.surfaces) ? kept.surfaces : []).flatMap((each) => {
    const surface = surfaceSchema.safeParse(each?.surface);
    if (!surface.success || typeof each.id !== 'string') return [];
    const past = (Array.isArray(each.past) ? each.past : []).flatMap((step) => {
      const read = surfaceSchema.safeParse(step);
      return read.success ? [read.data] : [];
    });
    return [{ id: each.id, surface: surface.data, past }];
  });
  if (surfaces.length === 0) return fresh();
  const current = surfaces.some((each) => each.id === kept?.current)
    ? (kept?.current as string)
    : surfaces[0]!.id;
  return { current, surfaces };
}

const stores = new Map<string, StoredStore<KeptSurfaces>>();
function storeFor(workspaceId: string, userId: string) {
  const key = `eigen.ai-surface.${workspaceId}.${userId}`;
  let store = stores.get(key);
  if (!store) {
    store = createStoredStore({ key, parse, fallback: fresh(), crossTab: true });
    stores.set(key, store);
  }
  return store;
}

/** The person's surfaces in a workspace, and what changes them. */
export function useAiSurfaces(workspaceId: string, userId: string) {
  const store = storeFor(workspaceId, userId);
  const kept = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const open = kept.surfaces.find((each) => each.id === kept.current) ?? kept.surfaces[0]!;
  const change = (id: string, next: (each: KeptSurface) => KeptSurface) => {
    const now = store.getSnapshot();
    const found = now.surfaces.find((each) => each.id === id);
    if (!found) return;
    // The one changed goes first: the latest stand at the front.
    store.set({
      ...now,
      surfaces: [next(found), ...now.surfaces.filter((each) => each.id !== id)],
    });
  };
  return {
    kept,
    open,
    /** The surface as it is to stand now – the one before kept as a step back. */
    put: (id: string, surface: Surface) =>
      change(id, (each) => ({
        ...each,
        surface,
        past: [each.surface, ...each.past].slice(0, MAX_PAST),
      })),
    /** One step back; `false`: there is none. */
    undo: (id: string): boolean => {
      const found = store.getSnapshot().surfaces.find((each) => each.id === id);
      if (!found?.past.length) return false;
      change(id, (each) => ({ ...each, surface: each.past[0]!, past: each.past.slice(1) }));
      return true;
    },
    pick: (id: string) => store.set({ ...store.getSnapshot(), current: id }),
    /** A new surface, opened. */
    create: () => {
      const now = store.getSnapshot();
      const id = newId();
      store.set({
        current: id,
        surfaces: [{ id, surface: startSurface(), past: [] }, ...now.surfaces].slice(
          0,
          MAX_SURFACES,
        ),
      });
    },
  };
}
