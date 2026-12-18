import type { ReactNode, Ref } from 'react';
import { Link, useHref, type LinkProps } from 'react-router';
import { BUBBLE_PRESS, renderNative } from './aria-native';
import { ButtonContent } from './Button';
import { buttonLook, type ButtonStyle } from './button-classes';
import type { IconName, IconSize } from '@/components/icon';
import { LinkButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ButtonLinkProps extends LinkProps, ButtonStyle {
  icon?: IconName;
  trailingIcon?: IconName;
  iconSize?: IconSize;
  children: ReactNode;
  ref?: Ref<HTMLAnchorElement>;
}

/**
 * A link that looks like a `Button` (navigation, not an action): shadcn's `LinkButton` (React
 * Aria's Link) drawn as react-router's `Link`, which goes there without reloading the page.
 */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  tone,
  weight,
  glow,
  icon,
  trailingIcon,
  iconSize,
  className,
  children,
  ref,
  ...props
}: ButtonLinkProps) {
  const look = buttonLook({ variant, size, tone, weight, glow });
  const href = useHref(props.to, { relative: props.relative });
  return (
    <LinkButton
      ref={ref}
      href={href}
      variant={look.variant}
      size={look.size}
      className={cn(look.className, className)}
      {...BUBBLE_PRESS}
      render={renderNative(props, (link) => (
        <Link {...(link as unknown as LinkProps)} />
      ))}
    >
      <ButtonContent size={size} icon={icon} trailingIcon={trailingIcon} iconSize={iconSize}>
        {children}
      </ButtonContent>
    </LinkButton>
  );
}
