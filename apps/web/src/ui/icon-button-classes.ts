import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type IconButtonVariant = 'ghost' | 'subtle' | 'glass' | 'primary' | 'danger';
/** xs 24 | compact 28 | sm 32 | lg 36 | md 40 (px). */
export type IconButtonSize = 'xs' | 'compact' | 'sm' | 'lg' | 'md';

export interface IconButtonStyle {
  variant?: IconButtonVariant | undefined;
  size?: IconButtonSize | undefined;
  /** `round` for media controls and floating close buttons. */
  shape?: 'square' | 'round' | undefined;
  /** Pressed / selected look (`bg-selected`). */
  active?: boolean | undefined;
  /** Icon colour instead of the variant's text colour, e.g. the green send arrow. */
  iconTone?: 'success' | undefined;
  /**
   * `fade` (default): the whole button at 40 %. `dim`: only the icon turns `fg-faint` – for
   * coloured icons (send) that should read as "not yet" rather than "off".
   */
  disabledStyle?: 'fade' | 'dim' | undefined;
}

/** Ours on shadcn's (`components/ui/button.tsx`): its look, our names. */
const shadcnVariant = {
  ghost: 'ghost',
  subtle: 'ghost',
  glass: 'outline',
  primary: 'default',
  danger: 'destructive',
} as const satisfies Record<IconButtonVariant, string>;

/** shadcn's icon size of the same box; md (40px) has none there. */
const shadcnSize = {
  xs: 'icon-xs',
  compact: 'icon-sm',
  sm: 'icon',
  lg: 'icon-lg',
  md: 'icon-lg',
} as const satisfies Record<IconButtonSize, string>;

export const ICON_BUTTON_ICON_PX: Record<IconButtonSize, number> = {
  xs: 18,
  compact: 18,
  sm: 20,
  lg: 20,
  md: 24,
};

/** The IconButton on shadcn's: its variant and size, and what goes on top (`className`). */
export function iconButtonLook({
  variant = 'ghost',
  size = 'md',
  shape = 'square',
  active = false,
  iconTone,
  disabledStyle = 'fade',
}: IconButtonStyle = {}) {
  const selectable = variant === 'ghost' || variant === 'subtle';
  return {
    variant: shadcnVariant[variant],
    size: shadcnSize[size],
    className: cn(
      size === 'md' && 'size-10',
      variant === 'subtle' && 'text-muted-foreground',
      // Under 40px on a touch screen a finger hits 4px around it too (unseen) – no further, or it
      // would take a tap meant for the button beside it. Positioned for it unless it already is.
      size !== 'md' &&
        "pointer-coarse:after:absolute pointer-coarse:after:-inset-1 pointer-coarse:after:content-[''] pointer-coarse:[&:not(.absolute,.fixed,.sticky)]:relative",
      shape === 'round' && 'rounded-full',
      disabledStyle === 'dim' &&
        'disabled:pointer-events-auto disabled:cursor-default disabled:text-fg-faint disabled:opacity-100',
      active && selectable && 'bg-muted text-foreground',
      iconTone === 'success' && 'text-success',
    ),
  };
}

/** The IconButton look as a class string – for triggers that cannot render `IconButton`. */
export function iconButtonClasses(style: IconButtonStyle = {}): string {
  const { variant, size, className } = iconButtonLook(style);
  return cn(buttonVariants({ variant, size }), className);
}
