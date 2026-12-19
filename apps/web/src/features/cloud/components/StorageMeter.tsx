import type { CloudHome } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * The parts of the storage bar, in its order, split the way cloud storage is: the files (with
 * their versions and all else a workspace keeps), mail, attachments, the trash. Colours from the
 * swatches, the trash the grey of what is gone.
 */
const storageParts = (storage: CloudHome['storage']) => [
  {
    key: 'files',
    label: 'Dateien',
    bytes: storage.fileBytes,
    fill: 'bg-accent-blue',
    stroke: 'stroke-accent-blue',
  },
  {
    key: 'mail',
    label: 'Mail',
    bytes: storage.mailBytes,
    fill: 'bg-accent-yellow',
    stroke: 'stroke-accent-yellow',
  },
  {
    key: 'attachments',
    label: 'Anhänge',
    bytes: storage.attachmentBytes,
    fill: 'bg-accent-violet',
    stroke: 'stroke-accent-violet',
  },
  {
    key: 'trash',
    label: 'Papierkorb',
    bytes: storage.trashBytes,
    fill: 'bg-accent-deleted',
    stroke: 'stroke-accent-deleted',
  },
];

/**
 * The parts that hold something, each with its colour and size – under the bar or in its tip;
 * the text takes the colour of where it stands (the tip is light).
 */
export function StorageLegend({
  storage,
  className,
}: {
  storage: CloudHome['storage'];
  className?: string;
}) {
  const parts = storageParts(storage).filter((part) => part.bytes > 0);
  if (parts.length === 0) return null;
  return (
    <span className={cn('flex w-full flex-col gap-0.5 text-xs', className)}>
      {parts.map((part) => (
        <span key={part.key} className="flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden className={cn('size-2 shrink-0 rounded-full', part.fill)} />
          <span className="flex-1">{part.label}</span>
          <span className="tabular-nums opacity-70">{formatFileSize(part.bytes)}</span>
        </span>
      ))}
    </span>
  );
}

/** The bar itself: each part as wide as its share of what is used. */
export function StorageBar({
  storage,
  className,
}: {
  storage: CloudHome['storage'];
  className?: string;
}) {
  const whole = Math.max(storage.usedBytes, 1);
  return (
    <div
      role="meter"
      aria-label="Speicher"
      aria-valuemin={0}
      aria-valuemax={whole}
      aria-valuenow={storage.usedBytes}
      aria-valuetext={meterText(storage)}
      className={cn('flex h-2 overflow-hidden rounded-sm bg-muted', className)}
    >
      {storageParts(storage).map((part) => (
        <span
          key={part.key}
          className={cn('h-full shrink-0', part.fill)}
          style={{ width: `${Math.min(100, (part.bytes / whole) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export const usedText = (storage: CloudHome['storage']) =>
  `${formatFileSize(storage.usedBytes)} belegt`;

/** What a screen reader hears of the bar: what is used, then its parts. */
const meterText = (storage: CloudHome['storage']) => {
  const parts = storageParts(storage)
    .filter((part) => part.bytes > 0)
    .map((part) => `${part.label} ${formatFileSize(part.bytes)}`);
  return parts.length ? `${usedText(storage)}: ${parts.join(', ')}` : usedText(storage);
};

/** The bar bent into a ring, for where there is no width for it: the folded side bar. */
export function StorageRing({
  storage,
  size = 20,
}: {
  storage: CloudHome['storage'];
  size?: number;
}) {
  const whole = Math.max(storage.usedBytes, 1);
  // As large as the icons of the rows above it (20px).
  const width = 3;
  const radius = (size - width) / 2;
  const around = 2 * Math.PI * radius;
  // Each part with where it begins: one after the other, never past the whole.
  const parts = storageParts(storage).reduce<
    { key: string; stroke: string; from: number; share: number }[]
  >((list, part) => {
    const from = list.reduce((sum, each) => sum + each.share, 0);
    return [
      ...list,
      {
        key: part.key,
        stroke: part.stroke,
        from,
        share: Math.max(0, Math.min(1 - from, part.bytes / whole)),
      },
    ];
  }, []);
  return (
    <svg
      role="meter"
      aria-label="Speicher"
      aria-valuemin={0}
      aria-valuemax={whole}
      aria-valuenow={storage.usedBytes}
      aria-valuetext={meterText(storage)}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        strokeWidth={width}
        className="stroke-muted"
      />
      {parts.map(({ key, stroke, from, share }) => {
        if (share <= 0) return null;
        return (
          <circle
            key={key}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={width}
            strokeDasharray={`${share * around} ${around}`}
            strokeDashoffset={-from * around}
            className={stroke}
          />
        );
      })}
    </svg>
  );
}

/** „Speicher“ at the foot of the side bar. */
export function StorageMeter({ storage }: { storage: CloudHome['storage'] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span className="text-sm font-medium text-foreground">Speicher</span>
        <span className="text-xs text-muted-foreground tabular-nums">{usedText(storage)}</span>
      </div>
      <StorageBar storage={storage} />
      <StorageLegend storage={storage} className="text-muted-foreground" />
    </div>
  );
}
