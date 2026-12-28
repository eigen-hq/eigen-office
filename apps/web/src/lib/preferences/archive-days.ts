import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/** After how many days a finished to-do stands in the „Archiv“ (the user, 2026-12-28). */
export const ARCHIVE_DAYS = [7, 14, 30] as const;
export type ArchiveDays = (typeof ARCHIVE_DAYS)[number];
export const ARCHIVE_DAYS_DEFAULT: ArchiveDays = 14;

/** Kept in this browser („Einstellungen“ → Darstellung): it only sorts what one sees. */
const store = createStoredStore<ArchiveDays>({
  key: 'slider.archiveDays',
  parse: (value) =>
    ARCHIVE_DAYS.includes(value as ArchiveDays) ? (value as ArchiveDays) : ARCHIVE_DAYS_DEFAULT,
  fallback: ARCHIVE_DAYS_DEFAULT,
  crossTab: true,
});

export function useArchiveDays(): [ArchiveDays, (next: ArchiveDays) => void] {
  return [useSyncExternalStore(store.subscribe, store.getSnapshot), store.set];
}
