/**
 * All on-slide geometry is stored normalised to the slide box (0–1 on both axes).
 * That keeps anchors pixel-exact at every zoom level and screen size (BER-96, BER-98).
 */

export interface Point {
  x: number;
  y: number;
}
