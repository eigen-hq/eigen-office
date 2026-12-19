import type { ReactNode } from 'react';
import { generatedLandscape } from '@/lib/generated-avatar';
import { cn } from '@/lib/utils';
import { markRadius } from '@/lib/mark-radius';

/**
 * Square mark of a workspace (boxy, like the rest of the app – not a circle): its uploaded logo,
 * else a DiceBear landscape seeded by its name (as people without a photo get a DiceBear avatar).
 * `children` in its place: a logo still being cut (`CropPanel`'s preview).
 */
export function WorkspaceMark({
  name,
  logoUrl,
  size = 24,
  className,
  children,
}: {
  name: string;
  logoUrl?: string | null;
  size?: 10 | 16 | 18 | 24 | 28 | 32 | 40 | 64;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden bg-muted',
        className,
      )}
      style={{ width: size, height: size, borderRadius: markRadius(size) }}
    >
      {children ?? (
        <img
          src={logoUrl || generatedLandscape(name)}
          alt=""
          draggable={false}
          className={cn('size-full', logoUrl ? 'object-contain' : 'object-cover')}
        />
      )}
    </span>
  );
}
