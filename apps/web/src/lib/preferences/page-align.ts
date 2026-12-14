import { readString, writeString } from '../storage';

/**
 * Where a page's sheet stands in a window wider than the sheet (`usePageScale`), kept in this
 * browser (`/einstellungen` → Darstellung): `screen` in the middle of the window, so the text stays
 * where it is as the side bar folds in or out (the default); `center` in the middle of the room
 * beside the side bar; or `left` on the title's edge with the room left over at the right. The
 * sheet is never drawn larger than its own size either way – only narrower windows shrink it.
 */
export const PAGE_ALIGN_KEY = 'slider.page.align';
export const PAGE_ALIGNS = ['screen', 'center', 'left'] as const;
export type PageAlign = (typeof PAGE_ALIGNS)[number];

export function readPageAlign(): PageAlign {
  const kept = readString(PAGE_ALIGN_KEY);
  return PAGE_ALIGNS.find((align) => align === kept) ?? 'screen';
}

/** Private mode or blocked storage: the choice just isn't remembered. */
export function storePageAlign(align: PageAlign): void {
  writeString(PAGE_ALIGN_KEY, align);
}
