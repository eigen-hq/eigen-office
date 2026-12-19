import { createElement } from 'react';
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/*
 * shadcn has no link of its own: React Aria's Link (an address) and Button (a press) inside a line
 * of text, in the look of shadcn's button `variant="link"` – its classes without the button's box,
 * which would break the line. Ours: `title` – React Aria leaves it off its element.
 */

/** shadcn's button `variant="link"` (`components/ui/button`). */
const linkClass = 'text-primary underline-offset-4 hover:underline';

type LinkProps = Omit<LinkPrimitiveProps, 'className'> & {
  className?: string;
  /** Ours: the native hint – React Aria leaves `title` off its element. */
  title?: string;
};

function Link({ className, title, ...props }: LinkProps) {
  return (
    <LinkPrimitive
      data-slot="link"
      className={cn(linkClass, className)}
      render={
        title === undefined
          ? undefined
          : (theirs) =>
              createElement('href' in theirs && theirs.href ? 'a' : 'span', { ...theirs, title })
      }
      {...props}
    />
  );
}

type InlineButtonProps = Omit<ButtonPrimitiveProps, 'className'> & {
  className?: string;
  /** Ours: the native hint – React Aria leaves `title` off its element. */
  title?: string;
};

function InlineButton({ className, title, ...props }: InlineButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="link"
      className={cn(linkClass, className)}
      render={title === undefined ? undefined : (theirs) => <button {...theirs} title={title} />}
      {...props}
    />
  );
}

export { InlineButton, Link, linkClass, type InlineButtonProps, type LinkProps };
