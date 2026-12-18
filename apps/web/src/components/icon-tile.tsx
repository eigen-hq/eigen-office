import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type IconTileSize = 32 | 36 | 40 | 56;

/** The tile's size; its look is shadcn's media tile (`EmptyMedia` variant icon). */
const SIZES: Record<IconTileSize, string> = {
  32: 'size-8',
  36: 'size-9',
  40: 'size-10',
  56: 'size-14',
};

const TONES = {
  /** Icon muted – list rows, progress cards. */
  muted: 'text-muted-foreground',
  /** Icon in the text's colour – hero cards (login, join, no access). */
  fg: 'text-foreground',
  /** Keeps the inherited colour, e.g. brand marks that bring their own. */
  inherit: '',
  /** Failed state. */
  danger: 'bg-destructive/10 text-destructive',
} as const;

interface IconTileProps {
  size?: IconTileSize;
  tone?: keyof typeof TONES;
  /** Layout only (margins); the look comes from the props. */
  className?: string;
  children: ReactNode;
}

/** Square tile around an icon or mark (settings rows, hero cards, progress cards). */
export function IconTile({ size = 36, tone = 'muted', className, children }: IconTileProps) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg',
        SIZES[size],
        tone === 'danger' ? TONES.danger : cn('bg-muted', TONES[tone]),
        className,
      )}
    >
      {children}
    </span>
  );
}
