import type { LinkPreview } from '@slider/shared';
import { useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLinkScope } from '@/lib/links';
import { SegmentedControl } from '@/components/segmented-control';
import { setWebLook, webTargetOf, type WebLook, type WebTarget } from '../lib/web-links';

/** How far above the address the bar floats. */
const GAP = 8;
/** How near the window's edge it may come. */
const EDGE = 8;

const LOOKS = [
  { value: 'link', label: 'Link', title: 'Als Wörter, die dorthin führen' },
  { value: 'chip', label: 'Erwähnung', title: 'Symbol und Titel der Seite im Satz' },
  { value: 'card', label: 'Karte', title: 'Die Karte der Seite auf eigener Zeile' },
] as const satisfies readonly { value: WebLook; label: string; title: string }[];

const same = (a: WebTarget | null, b: WebTarget | null) =>
  a?.from === b?.from && a?.to === b?.to && a?.look === b?.look && a?.url === b?.url;

/** Where the address stands on screen. */
function boxOf(editor: Editor, target: WebTarget): DOMRect | null {
  if (target.look === 'link') {
    const start = editor.view.coordsAtPos(target.from);
    const end = editor.view.coordsAtPos(target.to);
    const left = Math.min(start.left, end.left);
    return new DOMRect(left, start.top, Math.max(1, end.right - left), start.bottom - start.top);
  }
  const element = editor.view.nodeDOM(target.from);
  if (!(element instanceof HTMLElement)) return null;
  return (element.querySelector('.page-web-card, a, span') ?? element).getBoundingClientRect();
}

/**
 * Web addresses on a page one may change, as Notion handles them (the paste: `pasteWebAddress`,
 * in the page's keys): a picked chip or card, or the caret in a link, shows this bar over it –
 * „Link | Erwähnung | Karte“, one always picked – to show the address the other way. Nothing
 * opens over the page beyond it; Esc goes on as ever.
 */
export function WebLinkBar({ editor }: { editor: Editor }) {
  const queryClient = useQueryClient();
  const workspaceId = useLinkScope();
  const [target, setTarget] = useState<WebTarget | null>(null);
  const [at, setAt] = useState<{ target: WebTarget; left: number; top: number } | null>(null);

  useEffect(() => {
    const follow = () => {
      const found = editor.isEditable ? webTargetOf(editor.state) : null;
      setTarget((was) => (same(was, found) ? was : found));
    };
    follow();
    editor.on('transaction', follow);
    return () => {
      editor.off('transaction', follow);
    };
  }, [editor]);

  // Placed over the address, kept there as the page scrolls.
  useEffect(() => {
    if (!target) return;
    const place = () => {
      const box = boxOf(editor, target);
      if (!box || (box.width === 0 && box.height === 0)) return setAt(null);
      setAt({ target, left: box.left + Math.min(box.width, 448) / 2, top: box.top - GAP });
    };
    const frame = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [editor, target]);

  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element || !at) return;
    const half = element.offsetWidth / 2 + EDGE;
    element.style.left = `${Math.min(Math.max(at.left, half), window.innerWidth - half)}px`;
  }, [at]);

  if (!target || !at || at.target !== target) return null;
  const choose = (look: WebLook) => {
    const title =
      queryClient.getQueryData<LinkPreview | null>(['link-preview', workspaceId, target.url])
        ?.title ?? null;
    const tr = setWebLook(editor.state, target, look, title);
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };
  return createPortal(
    <div
      ref={bar}
      data-popover-panel=""
      className="glass-elevated fixed z-(--z-raised) rounded-panel p-1"
      style={{ left: at.left, top: at.top, transform: 'translate(-50%, -100%)' }}
      // The page keeps its selection: the bar is pressed, not focused into.
      onMouseDown={(event) => event.preventDefault()}
    >
      <SegmentedControl
        segments={LOOKS}
        value={target.look}
        onChange={choose}
        label="Link zeigen als"
        size="sm"
        bare
      />
    </div>,
    document.body,
  );
}
