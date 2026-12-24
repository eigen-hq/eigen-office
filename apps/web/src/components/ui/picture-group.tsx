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
 * around the picked one. On the row grid: the picture two rows high, its name in the third.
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
  picture,
  children,
  ...props
}: Omit<RadioProps, 'children'> & {
  /** What it shows, for the eye only; fills its box. */
  picture: ReactNode;
  /** Its name, under it. */
  children: ReactNode;
}) {
  return (
    <RadioPrimitive
      data-slot="picture-group-item"
      className={composeRenderProps(className, (className) =>
        cn(
          'group/picture flex w-26 cursor-pointer flex-col gap-1 outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50',
          className,
        ),
      )}
      {...props}
    >
      <span
        aria-hidden
        className="block h-17 overflow-hidden rounded-lg ring-1 ring-foreground/15 transition-shadow group-data-focus-visible/picture:outline-3 group-data-focus-visible/picture:outline-offset-2 group-data-focus-visible/picture:outline-ring/50 group-not-data-selected/picture:group-data-hovered/picture:ring-foreground/40 group-data-selected/picture:ring-2 group-data-selected/picture:ring-primary"
      >
        {picture}
      </span>
      <span className="flex h-(--row-height) items-center justify-center text-sm font-medium whitespace-nowrap text-muted-foreground group-data-hovered/picture:text-foreground group-data-selected/picture:text-foreground">
        {children}
      </span>
    </RadioPrimitive>
  );
}

export { PictureGroup, PictureGroupItem };
