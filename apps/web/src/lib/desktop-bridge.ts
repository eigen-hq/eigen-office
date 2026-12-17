import type { CloudAccount } from '@slider/shared';

/*
 * The desktop app's bridge (BER-201, desktop/page-preload.cjs): what this computer adds to the
 * same web app – its account and signing it out. Asked for as a capability, not as a platform: in
 * the browser it is missing and those actions are simply not offered. It is there on this
 * computer's pages and, online, on the server's (the tabs show those, live).
 */

export interface DesktopState {
  platform: string;
  account: CloudAccount | null;
  server: string | null;
  /** The tabs show the server's pages (online, signed in). */
  live: boolean;
}

export interface DesktopBridge {
  state(): Promise<DesktopState | null>;
  signOut(): Promise<boolean>;
  /**
   * „Weiteres Konto hinzufügen“ on the server's pages: the browser signs in and hands the
   * account to the app's pages, which then load anew as it. Missing in older apps.
   */
  addAccount?(): Promise<boolean>;
}

declare global {
  interface Window {
    sliderDesktop?: DesktopBridge;
  }
}

export const desktopBridge = (): DesktopBridge | null =>
  typeof window === 'undefined' ? null : (window.sliderDesktop ?? null);
