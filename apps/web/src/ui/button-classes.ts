import { buttonVariants } from './shadcn/button';
import { cn } from './shadcn/utils';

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
  /** `normal` for quiet text actions in comment rows; buttons are medium by default, beside a row of choices (`toolbar`) normal. */
  weight?: ButtonWeight | undefined;
  /** Soft white halo, brighter on hover – the one main action of a start screen (login, links). */
  glow?: boolean | undefined;
}

/** Ours on shadcn's (`ui/shadcn/button.tsx`): its look, our names. */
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

/** The Button look as a class string – for links (`ButtonLink`) and other non-`<button>`s. */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  tone = 'default',
  weight,
  glow = false,
}: ButtonStyle = {}): string {
  // Beside a row of choices (`toolbar`) as light as its choices not picked (the user,
  // 2026-12-17): only the pick there is medium. Elsewhere medium.
  const shown = weight ?? (size === 'toolbar' ? 'normal' : 'medium');
  return cn(
    buttonVariants({ variant: shadcnVariant[variant], size: shadcnSize[size] }),
    sizeExtra[size],
    glow && 'shadow-glow',
    shown === 'normal' && 'font-normal',
    toneClasses[tone],
  );
}
