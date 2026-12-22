import { useStepAside } from '@/components/motion';

/**
 * For a page's head, its path and tool rows, the open mail's head: beside a panel
 * (`data-cloud-panel`, as wide as `w-panel` and 8px from the edge) their buttons move left, clear of
 * it. Nothing else does: the page, its picture and what it shows stay where they are and lie on
 * under the panel's glass (the user, 2026-12-22). From `lg`: on a narrower window no room would be
 * left for the head.
 */
export function useGiveWayToPanel() {
  const { className, style } = useStepAside();
  return { className: `${className} lg:[body:has([data-cloud-panel])_&]:mr-panel-beside`, style };
}
