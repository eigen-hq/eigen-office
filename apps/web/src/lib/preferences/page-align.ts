import { readString, writeString } from '../storage';

/**
 * Where a page's sheet stands in a window wider than the sheet (`usePageScale`), kept in this
 * browser (`/einstellungen` → Darstellung): `center` in the middle of the room (the default, as a
 * sheet stands in Notion or Docs), or `left` on the title's edge with the room left over at the
 * right. The sheet is never drawn larger than its own size either way – only narrower windows
 * shrink it.
 */
export const PAGE_ALIGN_KEY = 'slider.page.align';
export const PAGE_ALIGNS = ['left', 'center'] as const;
export type PageAlign = (typeof PAGE_ALIGNS)[number];

export function readPageAlign(): PageAlign {
  return readString(PAGE_ALIGN_KEY) === 'left' ? 'left' : 'center';
}

/** Private mode or blocked storage: the choice just isn't remembered. */
export function storePageAlign(align: PageAlign): void {
  writeString(PAGE_ALIGN_KEY, align);
}
