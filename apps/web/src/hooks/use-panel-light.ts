import { useEffect } from 'react';

/**
 * The light on a side panel's edge (`panel-glass`) follows the pointer: it lies where the panel is
 * nearest to it, so a pointer beside the panel lights that side at its height. While `on`.
 */
export function usePanelLight(on = true) {
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const move = ({ clientX, clientY }: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const panel of document.querySelectorAll<HTMLElement>('.panel-glass')) {
          const box = panel.getBoundingClientRect();
          const within = (at: number, size: number) => `${Math.min(Math.max(at, 0), size)}px`;
          panel.style.setProperty('--light-x', within(clientX - box.left, box.width));
          panel.style.setProperty('--light-y', within(clientY - box.top, box.height));
        }
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, [on]);
}
