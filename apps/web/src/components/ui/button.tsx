import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { bubblePress, renderNative, type NativeProps } from '@/lib/aria-native';
import { cn } from '@/lib/utils';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components';

const TOUCH =
  "pointer-coarse:after:absolute pointer-coarse:after:-inset-1 pointer-coarse:after:content-[''] pointer-coarse:[&:not(.absolute,.fixed,.sticky)]:relative";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/80',
        outline:
          'border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
        ghost:
          'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
        destructive:
          'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        // Ours: a start screen's main action (login, a link's way in).
        xl: 'h-11 gap-2 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4',
        // Under 40px a finger on a touch screen hits 4px around it too (unseen) – no further, or
        // it would take a tap meant for the button beside it.
        icon: `size-8 ${TOUCH}`,
        'icon-xs': `size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3 ${TOUCH}`,
        'icon-sm': `size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg ${TOUCH}`,
        'icon-lg': `size-9 ${TOUCH}`,
        // Ours: the call's big round buttons (40px, a finger's size already).
        'icon-xl': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

type ButtonProps = Omit<
  ButtonPrimitiveProps,
  'className' | 'onKeyDown' | 'onPointerDown' | 'onMouseDown'
> &
  NativeProps<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
  };

function Button({
  className,
  variant = 'default',
  size = 'default',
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
}: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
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

type LinkButtonProps = Omit<
  LinkPrimitiveProps,
  'className' | 'onKeyDown' | 'onPointerDown' | 'onMouseDown'
> &
  NativeProps<HTMLAnchorElement> &
  React.RefAttributes<HTMLAnchorElement> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
  };

function LinkButton({
  className,
  variant = 'default',
  size = 'default',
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
}: LinkButtonProps) {
  return (
    <LinkPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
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

export { Button, LinkButton, buttonVariants, type ButtonProps, type LinkButtonProps };
