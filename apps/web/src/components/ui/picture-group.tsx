import type { ReactNode } from 'react';
import {
  composeRenderProps,
  Radio as RadioPrimitive,
  RadioGroup as RadioGroupPrimitive,
  type RadioGroupProps,
  type RadioProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * A choice between pictures of what it does (light or dark, rows or tiles): shadcn has none, so
 * this is React Aria's radio group in shadcn's manner – its radius, its ring on focus, `primary`
 * around the picked one. On the row grid: the picture two rows high, its name in the third; `sm`:
 * both in two rows, their names small, narrow enough to stand beside the setting's name (on a
 * phone they share the row's width).
 */

function PictureGroup({ className, ...props }: RadioGroupProps) {
  return (
    <RadioGroupPrimitive
      data-slot="picture-group"
      orientation="horizontal"
      className={composeRenderProps(className, (className) => cn('flex gap-2', className))}
      {...props}
    />
  );
}

function PictureGroupItem({
  className,
  size = 'default',
  picture,
  children,
  ...props
}: Omit<RadioProps, 'children'> & {
  /** What it shows, for the eye only; fills its box. */
  picture: ReactNode;
  size?: 'default' | 'sm';
  /** Its name, under it. */
  children: ReactNode;
}) {
  return (
    <RadioPrimitive
      data-slot="picture-group-item"
      data-size={size}
      className={composeRenderProps(className, (className) =>
        cn(
          'group/picture flex w-26 data-[size=sm]:w-20 max-sm:data-[size=sm]:w-auto max-sm:data-[size=sm]:min-w-0 max-sm:data-[size=sm]:flex-1 data-[size=sm]:h-17 pointer-coarse:data-[size=sm]:h-19 cursor-pointer flex-col gap-1 outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50',
          className,
        ),
      )}
      {...props}
    >
      <span
        aria-hidden
        className="block h-17 group-data-[size=sm]/picture:h-11 pointer-coarse:group-data-[size=sm]/picture:h-13 overflow-hidden rounded-lg ring-1 ring-foreground/15 transition-shadow group-data-focus-visible/picture:outline-3 group-data-focus-visible/picture:outline-offset-2 group-data-focus-visible/picture:outline-ring/50 group-not-data-selected/picture:group-data-hovered/picture:ring-foreground/40 group-data-selected/picture:ring-2 group-data-selected/picture:ring-primary"
      >
        {picture}
      </span>
      <span className="flex h-(--row-height) group-data-[size=sm]/picture:h-4 items-center justify-center text-sm group-data-[size=sm]/picture:text-xs font-medium whitespace-nowrap text-muted-foreground group-data-hovered/picture:text-foreground group-data-selected/picture:text-foreground">
        {children}
      </span>
    </RadioPrimitive>
  );
}

export { PictureGroup, PictureGroupItem };
