/**
 * All on-slide geometry is stored normalised to the slide box (0–1 on both axes).
 * That keeps anchors pixel-exact at every zoom level and screen size (BER-96, BER-98).
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clamp01 = (value: number): number => clamp(value, 0, 1);

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
