import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useInteractOutside } from 'react-aria/useInteractOutside';
import { useLocation, useSearchParams } from 'react-router';
import { PanelPresence, WITH_KEYBOARD } from '@/components/motion';
import { PanelHead, PanelNote } from '@/components/panel';
import { SidePanel } from '@/components/side-panel';
import { groundClass } from '@/components/ui/bottom-nav';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useEscapeToClose } from '@/hooks/use-escape-to-close';
import {
  BarActionsProvider,
  BarFieldProvider,
  PathEndProvider,
  PHONE_QUERY,
  SearchRowProvider,
} from '@/lib/path-end';
import { SIDE_PANEL_PARAMS } from '@/lib/routes';
import { cn } from '@/lib/utils';

/**
 * What closes the ones open: one panel beside the page, also where each button keeps its own state –
 * and the one opened from it (`PanelHost`).
 */
const openPanels = new Set<() => void>();

/** Below md a side panel is a sheet over the page (`SidePanel`). */
const SHEET_QUERY = '(max-width: 767px)';

/**
 * The panel this one is opened from (cutting one's picture, from the settings): it stands in its
 * place, and that one is there again, as it was, once this one closes. `cover` hides it – with what
 * gets the focus as it comes back; what it returns shows it.
 */
const PanelHost = createContext<{
  cover: (focusAfter: () => Element | null) => () => void;
} | null>(null);

/**
 * What one of the app's own buttons opens beside the page – the settings, the workspace, cutting
 * a picture: a `SidePanel` as a to-do's, so the page beside it stays in use (the
 * user, 2026-12-22; under a modal one nothing beside it hovers or can be clicked). The ✕, Esc
 * or a swipe closes it, not a press beside it (but `onLeave`). One panel at a time: it takes the place of the one in
 * the address (a to-do, a file's details …) and gives way to the next; one opened from it takes its
 * place till that closes (`PanelHost`). On phones, a sheet over the page, it closes as one goes to
 * another page from it. In the body: the side bar it is opened from cuts at its sides.
 */
export function MenuPanel({
  open,
  loading = false,
  onClose,
  onLeave,
  returnFocusTo,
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
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);
  const [params, setParams] = useSearchParams();
  const host = use(PanelHost);
  const [covered, setCovered] = useState(false);
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  const [searchRow, setSearchRow] = useState<HTMLElement | null>(null);
  const focusAfter = useRef<(() => Element | null) | null>(null);
  const cover = useCallback((after: () => Element | null) => {
    focusAfter.current = after;
    setCovered(true);
    return () => setCovered(false);
  }, []);
  const [asHost] = useState(() => ({ cover }));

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
    // The one opened from another first: it keeps its work (`onLeave`).
    if (!host) for (const each of [...openPanels].reverse()) each();
    const close = () => giveWay();
    openPanels.add(close);
    opened();
    const uncover = host?.cover(() => returnFocusTo?.current ?? opener.current);
    return () => {
      openPanels.delete(close);
      uncover?.();
    };
  }, [open, host, returnFocusTo]);

  // The one opened from it is gone: the focus goes back to what opened that – hidden till now.
  useEffect(() => {
    if (covered || !focusAfter.current) return;
    const button = focusAfter.current();
    focusAfter.current = null;
    const at = document.activeElement;
    if (at && at !== document.body && !at.closest('[data-side-panel]')) return;
    if (button instanceof HTMLElement && button.isConnected) button.focus({ preventScroll: true });
  }, [covered]);

  const { pathname } = useLocation();
  const sheet = useMediaQuery(SHEET_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const pageChanged = useEffectEvent(() => {
    if (open && sheet) giveWay();
  });
  const page = useRef(pathname);
  useEffect(() => {
    if (page.current === pathname) return;
    page.current = pathname;
    pageChanged();
  }, [pathname]);

  // Another one comes into the address while this one is open.
  const beside = SIDE_PANEL_PARAMS.map((each) => params.get(each) ?? '').join(' ');
  const besideChanged = useEffectEvent(() => {
    if (open && beside.trim()) giveWay();
  });
  useEffect(() => besideChanged(), [beside]);

  useInteractOutside({
    ref: panel,
    isDisabled: !open || covered || !onLeave,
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
  useEscapeToClose(open && !covered, close);

  return createPortal(
    <PanelPresence loading={loading}>
      {open && (
        <SidePanel
          ref={panel}
          aria-labelledby={titleId}
          onClose={close}
          // Not `invisible`: its buttons' transition kept them hidden a moment, no focus went back.
          className={cn('text-sm', covered && 'opacity-0')}
          {...(covered && { inert: true })}
        >
          {/* The head as every panel's (`PanelHead`), before its ✕ the search of what is in it
              (`ViewSearch`), which open takes all the room the title leaves, as in a page's head
              (the user, 2026-12-22). A phone's sheet: its handle in the title's place (the user,
              2026-12-23), the search floats at its foot. */}
          <div className={cn('contents', !description && 'max-sm:*:sr-only')}>
            <PanelHead id={titleId} title={title} onClose={close}>
              <div ref={setSearchSlot} className="flex min-w-0 flex-1 items-center justify-end" />
            </PanelHead>
          </div>
          {description && (
            <div className="my-1 px-3">
              <PanelNote>{description}</PanelNote>
            </div>
          )}
          {/* A phone's sheet shows no head: the search floats at its foot, as a page's (below). */}
          <PathEndProvider value={phone ? null : searchSlot}>
            {/* Opened from a page: the phone's bar holds that page's things, not the panel's. */}
            <BarFieldProvider value={null}>
              <BarActionsProvider value={null}>
                <SearchRowProvider value={searchRow}>
                  <PanelHost value={asHost}>{children}</PanelHost>
                </SearchRowProvider>
              </BarActionsProvider>
            </BarFieldProvider>
          </PathEndProvider>
          {/* The page's search in the bar's look and place (`BottomNav`; the user, 2026-12-27), over the
              keyboard as that comes; the rows roll on under it. */}
          {phone && (
            <div
              ref={setSearchRow}
              data-slot="panel-search"
              {...{ [WITH_KEYBOARD]: '' }}
              className={cn(
                'absolute inset-x-4 bottom-[max(var(--bottom-nav-gap),calc(var(--keyboard)+0.5rem))] z-10 h-(--row-height) rounded-full empty:hidden',
                groundClass,
                // In the dark the sheet is that ground itself, and no shadow shows on it.
                'dark:bg-secondary',
              )}
            />
          )}
        </SidePanel>
      )}
    </PanelPresence>,
    document.body,
  );
}
