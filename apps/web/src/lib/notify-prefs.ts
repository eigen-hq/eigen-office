import { useMemo, useSyncExternalStore } from 'react';
import {
  BRAND_NAME,
  KEPT_NOTIFY_ABOUT,
  keptNotifyAboutSchema,
  notifyAbout,
  type KeptNotifyAbout,
  type NotifyAbout,
} from '@slider/shared';
import { useKept } from './api';
import { createStoredStore } from './storage';
import { t } from '@/lib/i18n';

/** Whether this browser shows notifications, and whether it was allowed. */
type NotifyState = 'on' | 'ask' | 'off' | 'none';

function notifyState(): NotifyState {
  if (typeof Notification === 'undefined') return 'none';
  if (Notification.permission === 'granted') return 'on';
  if (Notification.permission === 'denied') return 'off';
  return 'ask';
}

/** Allowed in the browser, but silenced here („Einstellungen“ › Benachrichtigungen). */
const mutedStore = createStoredStore({
  key: 'sender:notify-muted',
  parse: (value) => value === true,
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
  const sample = new Notification(t('So meldet sich {{brandName}}', { brandName: BRAND_NAME }), {
    body: t('Neue Nachrichten, Mails, Aufgaben und Anrufe kommen hier an.'),
    tag: 'chat:sample',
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

const NOTHING_TURNED: KeptNotifyAbout = {};

/** What one is told of, the same on each of one's devices – the server asks it for Web Push too. */
export function useNotifyAbout(): [NotifyAbout, (turned: KeptNotifyAbout) => void] {
  const [kept, keep] = useKept(
    KEPT_NOTIFY_ABOUT,
    'eigen.notify-about',
    (value) => keptNotifyAboutSchema.parse(value),
    NOTHING_TURNED,
  );
  const about = useMemo(() => notifyAbout(kept), [kept]);
  return [about, (turned) => void keep((now) => ({ ...now, ...turned }))];
}
