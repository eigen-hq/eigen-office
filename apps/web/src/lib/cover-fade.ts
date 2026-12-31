/** Eased stops from fully there (`from`%) to gone (`to`%), as a mask: smooth-step, no hard edge. */
const easedFade = (from: number, to: number) =>
  `linear-gradient(to bottom, ${[
    [0, 1],
    [0, 1],
    [0.17, 0.9],
    [0.34, 0.7],
    [0.5, 0.45],
    [0.67, 0.22],
    [0.84, 0.07],
    [1, 0],
  ]
    .map(
      ([at, alpha], index) =>
        `rgb(0 0 0 / ${alpha}) ${index === 0 ? 0 : from + at! * (to - from)}%`,
    )
    .join(', ')})`;

/**
 * The cover runs out at the bottom not by fading to white over it but by its own colours turning
 * light: the picture itself gives way early (`COVER_FADE`) to a blurred, brighter, more saturated
 * copy of it (`COVER_GLOW`, its glow), which then runs into the page's ground – the colours pale
 * towards white instead of greying (the user, 2026-12-20). In the dark the glow darkens instead.
 */
export const COVER_FADE = easedFade(20, 80);
export const COVER_GLOW = easedFade(45, 100);

/**
 * The same for a face (`PanelHead`'s `cover`): most of it stays whole, only its foot runs out, where
 * the name stands.
 */
export const PORTRAIT_FADE = easedFade(55, 92);
export const PORTRAIT_GLOW = easedFade(75, 100);
