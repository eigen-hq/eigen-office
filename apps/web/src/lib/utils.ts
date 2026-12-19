import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * shadcn's `cn`: clsx, then the later of two clashing classes wins. TEMP until
 * sender/attachments/integrations/workspaces are swept: told the old names they still use
 * (`styles/index.css`, TEMP), else `text-body` and `text-fg` count as two colours and one is lost.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['body', 'caption', 'display', 'micro'],
      radius: ['badge', 'chip', 'control', 'control-sm', 'mark', 'panel'],
      shadow: ['float'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
