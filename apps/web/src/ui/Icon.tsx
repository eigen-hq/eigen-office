import type { SVGProps } from 'react';
import { cn } from './cn';
import { iconPaths, type IconName } from './icon-paths';
import { symbolPaths } from './icon-symbols';
import { iconPx, type IconSize } from './icon-size';

export type { IconName };
export type { IconSize };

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
