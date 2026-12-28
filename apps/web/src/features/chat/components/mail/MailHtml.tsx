import { useCallback, useEffect, useRef, useState } from 'react';
import { API_PREFIX, type MailMessage } from '@slider/shared';
import { cn } from '@/lib/utils';
import { useMailListLook } from '../../hooks/useMailListLook';
import { Button } from '@/components/ui/button';
import { ImageIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The mails whose pictures from outside were asked for – in this tab, until it is closed. */
const withPictures = new Set<string>();

/** Keys that go on to the app (from the frame, as if it had them): Esc, ↑/↓ … also in a mail's page. */
const KEY_FIELDS = ['key', 'code', 'metaKey', 'ctrlKey', 'altKey', 'shiftKey', 'repeat'] as const;

/**
 * The colour a mail lies on, as seen along its edges: that of the innermost thing that is as wide
 * and as tall as the whole mail (its body, a newsletter's table over it). `null`: none, the sheet
 * stays white.
 */
function sheetColour(page: Document, bottom: number): string | null {
  const view = page.defaultView;
  if (!view) return null;
  // The page's own room around a mail without a body (`mailHtmlDocument`) counts as the mail's.
  const own = view.getComputedStyle(page.body);
  const room = (side: 'Top' | 'Right' | 'Bottom' | 'Left') =>
    parseFloat(own[`padding${side}`]) || 0;
  let area = {
    left: room('Left'),
    top: room('Top'),
    right: page.documentElement.clientWidth - room('Right'),
    bottom: bottom - room('Bottom'),
  };
  let found: string | null = null;
  let element: Element | undefined = page.body;
  while (element) {
    const colour = view.getComputedStyle(element).backgroundColor;
    // Only a full colour (`rgb(…)`): a see-through one lies on what is under it.
    if (colour.startsWith('rgb(')) {
      found = colour;
      // What lies in it with room around it leaves its colour at the edges.
      area = element.getBoundingClientRect();
    }
    element = Array.from(element.children).find((child) => {
      const box = child.getBoundingClientRect();
      return (
        box.left <= area.left + 1 &&
        box.top <= area.top + 1 &&
        box.right >= area.right - 1 &&
        box.bottom >= area.bottom - 1
      );
    });
  }
  return found;
}

/**
 * A mail as it looks (its HTML): a page of its own (`services/mail-html.ts`, sanitized, its own
 * CSP) in a frame that runs nothing (`sandbox` without scripts; same origin only so its height can
 * be fitted and the pictures come with the session), on a white sheet as mail is designed for –
 * also in dark mode –, or in the colour the mail itself lies on, to the sheet's foot
 * (`sheetColour`). Pictures from outside only on „Bilder laden“ – or at once where that is set
 * („Einstellungen“ › Mail) – through Slider's server.
 */
export function MailHtml({ threadId, message }: { threadId: string; message: MailMessage }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [asked, setAsked] = useState(() => withPictures.has(message.id));
  const [look] = useMailListLook();
  const pictures = asked || look.pictures === 'always';
  const [leftOut, setLeftOut] = useState(0);
  const [height, setHeight] = useState(0);
  const [colour, setColour] = useState<string | null>(null);
  const src = `${API_PREFIX}/mail/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(message.id)}/html${pictures ? '?bilder=1' : ''}`;

  // As tall as the mail; a mail wider than the sheet zoomed out to fit, as mail apps on a phone do.
  const fit = useCallback(() => {
    const frame = frameRef.current;
    const page = frame?.contentDocument;
    if (!frame || !page?.body) return;
    page.body.style.zoom = '';
    // Its height read unzoomed – the end of the last thing in it, past a negative margin or a
    // float – and the zoom counted in by hand: Safari read a zoomed body too short (the user,
    // 2026-12-16 – a mail's foot cut off, nothing to scroll to).
    const view = page.defaultView;
    const body = page.body;
    let last = 0;
    for (const child of Array.from(body.children)) {
      const margin = parseFloat(view?.getComputedStyle(child).marginBottom ?? '') || 0;
      last = Math.max(last, child.getBoundingClientRect().bottom + Math.max(margin, 0));
    }
    const padding = parseFloat(view?.getComputedStyle(body).paddingBottom ?? '') || 0;
    const bottom = Math.max(body.getBoundingClientRect().bottom, last + padding);
    // On the page's root, which fills the frame below the mail, and on the frame itself: its white
    // showed as a line along the round corners (the user, 2026-12-23).
    const sheet = sheetColour(page, bottom);
    page.documentElement.style.backgroundColor = sheet ?? '';
    setColour(sheet);
    const room = frame.clientWidth;
    const wide = page.documentElement.scrollWidth;
    const zoom = room > 0 && wide > room + 1 ? room / wide : 1;
    if (zoom < 1) body.style.zoom = String(zoom);
    setHeight(Math.ceil(bottom * zoom));
  }, []);

  // The frame's load comes once its pictures are in: measured then, and again when it gets wider.
  const loaded = () => {
    const page = frameRef.current?.contentDocument;
    if (!page) return;
    setLeftOut(
      Number(page.querySelector('meta[name="slider-remote-images"]')?.getAttribute('content')) || 0,
    );
    page.addEventListener('keydown', (event) => {
      const init = Object.fromEntries(KEY_FIELDS.map((field) => [field, event[field]]));
      frameRef.current?.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
    });
    // The wheel too: the mail around it scrolls as one with its reply (`MailCards`).
    page.addEventListener(
      'wheel',
      (event) => {
        const { deltaX, deltaY, deltaMode, ctrlKey } = event;
        const passed = new WheelEvent('wheel', {
          deltaX,
          deltaY,
          deltaMode,
          ctrlKey,
          bubbles: true,
          cancelable: true,
        });
        if (frameRef.current && !frameRef.current.dispatchEvent(passed)) event.preventDefault();
      },
      { passive: false },
    );
    // A mail with a dark look of its own changes with the app's: its colour read again.
    page.defaultView?.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', fit);
    fit();
  };

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    // Laid out anew after its load (Safari, pictures without a size): measured again.
    const body = frame.contentDocument?.body;
    if (body) observer.observe(body);
    return () => observer.disconnect();
  }, [fit, height]);

  return (
    <div className="flex grow flex-col gap-2">
      {!pictures && leftOut > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 text-xs text-muted-foreground">
          <ImageIcon className="size-3.5 shrink-0" />
          <span>{t('Bilder von außen werden nicht geladen')}</span>
          <Button
            size="xs"
            variant="secondary"
            onPress={() => {
              withPictures.add(message.id);
              setAsked(true);
            }}
          >
            {t('Bilder laden')}
          </Button>
        </p>
      )}
      <iframe
        ref={frameRef}
        src={src}
        title={message.subject || t('Mail')}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        onLoad={loaded}
        // Until it is measured, a sheet of a few lines, unseen – it fades in at its height, no jump.
        style={{ height: height || 120, backgroundColor: colour ?? undefined }}
        // A sheet laid in under the sender, all its corners round.
        // Grows where the latest mail does: the page's own background fills the rest.
        className={cn(
          'block w-full shrink-0 grow rounded-xl border-0 bg-white',
          !height && 'opacity-0',
        )}
      />
    </div>
  );
}
