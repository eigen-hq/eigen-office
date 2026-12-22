import { useMemo, useRef, type ComponentPropsWithRef, type ReactNode } from 'react';
import { mergeRefs } from 'react-aria/mergeRefs';
import { usePanelSlide, usePanelStay } from '@/components/motion';
import { useSidePanelMoves } from '@/lib/page-give';
import { cn } from '@/lib/utils';

/**
 * Side panel over the page (a file's details, a call, cropping a picture): a card at the right edge
 * from tablet up, a bottom sheet on phones. It takes the focus itself (`tabIndex={-1}`), so callers
 * focus it from an effect. It stands in a `PanelPresence` (components/motion.tsx) and slides in and out
 * as `Sheet`. At the right the page's head gives way to it (`data-cloud-panel`), and comes back as it goes.
 */
export function SidePanel({
  className,
  side = 'right',
  style,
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
  // Came and gone, the page's toolbars fit their new width at once (`onSidePanelMoved`).
  const own = useRef<HTMLElement>(null);
  const refs = useMemo(() => mergeRefs(own, ref), [ref]);
  const there = usePanelStay(own);
  const slide = usePanelSlide(side === 'right' ? 'sheet' : side);
  useSidePanelMoves(there);
  return (
    <aside
      data-side-panel
      data-side={side}
      data-cloud-panel={side === 'right' && there ? '' : undefined}
      data-exiting={there ? undefined : ''}
      inert={!there}
      tabIndex={-1}
      {...props}
      ref={refs}
      style={{ ...slide.style, ...style }}
      className={cn(
        'panel-glass fixed z-40 flex flex-col overflow-hidden text-foreground outline-none',
        side === 'left'
          ? 'inset-y-2 left-2 w-3/4 rounded-2xl sm:max-w-sm'
          : side === 'bottom'
            ? 'inset-x-0 bottom-0 mx-auto max-h-[50dvh] w-full max-w-[720px] rounded-t-2xl'
            : cn(
                // Phone: bottom sheet.
                'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl',
                // Tablet and up: a card at the right edge as wide as the sheet (`w-panel`), 8px
                // from the window all round, as the side bar on the left; its left edge where the
                // page's head gives way (`mr-panel-beside`).
                'md:inset-y-2 md:right-2 md:left-auto md:max-h-none md:w-panel md:rounded-2xl',
              ),
        slide.className,
        className,
      )}
    />
  );
}

/** The panel's header: title row and meta lines, as shadcn's sheet header. */
export function SidePanelHeader({ children }: { children: ReactNode }) {
  return <header className="flex flex-col gap-0.5 p-4">{children}</header>;
}
