import type * as React from 'react';
import {
  ColorArea as ColorAreaPrimitive,
  ColorField as ColorFieldPrimitive,
  ColorSlider as ColorSliderPrimitive,
  ColorSwatch as ColorSwatchPrimitive,
  ColorSwatchPicker as ColorSwatchPickerPrimitive,
  ColorSwatchPickerItem as ColorSwatchPickerItemPrimitive,
  ColorThumb as ColorThumbPrimitive,
  composeRenderProps,
  Input as InputPrimitive,
  SliderTrack,
  type ColorAreaProps,
  type ColorFieldProps,
  type ColorSliderProps,
  type ColorSwatchPickerItemProps,
  type ColorSwatchPickerProps,
  type ColorSwatchProps,
  type ColorThumbProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * shadcn has no colour pickers: these are React Aria's in shadcn's manner – the slider's thumb
 * (white, a ring on focus), its track's height and round ends, the input's box, rounded-lg.
 */

function ColorThumb({ className, ...props }: ColorThumbProps) {
  return (
    <ColorThumbPrimitive
      data-slot="color-thumb"
      className={composeRenderProps(className, (className) =>
        cn(
          'size-4 rounded-full border-2 border-white shadow-sm ring-1 ring-black/10 transition-[box-shadow] outline-hidden',
          'data-dragging:ring-3 data-dragging:ring-ring/50 data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
          className,
        ),
      )}
      {...props}
    />
  );
}

/** A field of two channels (saturation × brightness), picked by pointer or arrows. */
function ColorArea({ className, ...props }: Omit<ColorAreaProps, 'children'>) {
  return (
    <ColorAreaPrimitive
      data-slot="color-area"
      className={composeRenderProps(className, (className) =>
        cn('h-36 w-full shrink-0 rounded-lg data-disabled:opacity-50', className),
      )}
      {...props}
    >
      <ColorThumb />
    </ColorAreaPrimitive>
  );
}

/** One channel (the hue, the opacity) along a bar. */
function ColorSlider({ className, ...props }: Omit<ColorSliderProps, 'children'>) {
  return (
    <ColorSliderPrimitive
      data-slot="color-slider"
      className={composeRenderProps(className, (className) =>
        cn('flex w-full flex-col data-disabled:opacity-50', className),
      )}
      {...props}
    >
      <SliderTrack
        data-slot="color-slider-track"
        className="relative h-3 w-full rounded-full ring-1 ring-foreground/10 ring-inset"
      >
        <ColorThumb className="top-1/2 -translate-y-1/2" />
      </SliderTrack>
    </ColorSliderPrimitive>
  );
}

function ColorSwatch({ className, ...props }: ColorSwatchProps) {
  return (
    <ColorSwatchPrimitive
      data-slot="color-swatch"
      className={composeRenderProps(className, (className) =>
        cn('size-full rounded-full ring-1 ring-foreground/10 ring-inset', className),
      )}
      {...props}
    />
  );
}

function ColorSwatchPicker({ className, ...props }: ColorSwatchPickerProps) {
  return (
    <ColorSwatchPickerPrimitive
      data-slot="color-swatch-picker"
      className={composeRenderProps(className, (className) =>
        cn('flex flex-wrap items-center gap-2', className),
      )}
      {...props}
    />
  );
}

function ColorSwatchPickerItem({ className, ...props }: ColorSwatchPickerItemProps) {
  return (
    <ColorSwatchPickerItemPrimitive
      data-slot="color-swatch-picker-item"
      className={composeRenderProps(className, (className) =>
        cn(
          'relative flex size-7 shrink-0 items-center justify-center rounded-full outline-hidden transition-[box-shadow]',
          'data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
          'data-disabled:cursor-wait',
          className,
        ),
      )}
      {...props}
    />
  );
}

/** A colour typed as hex, in shadcn's input. */
function ColorField({
  className,
  inputProps,
  ...props
}: ColorFieldProps & { inputProps?: React.ComponentProps<typeof InputPrimitive> }) {
  return (
    <ColorFieldPrimitive
      data-slot="color-field"
      className={composeRenderProps(className, (className) => cn('flex min-w-0 flex-1', className))}
      {...props}
    >
      <InputPrimitive
        data-slot="input"
        {...inputProps}
        className={cn(
          'h-7 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-xs uppercase tabular-nums transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30',
          inputProps?.className as string | undefined,
        )}
      />
    </ColorFieldPrimitive>
  );
}

export {
  ColorArea,
  ColorField,
  ColorSlider,
  ColorSwatch,
  ColorSwatchPicker,
  ColorSwatchPickerItem,
  ColorThumb,
};
