import type * as React from 'react';
import { createElement } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components';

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
          // Its hover in dark as in light, the whole `bg-muted` – shadcn's half was hardly seen (the
          // user, 2026-12-19).
          // In a page's head no ground at all: as the tabs there (`page-head`, index.css).
          'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground page-head:text-(color:--head-ink) page-head:hover:bg-transparent page-head:hover:text-foreground page-head:aria-expanded:bg-transparent page-head:aria-expanded:text-foreground',
        destructive:
          'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-(--row-height) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        icon: 'size-(--row-height)',
        'icon-xs':
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm':
          'size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg',
        'icon-lg': 'size-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/**
 * Ours: a drag handle's pointer down (`setPointerCapture`) keeps the pointer – React Aria's press
 * lets go of it right after.
 */
function keepCapture(
  ours: React.PointerEventHandler<HTMLButtonElement>,
  theirs: React.PointerEventHandler<HTMLButtonElement> | undefined,
): React.PointerEventHandler<HTMLButtonElement> {
  return (event) => {
    ours(event);
    const element = event.currentTarget;
    const kept = element.hasPointerCapture(event.pointerId);
    theirs?.(event);
    if (kept && !element.hasPointerCapture(event.pointerId))
      element.setPointerCapture(event.pointerId);
  };
}

function Button({
  className,
  variant = 'default',
  size = 'default',
  title,
  onPointerDown,
  ...props
}: Omit<ButtonPrimitiveProps, 'className'> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    /** Ours: the native hint – React Aria leaves `title` off its element. */
    title?: string;
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      render={
        title === undefined && !onPointerDown
          ? undefined
          : (theirs) => (
              <button
                {...theirs}
                title={title}
                onPointerDown={
                  onPointerDown
                    ? keepCapture(onPointerDown, theirs.onPointerDown)
                    : theirs.onPointerDown
                }
              />
            )
      }
      {...props}
    />
  );
}

function LinkButton({
  className,
  variant = 'default',
  size = 'default',
  title,
  ...props
}: Omit<LinkPrimitiveProps, 'className'> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    /** Ours: the native hint – React Aria leaves `title` off its element. */
    title?: string;
  }) {
  return (
    <LinkPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      render={
        title === undefined
          ? undefined
          : (theirs) =>
              createElement('href' in theirs && theirs.href ? 'a' : 'span', {
                ...theirs,
                title,
              })
      }
      {...props}
    />
  );
}

export { Button, LinkButton, buttonVariants };
