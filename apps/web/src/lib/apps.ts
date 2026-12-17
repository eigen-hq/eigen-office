import { matchPath, useLocation } from 'react-router';
import { handOverName } from './call-handover';
import { routes } from './routes';

/** The apps of one account that are there to open. */
export type AppId = 'cloud' | 'sender';

/** Each app's name – the end of its pages' tab titles („Anmelden | Cloud“). */
export const APP_NAMES: Record<AppId, string> = {
  cloud: 'Cloud',
  sender: 'Sender',
};

const KEY = 'slider.app';
/**
 * Pages that belong to no app – the start page, signing in, the account, its settings, usage, the
 * instance, an invitation: they keep the app one came from (or wear
 * the one they lead to, `appOfTarget`).
 */
const NEUTRAL = [
  '/',
  '/login',
  '/registrieren',
  '/anmelden/:token',
  '/datenanfrage',
  '/daten/:token',
  '/w/:workspaceId/einstellungen/*',
  '/konto',
  '/einstellungen',
  '/verbinden',
  '/desktop-anmelden',
  '/join/:token',
];

/**
 * Where Cloud starts – the one web app, installed or not (`cloud.webmanifest`): on to the files of
 * the workspace last open.
 */
export const CLOUD_START = '/cloud';
/** Its address before it was called Cloud – still leads there (`router.tsx`). */
const OLD_START = '/office';

/** Where Sender starts (its desktop app, a link): on to the messages of the workspace last open. */
export const SENDER_START = '/sender';

// What an older version kept (`slider`, `writer`, `reader`) is none: Cloud then (`lastApp`).
const isApp = (value: string | null): value is AppId => value === 'cloud' || value === 'sender';

/** The app a page is part of; `null` on the pages between the apps. */
export function appOfPath(pathname: string): AppId | null {
  if (matchPath(SENDER_START, pathname) || matchPath('/w/:workspaceId/nachrichten/*', pathname))
    return 'sender';
  if (
    // `matchPath`: with a slash at the end too (`/cloud/`, as the router takes it).
    matchPath(CLOUD_START, pathname) ||
    matchPath(OLD_START, pathname) ||
    matchPath('/w/:workspaceId/dateien/*', pathname) ||
    // What a link of Cloud's shows to someone outside.
    matchPath('/s/:token', pathname)
  )
    return 'cloud';
  // Everything else of a workspace is Cloud's (Slider's places went with it).
  return NEUTRAL.some((pattern) => matchPath(pattern, pathname)) ? null : 'cloud';
}

/** The app an address leads to (a `returnTo`, query and hash left off); `null` between the apps. */
export const appOfTarget = (to: string): AppId | null => appOfPath(to.split(/[?#]/)[0] ?? to);

/** The app the login's `returnTo` in this address leads to – a window started on the login. */
function appOfReturnTo(search: string): AppId | null {
  const returnTo = new URLSearchParams(search).get('returnTo');
  return returnTo?.startsWith('/') ? appOfTarget(returnTo) : null;
}

export function rememberApp(app: AppId): void {
  try {
    sessionStorage.setItem(KEY, app);
  } catch {
    // No storage (private mode): the pages between the apps fall back to Cloud, the start page.
  }
}

/** The app last open in this tab – `null` when none was (a page between the apps opened first). */
function keptApp(): AppId | null {
  try {
    const kept = sessionStorage.getItem(KEY);
    return isApp(kept) ? kept : null;
  } catch {
    return null;
  }
}
// None open yet: Cloud, where the start page (`/`) leads – as the way back there.
const lastApp = (): AppId => keptApp() ?? 'cloud';

const DESKTOP_KEY = 'slider.installed';

/**
 * The office is one service; its apps come one by one only as desktop apps (Sender –
 * desktop/). In such a window this is the one app it was started as, kept for
 * the window's life: no way across to the other apps there (no app switcher), a page of another
 * app reached anyway opens outside – a window of its own (`windowForApp`), from the desktop app
 * in the browser (`inBrowser` in desktop/).
 * Everywhere else `null`, one moves between the apps freely: in a browser tab, in the web app
 * installed (there is one, Cloud – `showAppIcon`), in the phone's app, and in Cloud's desktop
 * app, whose window shows every app's pages in its tabs (`cloudDesktop.tabs`, `guest` in
 * desktop/cloud/main.mjs): home gives the other app a tab, a tab goes there itself.
 */
export const desktopApp: AppId | null = (() => {
  try {
    if (window.cloudDesktop?.tabs === true) return null;
    if (!/\bElectron\//.test(navigator.userAgent)) return null;
    // The page it loads with says which app the window is (a window opened for the other app
    // starts on that app's page); on a page between the apps, what the window was before – else
    // where the login leads, else Cloud, the start page's.
    const kept = sessionStorage.getItem(DESKTOP_KEY);
    const app =
      appOfPath(window.location.pathname) ??
      (isApp(kept) ? kept : null) ??
      appOfReturnTo(window.location.search) ??
      'cloud';
    sessionStorage.setItem(DESKTOP_KEY, app);
    return app;
  } catch {
    return null;
  }
})();

/**
 * In a desktop app's window: a window for the other app's page, opened now (inside the click) and
 * sent on once the address is known. Elsewhere `null` – the caller navigates as ever.
 */
export function windowForApp(app: AppId): { go: (to: string) => void; close: () => void } | null {
  if (!desktopApp || desktopApp === app) return null;
  const opened = window.open('', '_blank');
  if (!opened) return null;
  // An app's window, not a popup of this one: it rings and calls itself (`CallProvider` skips
  // windows with an opener) and takes over the call this one is in.
  opened.opener = null;
  opened.name = handOverName();
  return { go: (to) => opened.location.replace(to), close: () => opened.close() };
}

/**
 * Each app's tab icon in `public/` (the mark on nothing). After a new picture bump `?v=` here.
 */
const APP_TAB_ICONS: Record<AppId, string> = {
  cloud: '/cloud-favicon.svg',
  sender: '/sender-favicon.svg',
};

/**
 * The tab wears the icon of the app one is in. What installs stays the same on every page: there
 * is one web app, Cloud with every app in it – `index.html` names its manifest and its tile
 * (`cloud.webmanifest`, `cloud-touch-icon.png`), so „Installieren“, „Zum Dock hinzufügen“ and the
 * home screen always take Cloud. The apps one by one are desktop apps only (`desktopApp`).
 */
export function showAppIcon(app: AppId): void {
  const href = APP_TAB_ICONS[app];
  for (const icon of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
    if (icon.getAttribute('href') === href) continue;
    // A new element, not a changed address: Safari (and others now and then) keep the tab's icon
    // when only `href` changes – a link put in anew is read anew.
    const fresh = document.createElement('link');
    fresh.rel = icon.rel;
    fresh.type = 'image/svg+xml';
    fresh.href = href;
    icon.replaceWith(fresh);
  }
}

/** The tab's title for the app: a page's „… | Slider“ ends in the app's name instead. */
export const appTitle = (docTitle: string, app: AppId): string =>
  docTitle.replace(/\| Slider$/, `| ${APP_NAMES[app]}`);

/** The app of this page (`null` between the apps). */
export const usePageApp = (): AppId | null => appOfPath(useLocation().pathname);

/** On a page between the apps (or one that does not exist): the app last open, else Cloud. */
export const appBetween = (): AppId => desktopApp ?? lastApp();

/** The app one is in: the page's, or – on settings, usage and the like – the one last open. */
export const useCurrentApp = (): AppId => usePageApp() ?? appBetween();

/**
 * The app a way back leads to: the page's, or the one last open – `null` when none is known (a
 * page between the apps opened first): then it leads to the start page, not to one app.
 */
export const useBackApp = (): AppId | null => usePageApp() ?? desktopApp ?? keptApp();

/**
 * Where an app starts (in the workspace last open) and what a link there is called – a page that
 * opens nothing (not found, blocked, an invitation that failed) leads there; `null`: the start page.
 */
export const appStart = (app: AppId | null): { to: string; label: string } =>
  app === 'cloud'
    ? { to: CLOUD_START, label: 'Zu den Dateien' }
    : app === 'sender'
      ? { to: SENDER_START, label: 'Zu den Nachrichten' }
      : { to: routes.home(), label: 'Zur Startseite' };

/** An app's start in a workspace, and what the way back to it is called; `null`: the start page. */
export const appHome = (app: AppId | null, workspaceId: string | null | undefined) =>
  app === 'cloud'
    ? // Without a workspace Cloud's start page.
      {
        to: workspaceId ? routes.cloudApp(workspaceId) : routes.home(),
        label: 'Zurück zu den Dateien',
      }
    : app === 'sender'
      ? {
          to: workspaceId ? routes.messages(workspaceId) : routes.senderStart(),
          label: 'Zurück zu den Nachrichten',
        }
      : { to: routes.home(), label: 'Zurück zur Startseite' };
