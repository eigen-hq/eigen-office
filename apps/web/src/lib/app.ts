/** The app's name – beside Eigen's mark, and the end of its pages' tab titles („Anmelden | Workspace“). */
export const APP_NAME = 'Workspace';

/**
 * Where it starts (`cloud.webmanifest`): on to the workspace last open. What a page that opens
 * nothing (not found, blocked, an invitation that failed) leads to, and how that link is called.
 */
export const APP_START = { to: '/workspace', label: 'Zu den Dateien' };

/** The tab's title: a page's „… | Slider“ ends in the app's name instead. */
export const appTitle = (docTitle: string): string =>
  docTitle.replace(/\| Slider$/, `| ${APP_NAME}`);
