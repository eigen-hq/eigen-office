import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/** The choices for how long the app's own movements take, in ms (0: none). */
export const MOTION_MS = [0, 200, 400, 700] as const;
export type MotionMs = (typeof MOTION_MS)[number];

/**
 * How long the app's own movements take – rows growing in and shrinking away, a list sliding to
 * another folder – kept in this browser (`/einstellungen` → Darstellung, the user, 2026-12-21).
 * 400 ms unless changed; the device's „Bewegung reduzieren“ stops them either way.
 */
const store = createStoredStore<MotionMs>({
  key: 'slider.motionMs',
  parse: (value) => (MOTION_MS.includes(value as MotionMs) ? (value as MotionMs) : 400),
  fallback: 400,
  crossTab: true,
});

export function useMotionMs(): MotionMs {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function storeMotionMs(ms: MotionMs): void {
  store.set(ms);
}
