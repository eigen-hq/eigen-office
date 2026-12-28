import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/** The choices for how long the app's own movements take, in ms – none without (the user, 2026-12-21). */
export const MOTION_MS = [150, 300, 500, 750, 1000] as const;
export type MotionMs = (typeof MOTION_MS)[number];
export const MOTION_MS_DEFAULT: MotionMs = 300;

/**
 * How long the app's own movements take – rows growing in and shrinking away, a list sliding to
 * another folder – kept in this browser („Einstellungen“ → Darstellung, the user, 2026-12-21).
 * 300 ms unless changed; the device's „Bewegung reduzieren“ stops them either way.
 */
const store = createStoredStore<MotionMs>({
  key: 'slider.motionMs',
  parse: (value) =>
    MOTION_MS.includes(value as MotionMs) ? (value as MotionMs) : MOTION_MS_DEFAULT,
  fallback: MOTION_MS_DEFAULT,
  crossTab: true,
});

/** The same outside a component. */
export const motionMs = (): MotionMs => store.getSnapshot();

export function useMotionMs(): MotionMs {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/**
 * One choice faster than `ms`, the fastest staying itself – the side bar's glide (the user,
 * 2026-12-21: „immer eins schneller als das, was eingestellt ist“).
 */
export function oneFaster(ms: MotionMs): MotionMs {
  return MOTION_MS[Math.max(0, MOTION_MS.indexOf(ms) - 1)]!;
}

/**
 * How long a finger holds until that counts (a row's menu, a line lifted): one choice slower than
 * the movements set, the slowest staying itself (the user, 2026-12-25). Also with „Bewegung
 * reduzieren“: it is a time to wait, no movement.
 */
export function holdMs(): MotionMs {
  return MOTION_MS[Math.min(MOTION_MS.length - 1, MOTION_MS.indexOf(motionMs()) + 1)]!;
}

export function storeMotionMs(ms: MotionMs): void {
  store.set(ms);
}
