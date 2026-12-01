import type { LiveRun } from '@slider/shared';
import { useEffect, useReducer } from 'react';
import { fontCss } from './fonts';

/*
 * Text measured on a canvas before it is drawn – where a drawing's geometry hangs on its letters'
 * ink (a dimension line's label, Fontwork's letters).
 */

let canvas: CanvasRenderingContext2D | null | undefined;

/** A canvas to measure on; `null` where there is none (server-side rendering, tests). */
export function measuring(): CanvasRenderingContext2D | null {
  if (canvas === undefined)
    canvas =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  return canvas;
}

/** `run`'s font as the canvas takes it, `size` points (px) high. */
export const canvasFont = (run: LiveRun, size: number) =>
  `${run.italic ? 'italic ' : ''}${run.bold ? 700 : 400} ${size}px ${fontCss(run.font)}`;

/** Drawn anew once a font has come in (the canvas measures a fallback till then). */
export function useFontsLoaded() {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    fonts?.addEventListener('loadingdone', tick);
    return () => fonts?.removeEventListener('loadingdone', tick);
  }, []);
}
