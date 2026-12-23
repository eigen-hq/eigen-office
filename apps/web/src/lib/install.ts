import { useSyncExternalStore } from 'react';

/*
 * On a phone the office is an app: the web app on the home screen, or the native one (`mobile/`) –
 * its browser only shows how to install it (`InstallGate`; the user, 2026-12-23: „ohne Ausweg“).
 */

export type Phone = 'iphone' | 'android';

/**
 * The phone a browser runs on, `null` on tablets and computers. By the user agent, not by the
 * window's size: turning the phone is no way round the gate, a narrow window on an iPad no phone.
 */
export const phoneOf = (userAgent: string): Phone | null =>
  /\b(iPhone|iPod)\b/.test(userAgent)
    ? 'iphone'
    : /\bAndroid\b.*\bMobile\b/.test(userAgent)
      ? 'android'
      : null;

/** The phone the office has to be installed on first – `null` where the page may simply open. */
export function phoneToInstallOn(browser: {
  userAgent: string;
  /** Opened from the home screen, in a window of its own. */
  standalone: boolean;
  /** https or localhost – without it Android installs no web app: nobody is locked out there. */
  secure: boolean;
}): Phone | null {
  // The native apps' own web view (`mobile/ios`, `mobile/android`).
  if (browser.standalone || /\bEigenOffice\//.test(browser.userAgent)) return null;
  const phone = phoneOf(browser.userAgent);
  return phone === 'android' && !browser.secure ? null : phone;
}

/** The same for the browser this page is open in. */
export const installHere = (): Phone | null =>
  phoneToInstallOn({
    userAgent: navigator.userAgent,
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
  prompt: () => Promise<unknown>;
}

/** `asked`: Chrome's own dialog is there to open; `installed`: it was, just now. */
type InstallState = 'none' | 'asked' | 'installed';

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
    set('asked');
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

/** Opens Chrome's dialog. An offer counts once: declined, the page says the way by hand. */
export async function openInstallPrompt(): Promise<void> {
  const current = offer;
  if (!current) return;
  offer = null;
  await current.prompt();
  if (!offer && state === 'asked') set('none');
}
