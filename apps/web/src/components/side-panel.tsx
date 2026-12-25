import { useMemo, useRef, type ComponentPropsWithRef } from 'react';
import { CaretRightIcon } from '@phosphor-icons/react';
import { mergeRefs } from 'react-aria/mergeRefs';
import { usePanelSlide, usePanelStay, usePanelSwipe, WITH_KEYBOARD } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { DrawerHandle } from '@/components/ui/drawer-handle';
import { useSidePanelMoves } from '@/lib/page-give';
import { cn } from '@/lib/utils';

/**
 * Side panel over the page (a file's details, a call, cropping a picture): at the right edge, as high
 * as the window, from tablet up, a bottom sheet on phones. It takes the focus itself (`tabIndex={-1}`), so callers
 * focus it from an effect. It stands in a `PanelPresence` (components/motion.tsx) and slides in and out.
 * Swiped out it closes (`usePanelSwipe`): sideways, the phone's sheet down – which has a handle at its
 * top for it instead of the caret, as Apple's (the user, 2026-12-23).
 * The phone's sheet is not glass (`panel-sheet`, index.css). The keyboard comes over its foot, which
 * leaves it the room, as the page's: so much higher it gets, no higher than the window.
 * At the right the page's head gives way to it (`data-cloud-panel`), and comes back as it goes.
 */
export function SidePanel({
  className,
  side = 'right',
  onClose,
  style,
  ref,
  children,
  ...props
}: ComponentPropsWithRef<'aside'> & {
  /**
   * `left`: a card at the left edge, at every width (a menu that slides in). `bottom`: the
   * phone's sheet at every width, half as high (centred, at most 720 px) – where the page needs its
   * whole width and the upper half stays the page's.
   */
  side?: 'left' | 'right' | 'bottom';
  /** Swiped out: what its caret does. */
  onClose: () => void;
}) {
  // Came and gone, the page's toolbars fit their new width at once (`onSidePanelMoved`).
  const own = useRef<HTMLElement>(null);
  const refs = useMemo(() => mergeRefs(own, ref), [ref]);
  const there = usePanelStay(own);
  const from = side === 'right' ? 'sheet' : side;
  const slide = usePanelSlide(from);
  usePanelSwipe(own, { side: from, there, onClose });
  useSidePanelMoves(there);
  return (
    <aside
      data-side-panel
      data-side={side}
      data-cloud-panel={side === 'right' && there ? '' : undefined}
      data-exiting={there ? undefined : ''}
      inert={!there}
      {...(side !== 'left' && { [WITH_KEYBOARD]: '' })}
      tabIndex={-1}
      {...props}
      ref={refs}
      style={{ ...slide.style, ...style }}
      className={cn(
        'panel-glass fixed z-40 flex flex-col overflow-hidden text-foreground outline-none',
        side !== 'left' && 'max-md:panel-sheet',
        side === 'left'
          ? 'top-[max(0.5rem,var(--page-top))] bottom-2 left-2 w-3/4 rounded-3xl sm:max-w-sm'
          : side === 'bottom'
            ? 'inset-x-0 bottom-0 mx-auto max-h-[min(calc(50dvh+var(--keyboard)),calc(100dvh-var(--page-top)))] w-full pb-(--keyboard) max-w-[720px] rounded-t-3xl'
            : cn(
                // Phone: bottom sheet.
                'inset-x-0 bottom-0 max-h-[min(calc(85dvh+var(--keyboard)),calc(100dvh-var(--page-top)))] rounded-t-3xl pb-[max(var(--keyboard),env(safe-area-inset-bottom))] md:pb-0',
                // Tablet and up: flush with the window's right edge and its whole height, round only
                // at the left (the user, 2026-12-22); as wide as the page's head gives way
                // (`mr-panel`). Its first row level with the page's (`--page-top`).
                'md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-panel md:rounded-l-3xl md:rounded-r-none md:pt-(--page-top)',
              ),
        slide.className,
        className,
      )}
    >
      {side !== 'left' && (
        <DrawerHandle
          aria-label="Schließen"
          className={cn(side === 'right' && 'md:hidden')}
          onPress={onClose}
        />
      )}
      {children}
    </aside>
  );
}

/**
 * Closes a panel at the right: a caret at the left of its head, where the website has its arrow
 * (`PanelClose`; the user, 2026-12-22) – it points where the panel goes. Not on phones: there the
 * sheet has its handle. What the panel is stands at the right end. The settings', the account's … (`MenuPanel`) the other way
 * round: the title left, as a page's, the caret at the right end.
 */
export function SidePanelClose({
  label = 'Schließen (Esc)',
  onPress,
  className,
}: {
  label?: string;
  onPress: () => void;
  /** Its place only. */
  className?: string;
}) {
  return (
    <Button
      aria-label={label}
      title={label}
      variant="ghost"
      size="icon"
      className={cn('max-md:hidden', className)}
      onPress={onPress}
    >
      <CaretRightIcon />
    </Button>
  );
}
