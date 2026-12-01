import type { PaintedElement } from '@slider/shared';
import { darkColor } from '@slider/shared/live-text';
import { useEffect, useState } from 'react';
import { AutoColor, TextView } from './render';

/** The picture's colours averaged on this many pixels a side. */
const SAMPLE = 16;

/**
 * The automatic text colour over a picture as Impress picks it: white over one whose average
 * colour is dark (`darkColor`), else black – the picture laid on white, its pixels averaged.
 * `null` until it is read (or where it cannot be: the letters keep the colour read).
 */
function usePictureAuto(src: string | undefined): string | null {
  const [auto, setAuto] = useState<{ src: string; color: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let current = true;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE;
      canvas.height = SAMPLE;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context || !current) return;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, SAMPLE, SAMPLE);
      context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
      let data: Uint8ClampedArray;
      try {
        data = context.getImageData(0, 0, SAMPLE, SAMPLE).data;
      } catch {
        // A picture of another origin taints the canvas: not read.
        return;
      }
      const sum = [0, 0, 0];
      for (let at = 0; at < data.length; at += 4)
        for (let c = 0; c < 3; c += 1) sum[c]! += data[at + c]!;
      const hex = `#${sum
        .map((total) => Math.round(total / (SAMPLE * SAMPLE)).toString(16).padStart(2, '0'))
        .join('')}`;
      setAuto({ src, color: darkColor(hex) ? '#ffffff' : '#000000' });
    };
    image.src = src;
    return () => {
      current = false;
    };
  }, [src]);
  return auto && auto.src === src ? auto.color : null;
}

/**
 * A table cell's text (`TableView`): its automatic letters over its picture (`picture`, the
 * cell's area) in the colour Impress picks by the picture's average colour.
 */
export function CellText({ live, picture }: { live: PaintedElement; picture?: string }) {
  const auto = usePictureAuto(picture);
  return (
    <AutoColor value={auto}>
      <TextView live={live} />
    </AutoColor>
  );
}
