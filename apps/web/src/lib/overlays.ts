/**
 * What lies open over the page – a dialog, a menu –, read off shadcn's own elements (their
 * `data-slot`), so the page's keys can step back while one is open.
 */
type OverlayKind = 'dialog' | 'menu';

const SLOTS: Record<OverlayKind, readonly string[]> = {
  dialog: ['dialog-content', 'alert-dialog-content'],
  menu: [
    'popover-content',
    'dropdown-menu-content',
    'dropdown-menu-sub-content',
    'context-menu-content',
    'context-menu-sub-content',
    'select-content',
  ],
};

/**
 * A popover that holds the page while open: React Aria puts an underlay beside a modal one. A
 * non-modal one (suggestions under a field, a format bar, the recorder) leaves the page its keys.
 */
const isModal = (element: Element) =>
  !element.matches('[data-slot$="popover-content"]') ||
  !!element.parentElement?.parentElement?.querySelector(':scope > [data-testid="underlay"]');

/** Something open over the page – of `kinds` (default: any). */
export function overlayOpen({
  kinds = ['dialog', 'menu'],
}: { kinds?: readonly OverlayKind[] } = {}): boolean {
  const selector = kinds
    .flatMap((kind) => SLOTS[kind])
    .map((slot) => `[data-slot="${slot}"]:not([data-exiting])`)
    .join(', ');
  return [...document.querySelectorAll(selector)].some(isModal);
}
