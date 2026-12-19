/**
 * What lies open over the page – a dialog, a menu –, read off shadcn's own elements (their
 * `data-slot`), so the page's keys can step back while one is open.
 */
type OverlayKind = 'dialog' | 'menu';

const SLOTS: Record<OverlayKind, readonly string[]> = {
  dialog: ['dialog-content', 'alert-dialog-content', 'sheet-content'],
  menu: [
    'popover-content',
    'dropdown-menu-content',
    'dropdown-menu-sub-content',
    'context-menu-content',
    'context-menu-sub-content',
    'select-content',
    'combobox-content',
  ],
};

/**
 * A popover that holds the page while open: React Aria puts an underlay beside a modal one. A
 * non-modal one (suggestions under a field, a format bar, the recorder) leaves the page its keys.
 */
const isModal = (element: Element) =>
  !element.matches('[data-slot$="popover-content"]') ||
  !!element.parentElement?.parentElement?.querySelector(':scope > [data-testid="underlay"]');

/** The overlay's name: its dialog's label (⌘K's own panel: „Befehle“). */
function nameOf(element: Element): string | undefined {
  const dialog = element.querySelector('[role=dialog], [role=alertdialog]') ?? element;
  const label = dialog.getAttribute('aria-label');
  if (label) return label;
  const by = dialog.getAttribute('aria-labelledby');
  return by ? (document.getElementById(by)?.textContent ?? undefined) : undefined;
}

/** Something open over the page – of `kinds` (default: any), other than the one named `except`. */
export function overlayOpen({
  kinds = ['dialog', 'menu'],
  except,
}: { kinds?: readonly OverlayKind[]; except?: string } = {}): boolean {
  const selector = kinds
    .flatMap((kind) => SLOTS[kind])
    .map((slot) => `[data-slot="${slot}"]:not([data-exiting])`)
    .join(', ');
  for (const element of document.querySelectorAll(selector)) {
    if (except !== undefined && nameOf(element) === except) continue;
    if (!isModal(element)) continue;
    return true;
  }
  return false;
}
