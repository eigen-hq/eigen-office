import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components';
import { bubblePress, renderNative, type NativeProps } from '@/lib/aria-native';
import { cn } from '@/lib/utils';

/*
 * A link in text's look – shadcn has none: its `link` button is a button-sized box
 * (`inline-flex whitespace-nowrap`), too big for running text and never wrapping. `Link` is React
 * Aria's Link (`href`: the router's way for an address in the app, `app/AriaRouter.tsx`);
 * `InlineButton` the same look on React Aria's Button – an action, not a way somewhere.
 */
// Its icons keep the size they are given (`Icon`'s own, 24px unless set) – a link wraps rows,
// marks and pictures whose size is theirs, not only a glyph beside its words.
const linkVariants = cva(
  'has-data-[icon]:inline-flex has-data-[icon]:items-center has-data-[icon]:gap-1 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Back links, breadcrumbs, „Kopieren“.
        quiet: 'text-fg-subtle',
        // Secondary ways out („Zu den Projekten“).
        underline: 'text-fg-muted underline underline-offset-4',
        // A link inside running text.
        inline: 'text-fg underline underline-offset-2 hover:opacity-80',
        // A web address in a comment.
        mention: 'text-mention underline underline-offset-2',
      },
      size: {
        inherit: '',
        xs: 'text-xs',
        sm: 'text-sm',
        body: 'text-body',
      },
    },
    defaultVariants: {
      variant: 'quiet',
      size: 'inherit',
    },
  },
);

type LinkProps = Omit<
  LinkPrimitiveProps,
  'className' | 'onKeyDown' | 'onPointerDown' | 'onMouseDown'
> &
  NativeProps<HTMLAnchorElement> &
  React.RefAttributes<HTMLAnchorElement> &
  VariantProps<typeof linkVariants> & {
    className?: string;
  };

function Link({
  className,
  variant = 'quiet',
  size = 'inherit',
  title,
  tabIndex,
  'aria-busy': ariaBusy,
  'aria-keyshortcuts': ariaKeyShortcuts,
  onKeyDown,
  onPointerDown,
  onMouseDown,
  onPressStart,
  onPressUp,
  onPressEnd,
  ...props
}: LinkProps) {
  return (
    <LinkPrimitive
      data-slot="link"
      className={cn(linkVariants({ variant, size, className }))}
      {...props}
      {...bubblePress({ onPressStart, onPressUp, onPressEnd })}
      render={renderNative(
        {
          title,
          tabIndex,
          'aria-busy': ariaBusy,
          'aria-keyshortcuts': ariaKeyShortcuts,
          onKeyDown,
          onPointerDown,
          onMouseDown,
        },
        'span',
      )}
    />
  );
}

type InlineButtonProps = Omit<
  ButtonPrimitiveProps,
  'className' | 'onKeyDown' | 'onPointerDown' | 'onMouseDown'
> &
  NativeProps<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof linkVariants> & {
    className?: string;
  };

function InlineButton({
  className,
  variant = 'quiet',
  size = 'inherit',
  title,
  tabIndex,
  'aria-busy': ariaBusy,
  'aria-keyshortcuts': ariaKeyShortcuts,
  onKeyDown,
  onPointerDown,
  onMouseDown,
  onPressStart,
  onPressUp,
  onPressEnd,
  ...props
}: InlineButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="link"
      className={cn(linkVariants({ variant, size, className }))}
      {...props}
      {...bubblePress({ onPressStart, onPressUp, onPressEnd })}
      render={renderNative(
        {
          title,
          tabIndex,
          'aria-busy': ariaBusy,
          'aria-keyshortcuts': ariaKeyShortcuts,
          onKeyDown,
          onPointerDown,
          onMouseDown,
        },
        'button',
      )}
    />
  );
}

export { InlineButton, Link, linkVariants, type InlineButtonProps, type LinkProps };
