import { useStepAside } from '@/components/motion';

/**
 * For a page's head, its path and tool rows, the open mail's head: beside a panel
 * (`data-cloud-panel`, as wide as `w-panel`) their buttons move left, clear of
 * it. Nothing else does: the page, its picture and what it shows stay where they are and lie on
 * under the panel's glass (the user, 2026-12-22) – scrolled sideways, what lies there comes out
 * (`useRoomBesidePanel`). From `lg`: on a narrower window no room would be
 * left for the head. Swiped to and fro, the panel takes them along (`--panel-away`, `usePanelSwipe`).
 */
export function useGiveWayToPanel() {
  const { className, style } = useStepAside();
  return {
    className: `${className} beside-panel:mr-[calc(var(--spacing-panel)*(1-var(--panel-away,0)))]`,
    style,
  };
}

/**
 * Empty room right of a page's content, as wide as the panel over it (and the page's own `pr-4`):
 * scrolled sideways, all the page shows comes out from under the panel (the user, 2026-12-22). Out
 * of the flow, so nothing gets narrower by it; the panel going, it goes along and the page glides
 * back.
 */
export function useRoomBesidePanel() {
  const { className, style } = useStepAside();
  return {
    className: `${className} pointer-events-none absolute top-0 left-full h-px w-0 beside-panel:w-[calc((var(--spacing-panel)+1rem)*(1-var(--panel-away,0)))]`,
    style,
  };
}
