import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * shadcn's `cn`: clsx, then the later of two clashing classes wins. Told our own scale
 * (`styles/index.css`), else `text-body` and `text-fg` count as two colours and one is lost.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['body', 'caption', 'display', 'micro', 'tiny'],
      radius: ['badge', 'chip', 'control', 'control-sm', 'mark', 'panel', 'thumb'],
      shadow: [
        'card-glow',
        'card-rest',
        'float',
        'glow',
        'glow-hover',
        'lift',
        'mark',
        'pin',
        'soft',
      ],
      ease: ['emphasized', 'exit', 'hop', 'overshoot', 'settle', 'sheet', 'symmetric'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
