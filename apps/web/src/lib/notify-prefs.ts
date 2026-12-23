import { useSyncExternalStore } from 'react';
import { BRAND_NAME } from '@slider/shared';
import { createStoredStore } from './storage';

/** Whether this browser shows notifications, and whether it was allowed. */
type NotifyState = 'on' | 'ask' | 'off' | 'none';

function notifyState(): NotifyState {
  if (typeof Notification === 'undefined') return 'none';
  if (Notification.permission === 'granted') return 'on';
  if (Notification.permission === 'denied') return 'off';
  return 'ask';
}

// Kept as "1" before it was a store: either counts.
const yes = (value: unknown) => value === true || value === 1 || value === '1';

/** What notifications bring – said where they are offered and in the settings. */
export const NOTIFY_ABOUT = `${BRAND_NAME} meldet sich, wenn dir jemand schreibt, dich erwähnt oder anruft.`;

/** Allowed in the browser, but silenced here („Einstellungen“ › Benachrichtigungen). */
const mutedStore = createStoredStore({
  key: 'sender:notify-muted',
  parse: yes,
  fallback: false,
  crossTab: true,
});

// The browser's answer: read anew when asked here and when the window comes back (it may have
// been allowed or blocked in the browser's site settings meanwhile).
const permissionListeners = new Set<() => void>();
let permission: NotifyState = notifyState();
function refreshPermission() {
  const now = notifyState();
  if (now === permission) return;
  permission = now;
  for (const listener of permissionListeners) listener();
}
// One window listener for all: removed only when the last one goes.
function subscribePermission(listener: () => void) {
  if (permissionListeners.size === 0) window.addEventListener('focus', refreshPermission);
  permissionListeners.add(listener);
  return () => {
    permissionListeners.delete(listener);
    if (permissionListeners.size === 0) window.removeEventListener('focus', refreshPermission);
  };
}

/** Whether a notification may show now: allowed by the browser and not silenced here. */
export function mayNotify(): boolean {
  return notifyState() === 'on' && !mutedStore.getSnapshot();
}

/** Asked at a click – browsers allow no other way. */
export async function askToNotify(): Promise<NotifyState> {
  if (typeof Notification === 'undefined') return 'none';
  await Notification.requestPermission();
  refreshPermission();
  return permission;
}

/** Shows one, to see how they come and whether the computer lets them through. */
export function tryNotify() {
  const sample = new Notification(`So meldet sich ${BRAND_NAME}`, {
    body: 'Neue Nachrichten, Erwähnungen und Anrufe kommen hier an.',
    tag: 'sender:sample',
  });
  sample.onclick = () => {
    window.focus();
    sample.close();
  };
}

/**
 * Notifications in this browser, for the settings: the browser's answer and whether they are
 * silenced – each change shows everywhere at once.
 */
export function useNotifyPrefs() {
  const state = useSyncExternalStore(subscribePermission, () => permission);
  const muted = useSyncExternalStore(mutedStore.subscribe, mutedStore.getSnapshot);
  return { state, muted, setMuted: mutedStore.set };
}
