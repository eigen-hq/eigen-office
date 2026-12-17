import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Button as ButtonPrimitive, Link as LinkPrimitive } from 'react-aria-components';
import { Link, useHref, type LinkProps, type To } from 'react-router';
import { ariaButtonProps, BUBBLE_PRESS, renderNative } from './aria-native';
import { cn } from './shadcn/utils';
import { Icon, type IconName, type IconSize } from './Icon';
import { textLinkClasses, type TextLinkStyle } from './text-link-classes';

export type { TextLinkSize, TextLinkStyle, TextLinkVariant } from './text-link-classes';

interface TextLinkBase extends TextLinkStyle {
  icon?: IconName | undefined;
  trailingIcon?: IconName | undefined;
  iconSize?: IconSize | undefined;
  children: ReactNode;
}

/** Router link (`to`), external link (`href`) or link-styled button (neither). */
export type TextLinkProps = TextLinkBase &
  (
    | (Omit<LinkProps, 'children'> & { to: To; href?: never; ref?: Ref<HTMLAnchorElement> })
    | (Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & {
        href: string;
        to?: never;
        ref?: Ref<HTMLAnchorElement>;
      })
    | (Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
        to?: never;
        href?: never;
        ref?: Ref<HTMLButtonElement>;
      })
  );

/**
 * A link in text's look: React Aria's Link (router `to`: drawn as react-router's `Link`; `href`:
 * an `<a>`) or Button (neither). shadcn has no text link of its own – its `link` button is a
 * button-sized box, too big for running text.
 */
export function TextLink(props: TextLinkProps) {
  const {
    variant,
    tone,
    size,
    weight,
    icon,
    trailingIcon,
    iconSize = 16,
    className,
    children,
    ...rest
  } = props;
  const hasIcon = Boolean(icon || trailingIcon);
  const classes = cn(
    textLinkClasses({ variant, tone, size, weight }),
    hasIcon && 'inline-flex items-center gap-1',
    className,
  );
  const content = (
    <>
      {icon && <Icon name={icon} size={iconSize} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={iconSize} />}
    </>
  );

  if ('to' in rest && rest.to !== undefined) {
    return (
      <RouterTextLink {...(rest as LinkProps)} className={classes}>
        {content}
      </RouterTextLink>
    );
  }
  if ('href' in rest && rest.href !== undefined) {
    const { ref, href, ...anchor } = rest as AnchorHTMLAttributes<HTMLAnchorElement> & {
      href: string;
      ref?: Ref<HTMLAnchorElement>;
    };
    return (
      <LinkPrimitive
        ref={ref}
        href={href}
        className={classes}
        {...BUBBLE_PRESS}
        render={renderNative(anchor, (link) => (
          <a {...link} />
        ))}
      >
        {content}
      </LinkPrimitive>
    );
  }
  const { ref, ...button } = rest as ButtonHTMLAttributes<HTMLButtonElement> & {
    ref?: Ref<HTMLButtonElement>;
  };
  return (
    <ButtonPrimitive ref={ref} className={classes} {...ariaButtonProps(button)}>
      {content}
    </ButtonPrimitive>
  );
}

/** React Aria's Link drawn as react-router's: client-side, `href` from the router. */
function RouterTextLink({
  className,
  children,
  ref,
  ...props
}: LinkProps & { className: string; ref?: Ref<HTMLAnchorElement> }) {
  const href = useHref(props.to, { relative: props.relative });
  return (
    <LinkPrimitive
      ref={ref}
      href={href}
      className={className}
      {...BUBBLE_PRESS}
      render={renderNative(props, (link) => (
        <Link {...(link as unknown as LinkProps)} />
      ))}
    >
      {children}
    </LinkPrimitive>
  );
}

/** "← Zurück zu den Projekten" above a settings-style page title. */
export function BackLink({
  to,
  label = 'Zurück zu den Präsentationen',
  className,
}: {
  to: To;
  label?: string;
  className?: string;
}) {
  return (
    <TextLink to={to} size="body" icon="arrowBack" className={cn('w-fit', className)}>
      {label}
    </TextLink>
  );
}
