/*
 * Editing chrome drawn on top of the slide image: resize handles, pin rings. It sits on
 * whatever the slide shows – white paper as often as a dark photo – so it is pure white with an
 * accent edge, not one of the translucent `fg` tokens (which vanish on a white slide). This module
 * is the one place that white lives (design-system exception); the classes are spelled out so
 * Tailwind sees them.
 */

/** A corner handle of a box on the slide (draft box, own boxes, text boxes). */
export const HANDLE_CLASS = 'absolute size-3 touch-none rounded-mark bg-white';

/** Accent edge around a {@link HANDLE_CLASS} handle. */
export const handleRing = (color: string): string => `0 0 0 1.5px ${color}`;

/**
 * The faint fill of a box on the slide under the pointer or a comment's (`ShapeOutline`), also of
 * an element under the pointer while editing – the same in review and edit mode.
 */
export const markTint = (color: string, percent = 10): string =>
  `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** Halo around a lit (emphasised or dragged) frame on the slide. */
export const frameHalo = (color: string): string =>
  `0 0 0 3px color-mix(in srgb, ${color} 30%, transparent)`;

/** The dot of a comment pin: white ring and an even shadow around it. */
export const PIN_DOT_RING = 'shadow-[0_0_0_2px_white,var(--shadow-pin)]';

/** The draft's pin: white ring plus a soft white halo (it is still being placed). */
export const DRAFT_PIN_RING = 'shadow-[0_0_0_2px_white,0_0_0_6px_var(--color-surface-4)]';
