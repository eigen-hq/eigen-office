import * as React from 'react';
import { cn } from '@/lib/utils';
import { composeRenderProps, Input as InputPrimitive } from 'react-aria-components';

/**
 * A name typed where it stands – a page's title, a row's or tile's on „Umbenennen“: it reads as the
 * words around it – their font, size and colour, no box, no ground (the user, 2026-12-31: „einfach die
 * gleiche Zeile, nur bearbeitbar“) – and is as wide as its words (the user, 2026-12-25).
 */
function TitleInput({ className, ...props }: React.ComponentProps<typeof InputPrimitive>) {
  return (
    <InputPrimitive
      data-slot="title-input"
      className={composeRenderProps(className, (className) =>
        cn(
          'block field-sizing-content max-w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground',
          className,
        ),
      )}
      {...props}
    />
  );
}

export { TitleInput };
