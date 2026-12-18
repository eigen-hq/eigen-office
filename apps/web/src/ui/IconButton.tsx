import type { ButtonHTMLAttributes, Ref } from 'react';
import { ariaButtonProps } from './aria-native';
import { Icon, type IconName, type IconSize } from '@/components/icon';
import { ICON_BUTTON_ICON_PX, iconButtonLook, type IconButtonStyle } from './icon-button-classes';
import { Button as ShadcnButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type { IconButtonSize, IconButtonStyle, IconButtonVariant } from './icon-button-classes';

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'>, IconButtonStyle {
  icon: IconName;
  /** Required: icon-only buttons need an accessible name. Also the tooltip unless `title` is set. */
  label: string;
  /** Tooltip, when it should say more than the label (e.g. a shortcut); `false` for none. */
  title?: string | false;
  /**
   * Trigger of a menu or popover: sets `aria-expanded` and the open background. Not a toggle,
   * so it never sets `aria-pressed`.
   */
  expanded?: boolean;
  iconSize?: IconSize;
  ref?: Ref<HTMLButtonElement>;
}

/** An icon-only button: shadcn's button (React Aria's) at an icon size, named by `label`. */
export function IconButton({
  icon,
  label,
  title,
  variant,
  size = 'md',
  shape,
  active = false,
  expanded,
  iconTone,
  disabledStyle,
  iconSize,
  className,
  ref,
  ...props
}: IconButtonProps) {
  const look = iconButtonLook({ variant, size, shape, active, iconTone, disabledStyle });
  return (
    <ShadcnButton
      ref={ref}
      variant={look.variant}
      size={look.size}
      className={cn(look.className, className)}
      {...ariaButtonProps({
        'aria-label': label,
        title: title === false ? undefined : (title ?? label),
        'aria-pressed': active || undefined,
        'aria-expanded': expanded,
        ...props,
      })}
    >
      <Icon name={icon} size={iconSize ?? ICON_BUTTON_ICON_PX[size]} />
    </ShadcnButton>
  );
}
