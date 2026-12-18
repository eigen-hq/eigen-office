import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';
import { iconPaths, type IconName } from '@/components/icon-paths';
import { symbolPaths } from '@/components/icon-symbols';

export type { IconName };

/**
 * The AI's sign, one for every app: its button (`AiButton` – ✨ top right in Cloud and Sender) and
 * its avatar beside the comments. Changed here, it changes everywhere.
 */
export const AI_ICON: IconName = 'autoAwesome';

/** The icon size scale (apps/web/design-system.md §8), in px. */
export const ICON_SIZE = { xs: 12, sm: 14, md: 16, lg: 18, xl: 20, '2xl': 24 } as const;

export type IconSizeName = keyof typeof ICON_SIZE;
/** A step of the scale by name, or its px value. */
export type IconSize = IconSizeName | number;

/** Resolves a size name (`'lg'`) or px value (`18`) to px. */
export const iconPx = (size: IconSize): number =>
  typeof size === 'number' ? size : ICON_SIZE[size];

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  /** Rendered size (square): a scale step (`'lg'`) or px (`18`). */
  size?: IconSize;
  /** Accessible label. Without it the icon is treated as decorative. */
  label?: string;
}

export function Icon({ name, size = 24, label, className, ...props }: IconProps) {
  const px = iconPx(size);
  const symbol: string | undefined = (symbolPaths as Record<string, string>)[name];
  return (
    <svg
      width={px}
      height={px}
      // A Material Symbol on its 960 grid, our own drawings on 24.
      viewBox={symbol ? '0 -960 960 960' : '0 0 24 24'}
      fill="currentColor"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
      // Never squeezed by a flex row whose label runs out of room.
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d={symbol ?? iconPaths[name as keyof typeof iconPaths]} />
    </svg>
  );
}
