import {
  useCallback,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
  type ReactNode,
} from 'react';
import { prefersReducedMotion } from '@/lib/motion';
import { panelMoves, SIDE_PANEL_MOVED } from '@/lib/page-give';
import { cn } from '@/lib/utils';

/**
 * A panel that went (its caller no longer draws it) slides out as it came in, while the page
 * slides back: a still copy of it, inert and without its hooks (`data-cloud-panel` – so the page
 * gives the room back in the same frame), eased the same way and gone at the end. Not where
 * another panel took its place at once (that one slides in) or reduced motion is asked for.
 */
function slideOut(node: HTMLElement) {
  if (node.isConnected || prefersReducedMotion()) return;
  const side = node.dataset.side;
  const replaced = [...document.querySelectorAll<HTMLElement>('[data-side-panel]')].some(
    (other) => other.dataset.side === side,
  );
  if (replaced) return;
  const copy = node.cloneNode(true) as HTMLElement;
  for (const { name } of [...copy.attributes])
    if (name.startsWith('data-') && name !== 'data-side') copy.removeAttribute(name);
  for (const each of copy.querySelectorAll('[id]')) each.removeAttribute('id');
  copy.removeAttribute('id');
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.style.pointerEvents = 'none';
  // Where it stood, without sliding in again (`starting:`), then off as it came.
  copy.style.transition = 'none';
  document.body.append(copy);
  void copy.offsetWidth;
  copy.style.transition = '';
  if (side === 'left') copy.style.translate = 'calc(-100% - 12px) 0';
  else if (side === 'right' && matchMedia('(min-width: 768px)').matches)
    copy.style.right = `-${copy.offsetWidth}px`;
  else copy.style.translate = '0 100%';
  const done = () => copy.remove();
  copy.addEventListener('transitionend', (event) => event.target === copy && done());
  window.setTimeout(done, 600);
}

/**
 * Side panel over the page (a file's details, a call, cropping a picture): a floating glass card at
 * the right edge from tablet up, a bottom sheet on phones. It slides in when it mounts and takes
 * the focus itself (`tabIndex={-1}`), so callers focus it from an effect – and slides out the same
 * way when it goes (`slideOut`). `data-side-panel` tells `slideOut` another panel took its place;
 * callers add their own `data-*` hook.
 */
export function SidePanel({
  className,
  side = 'right',
  ref,
  ...props
}: ComponentPropsWithRef<'aside'> & {
  /**
   * `left`: the same card at the left edge, at every width (a menu that slides in). `bottom`: the
   * phone's sheet at every width, half as high (centred, at most 720 px) – where the page needs its
   * whole width and the upper half stays the page's.
   */
  side?: 'left' | 'right' | 'bottom';
}) {
  const own = useRef<HTMLElement | null>(null);
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      panelMoves();
      own.current = node;
      if (typeof ref === 'function') return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  // Gone: it slides out (`slideOut`) – after the commit, so a remount (React's strict mode) or
  // another panel in its place is seen.
  // Came and gone, the page's toolbars fit their new width at once (`onSidePanelMoved`) –
  // after the commit, the copy that slides out (without its hooks) already in its place.
  useLayoutEffect(() => {
    const node = own.current;
    const moved = () => window.dispatchEvent(new Event(SIDE_PANEL_MOVED));
    queueMicrotask(moved);
    return () => {
      queueMicrotask(() => {
        if (node) slideOut(node);
        moved();
      });
    };
  }, []);
  return (
    <aside
      data-side-panel
      data-side={side}
      tabIndex={-1}
      {...props}
      ref={setRef}
      className={cn(
        'glass-floating fixed z-(--z-panel) flex flex-col overflow-hidden outline-none',
        // `right` beside `translate`: at the right edge it slides by `right`, a layout property as
        // the page's margin giving way – both move in the same frames, never one ahead.
        'motion-panel',
        side === 'left'
          ? 'inset-y-3 left-3 w-[min(320px,calc(100vw-24px))] rounded-panel starting:-translate-x-[calc(100%+12px)]'
          : side === 'bottom'
            ? 'inset-x-0 bottom-0 mx-auto max-h-[50dvh] w-full max-w-[720px] rounded-t-panel starting:translate-y-full'
            : cn(
                // Phone: bottom sheet.
                'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-panel starting:translate-y-full',
                // Tablet and up: a floating glass card at the right edge – 8px from the window all
                // round, as the side bar on the left; its top level with the cover's (which hangs
                // 4px over the page's head); its left edge where the page gives way (`mr-[412px]`).
                'md:inset-y-2 md:right-2 md:left-auto md:max-h-none md:w-[404px] md:rounded-panel md:starting:-right-[404px] md:starting:translate-y-0',
              ),
        className,
      )}
    />
  );
}

/** The panel's header: title row and meta lines above a hairline. */
export function SidePanelHeader({
  gap = 'md',
  children,
}: {
  /** Space between the header rows: `sm` 6px, `md` 10px. */
  gap?: 'sm' | 'md';
  children: ReactNode;
}) {
  return (
    <header
      className={cn(
        'flex flex-col border-b border-hairline px-5 pt-[18px] pb-3.5',
        gap === 'sm' ? 'gap-1.5' : 'gap-2.5',
      )}
    >
      {children}
    </header>
  );
}
