import { t } from '@/lib/i18n';

/** The app's name – beside Eigen's mark, and the end of its pages' tab titles („Anmelden | Workspace“). */
export const APP_NAME = t('Workspace');

/**
 * Where it starts (`cloud.webmanifest`): the bare domain, on to the workspace last open. What a page
 * that opens nothing (blocked, an error) leads to, and how that link is called.
 */
export const APP_START = { to: '/', label: t('Zu den Dateien') };

/** The tab's title: a page's „… | Slider“ ends in the app's name instead. */
export const appTitle = (docTitle: string): string =>
  docTitle.replace(/\| Slider$/, `| ${APP_NAME}`);
