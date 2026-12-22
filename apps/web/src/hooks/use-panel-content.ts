import { useEffect, useState, type ComponentType } from 'react';

/** An answer still on its way – its first try only: a failing one keeps no panel waiting. */
export const awaited = (answer: { isPending: boolean; failureCount: number }) =>
  answer.isPending && answer.failureCount === 0;

/**
 * What a side panel of settings shows, its own chunk as the page's: the side bar stands on every
 * page. The code is fetched as the bar comes; opened before it and its answers (`ready`) are there,
 * the panel slides in once they are – never empty, its rows popping in after it (the user,
 * 2026-12-22). Not `lazy`: that shows nothing at first even once fetched, and the panel slid in empty.
 */
export function usePanelContent<Props>(
  open: boolean,
  /** Always the same function: made outside the component. */
  load: () => Promise<ComponentType<Props>>,
  ready: boolean,
): { Content: ComponentType<Props> | null; panel: { open: boolean; loading: boolean } } {
  const [Content, setContent] = useState<ComponentType<Props> | null>(null);
  useEffect(() => {
    if (Content) return;
    let live = true;
    load().then(
      (loaded) => live && setContent(() => loaded),
      (error: unknown) => {
        // Not there as one asks for it: the page's error, as of any chunk. Before that, asked again then.
        if (live && open)
          setContent(() => {
            throw error;
          });
      },
    );
    return () => {
      live = false;
    };
  }, [Content, open, load]);
  // In once, it stays: an answer asked for anew does not take it away.
  const [shown, setShown] = useState(false);
  const show = open && (shown || (Content !== null && ready));
  if (show !== shown) setShown(show);
  return { Content, panel: { open: show, loading: open && !show } };
}
