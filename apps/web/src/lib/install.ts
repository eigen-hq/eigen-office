import { useSyncExternalStore } from 'react';

/*
 * On a phone the office is an app: the web app on the home screen, or the native one (`mobile/`) –
 * its browser only shows how to install it (`InstallGate`; the user, 2026-12-23: „ohne Ausweg“).
 */

export type Phone = 'iphone' | 'android';

/** What tells a phone's browser from others. */
interface Browser {
  userAgent: string;
  maxTouchPoints: number;
  /** The screen's shorter side in CSS pixels – the same however the phone is turned. */
  screenSide: number;
}

/** Phones are narrower than this, tablets (from the iPad mini's 744) and computers wider. */
const PHONE_SIDE = 500;

/**
 * The phone a browser runs on, `null` on tablets and computers. By the user agent, not by the
 * window's size: turning the phone is no way round the gate, a narrow window on an iPad no phone.
 * Asked for the desktop site, a phone calls itself a computer – its small touch screen tells.
 */
export function phoneOf({ userAgent, maxTouchPoints, screenSide }: Browser): Phone | null {
  if (/\b(iPhone|iPod)\b/.test(userAgent)) return 'iphone';
  if (/\bAndroid\b.*\bMobile\b/.test(userAgent)) return 'android';
  if (maxTouchPoints < 2 || screenSide >= PHONE_SIDE) return null;
  return /\bMacintosh\b/.test(userAgent)
    ? 'iphone'
    : /\b(Android|Linux)\b/.test(userAgent)
      ? 'android'
      : null;
}

/**
 * Safari up to iOS 26 has „Teilen“ behind three dots beside the address, since iOS 27 behind three
 * lines in it. By Safari's own version: the system's stands still in the user agent (18_7). A browser
 * that names none counts as today's.
 */
export function menuBehindDots(userAgent: string): boolean {
  const version = /\bVersion\/(\d+)/.exec(userAgent)?.[1];
  return version !== undefined && Number(version) < 27;
}

/** The phone the office has to be installed on first – `null` where the page may simply open. */
export function phoneToInstallOn(
  browser: Browser & {
    /** Opened from the home screen, in a window of its own. */
    standalone: boolean;
    /** https or localhost – without it Android installs no web app: nobody is locked out there. */
    secure: boolean;
  },
): Phone | null {
  // The native apps' own web view (`mobile/ios`, `mobile/android`).
  if (browser.standalone || /\bEigenOffice\//.test(browser.userAgent)) return null;
  const phone = phoneOf(browser);
  return phone === 'android' && !browser.secure ? null : phone;
}

/** The same for the browser this page is open in. */
export const installHere = (): Phone | null =>
  phoneToInstallOn({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    screenSide: Math.min(window.screen.width, window.screen.height),
    standalone:
      // iOS says it here, too, and did before it knew the media query.
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      ['standalone', 'fullscreen', 'minimal-ui'].some(
        (mode) => window.matchMedia(`(display-mode: ${mode})`).matches,
      ),
    secure: window.isSecureContext,
  });

/** Chrome's offer to install the page (Android) – not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' } | undefined>;
}

/**
 * `asked`: Chrome's own dialog is there to open; `wanted`: tapped before it was – Chrome offers it
 * only after a first tap and about 30 seconds on the page; `installed`: it was, just now.
 */
type InstallState = 'none' | 'wanted' | 'asked' | 'installed';

/** A browser that has such a dialog at all (Chrome, Edge, Samsung's; not Firefox, no iPhone). */
export const asksToInstall = (): boolean => 'onbeforeinstallprompt' in window;

let offer: InstallPromptEvent | null = null;
let state: InstallState = 'none';
const listeners = new Set<() => void>();
const set = (next: InstallState) => {
  state = next;
  for (const listener of listeners) listener();
};

/** From the start (`main.tsx`): Chrome makes its offer once, maybe before the page is drawn. */
export function watchInstall(): void {
  if (!installHere()) return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offer = event as InstallPromptEvent;
    const tapped = state === 'wanted' && navigator.userActivation?.isActive;
    set('asked');
    // Tapped a moment ago: opened at once. Later the browser wants a tap of its own for it.
    if (tapped) void openInstallPrompt();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    set('installed');
  });
}

export const useInstallState = (): InstallState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

/** Opens Chrome's dialog, or says that it is wanted. An offer counts once: declined, Chrome makes a new one. */
export async function openInstallPrompt(): Promise<void> {
  const current = offer;
  if (!current) return set('wanted');
  offer = null;
  const choice = await current.prompt();
  // `appinstalled` comes only once it is on the home screen: accepted, the page says so already.
  if (choice?.outcome === 'accepted') set('installed');
  else if (!offer && state === 'asked') set('none');
}
