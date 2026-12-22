import { useCallback, useEffect, useState } from 'react';

/** Document Picture-in-Picture (Chrome, Edge): a page's own small window over every program. */
interface DocumentPictureInPicture {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}

const pictureInPicture = (): DocumentPictureInPicture | undefined =>
  (window as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;

export const hasCallWindow = () => !!pictureInPicture();

/** The size it opens at: the small call's height, a little wider. */
const SIZE = { width: 320, height: 284 };

/** The page's look in the other window: its styles, and what stands on `<html>` (dark, fonts). */
function dress(target: Window) {
  for (const { name, value } of document.documentElement.attributes)
    target.document.documentElement.setAttribute(name, value);
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]'))
    target.document.head.append(target.document.importNode(node, true));
  target.document.body.className = 'bg-background text-foreground';
}

/**
 * The call's own window. The browser opens it only right after a click or a key; refused, there is
 * none. What it shows stays this page's: closing it ends the window, not the call.
 */
export function useCallWindow() {
  const [own, setOwn] = useState<Window | null>(null);
  const open = useCallback(async () => {
    try {
      const opened = await pictureInPicture()?.requestWindow(SIZE);
      if (!opened) return;
      dress(opened);
      opened.addEventListener('pagehide', () => setOwn((was) => (was === opened ? null : was)));
      setOwn(opened);
    } catch {
      // Refused: the call floats in the page.
    }
  }, []);
  useEffect(() => () => own?.close(), [own]);
  return { own, open };
}
