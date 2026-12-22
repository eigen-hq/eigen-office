import { useEffect, useEffectEvent, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useInteractOutside } from 'react-aria/useInteractOutside';
import { useSearchParams } from 'react-router';
import { XIcon } from '@phosphor-icons/react';
import { PanelPresence } from '@/components/motion';
import { SidePanel } from '@/components/side-panel';
import { Button } from '@/components/ui/button';
import { isTextTarget } from '@/lib/dom';
import { overlayOpen } from '@/lib/overlays';
import { SIDE_PANEL_PARAMS } from '@/lib/routes';
import { cn } from '@/lib/utils';

/** Closes the one open: one panel beside the page, also where each button keeps its own state. */
let closeOpen: (() => void) | null = null;

/**
 * What one of the app's own buttons opens beside the page – the settings, the account, the
 * workspace, cutting a picture: a `SidePanel` as a to-do's, so the page beside it stays in use (the
 * user, 2026-12-22; under a modal one nothing beside it hovers or can be clicked). ✕ or Esc closes
 * it, not a press beside it (but `onLeave`). One panel at a time: it takes the place of the one in
 * the address (a to-do, a file's details …) and gives way to the next. In the body: the side bar it
 * is opened from cuts at its sides.
 */
export function MenuPanel({
  open,
  loading = false,
  onClose,
  onLeave,
  returnFocusTo,
  mark,
  title,
  description,
  children,
}: {
  open: boolean;
  /** Asked for, what it shows still on its way: another panel open stays till then (`PanelPresence`). */
  loading?: boolean;
  onClose: () => void;
  /**
   * Work in it that leaving it keeps (`CropPanel`): called in place of `onClose` as another panel
   * takes its place, and by a press beside it – which then closes it too.
   */
  onLeave?: () => void;
  /** Where the focus goes back to, where that is not what had it as the panel opened. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  /** Before the title: whose it is (a picture, a logo). */
  mark?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);
  const [params, setParams] = useSearchParams();

  const opened = useEffectEvent(() => {
    opener.current = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    if (!SIDE_PANEL_PARAMS.some((each) => params.has(each))) return;
    setParams((current) => {
      const after = new URLSearchParams(current);
      for (const each of SIDE_PANEL_PARAMS) after.delete(each);
      return after;
    });
  });
  const giveWay = useEffectEvent(() => (onLeave ?? onClose)());
  useEffect(() => {
    if (!open) return;
    closeOpen?.();
    const close = () => giveWay();
    closeOpen = close;
    opened();
    return () => {
      if (closeOpen === close) closeOpen = null;
    };
  }, [open]);

  // Another one comes into the address while this one is open.
  const beside = SIDE_PANEL_PARAMS.map((each) => params.get(each) ?? '').join(' ');
  const besideChanged = useEffectEvent(() => {
    if (open && beside.trim()) giveWay();
  });
  useEffect(() => besideChanged(), [beside]);

  useInteractOutside({
    ref: panel,
    isDisabled: !open || !onLeave,
    onInteractOutside: () => onLeave?.(),
  });

  // Closed by hand, the focus goes back to the button – unless it is at work in the page.
  const close = () => {
    const at = document.activeElement;
    const button = returnFocusTo?.current ?? opener.current;
    if (
      (!at || at === document.body || panel.current?.contains(at)) &&
      button instanceof HTMLElement &&
      button.isConnected
    )
      button.focus({ preventScroll: true });
    onClose();
  };
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!open || event.key !== 'Escape' || event.defaultPrevented) return;
    if (isTextTarget(event.target) || overlayOpen()) return;
    event.preventDefault();
    close();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return createPortal(
    <PanelPresence loading={loading}>
      {open && (
        <SidePanel ref={panel} aria-labelledby={titleId} className="gap-1 text-sm">
          {/* On the row grid, level with the page beside it (the user, 2026-12-22): the title in the
              first row, what follows in the second – a mark or a line under the title takes both. The
              title reads as the breadcrumbs' last (`BreadcrumbPage`). ✕ in the first row, its icon as far
              from the edge as the title and the rows' ends (16px). */}
          <header
            className={cn(
              'page-head flex shrink-0 items-center gap-3 pr-2 pl-4',
              mark || description ? 'h-17' : 'h-8',
            )}
          >
            {mark}
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 id={titleId} className="truncate text-sm font-normal text-foreground">
                {title}
              </h2>
              {description && <p className="truncate text-muted-foreground">{description}</p>}
            </div>
            <Button
              aria-label="Schließen (Esc)"
              title="Schließen (Esc)"
              variant="ghost"
              size="icon"
              className="self-start"
              onPress={close}
            >
              <XIcon />
            </Button>
          </header>
          {children}
        </SidePanel>
      )}
    </PanelPresence>,
    document.body,
  );
}
