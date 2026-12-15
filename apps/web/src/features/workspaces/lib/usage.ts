import { STORAGE_CATEGORIES, type StorageBreakdown, type StorageCategory } from '@slider/shared';
import { formatFileSize } from '@/lib/format';

/** "Nutzung": the bar's parts, in the order of `STORAGE_CATEGORIES`. */
const STORAGE_LABELS: Record<StorageCategory, string> = {
  originals: 'Originaldateien',
  slideImages: 'Folienbilder',
  images: 'Bilder',
  videos: 'Videos',
  audio: 'Sprachaufnahmen',
  files: 'Dateien',
  other: 'Andere',
};

/** Design-token colours of the bar's parts (theme variables, so Tailwind emits them). */
const STORAGE_COLORS: Record<StorageCategory, string> = {
  originals: 'bg-powerpoint',
  slideImages: 'bg-accent-blue',
  images: 'bg-accent-violet',
  videos: 'bg-accent-cyan',
  audio: 'bg-accent-green',
  files: 'bg-accent-yellow',
  other: 'bg-fg-faint',
};

/**
 * Storage by kind of file as the parts of a bar and its legend (`Legend` items): name, bytes,
 * their size as text, colour. "Nutzung" and the instance dashboard draw the same parts.
 */
export const storageParts = (storage: StorageBreakdown) =>
  STORAGE_CATEGORIES.map((key) => ({
    key,
    label: STORAGE_LABELS[key],
    amount: storage[key],
    value: formatFileSize(storage[key]),
    color: STORAGE_COLORS[key],
  }));
