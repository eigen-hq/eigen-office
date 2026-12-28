import {
  COVER_BANNERS as BANNERS,
  DELETED_ACCOUNT_NAME as DELETED,
  TODO_PRIORITY_LABELS as PRIORITIES,
  TODO_STATUS_LABELS as STATUSES,
} from '@slider/shared';
import { t, translated } from './i18n';

/** The names in `@slider/shared` the app shows, in the language chosen. */
export const TODO_STATUS_LABELS = translated(STATUSES);
export const TODO_PRIORITY_LABELS = translated(PRIORITIES);
export const DELETED_ACCOUNT_NAME = t(DELETED);
export const COVER_BANNERS = BANNERS.map(({ preset, label }) => ({ preset, label: t(label) }));
