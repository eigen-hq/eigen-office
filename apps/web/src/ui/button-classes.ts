import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger';
export type ButtonSize = '2xs' | 'xs' | 'segment' | 'sm' | 'md' | 'field' | 'lg' | 'toolbar';
/**
 * Colour tone on top of the variant:
 * - `subtle`: quieter text (`fg-subtle`) for ghost buttons in dense rows.
 * - `strong`: soft button on glass (`surface-3` → `surface-4`).
 * - `warning`: soft button inside a warning note (`warning/15` → `/25`).
 */
export type ButtonTone = 'default' | 'subtle' | 'strong' | 'warning';
export type ButtonWeight = 'medium' | 'normal';

export interface ButtonStyle {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  tone?: ButtonTone | undefined;
  /** `normal` for quiet text actions in comment rows; medium otherwise (shadcn). */
  weight?: ButtonWeight | undefined;
  /** Soft white halo, brighter on hover – the one main action of a start screen (login, links). */
  glow?: boolean | undefined;
}

/** Ours on shadcn's (`components/ui/button.tsx`): its look, our names. */
const shadcnVariant = {
  primary: 'default',
  secondary: 'outline',
  soft: 'secondary',
  ghost: 'ghost',
  danger: 'destructive',
} as const satisfies Record<ButtonVariant, string>;

/** Tones on top of the variant (merged: the later class wins). */
const toneClasses: Partial<Record<ButtonTone, string>> = {
  subtle: 'text-muted-foreground',
  warning: 'bg-warning/15 text-warning hover:bg-warning/25 aria-expanded:bg-warning/25',
};

/** shadcn's size of the same height – our rows stay as tall; 2xs and lg have none there. */
const shadcnSize = {
  '2xs': 'xs',
  xs: 'xs',
  segment: 'sm',
  sm: 'default',
  md: 'lg',
  field: 'lg',
  lg: 'lg',
  toolbar: 'lg',
} as const satisfies Record<ButtonSize, string>;

const sizeExtra: Partial<Record<ButtonSize, string>> = {
  '2xs': 'h-5 px-1.5',
  lg: 'h-11 px-5',
};

export const BUTTON_ICON_PX: Record<ButtonSize, number> = {
  '2xs': 16,
  xs: 14,
  segment: 18,
  sm: 18,
  md: 18,
  field: 18,
  lg: 18,
  toolbar: 18,
};

/** The Button on shadcn's: its variant and size, and what goes on top (`className`). */
export function buttonLook({
  variant = 'primary',
  size = 'md',
  tone = 'default',
  weight,
  glow = false,
}: ButtonStyle = {}) {
  // shadcn: medium throughout, its segments too – as the choices beside it (`SegmentedControl`).
  const shown = weight ?? 'medium';
  return {
    variant: shadcnVariant[variant],
    size: shadcnSize[size],
    className: cn(
      sizeExtra[size],
      glow && 'shadow-glow',
      shown === 'normal' && 'font-normal',
      toneClasses[tone],
    ),
  };
}

/** The Button look as a class string – for links and other non-`<button>`s. */
export function buttonClasses(style: ButtonStyle = {}): string {
  const { variant, size, className } = buttonLook(style);
  return cn(buttonVariants({ variant, size }), className);
}
