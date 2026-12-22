import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from 'react';
import { useStripGlide } from '@/components/motion';

interface StripPage {
  /** The same page keeps its key as it moves from beside to the middle (its hours stay scrolled). */
  key: string;
  node: ReactNode;
}

export interface StripHandle {
  /** One page back or on, gliding as a swipe does; false where it cannot (no room to slide). */
  slide: (by: 1 | -1) => boolean;
  /** Still gliding to a page: stopped, back on the middle – which way it was going, else 0. */
  halt: () => 1 | -1 | 0;
}

/** A swipe by wheel this far (of the page's width, at most `TURN_PX`) turns the page; short of it, it springs back. */
const TURN = 0.12;
const TURN_PX = 80;
/** The wheel quiet this long: the swipe (and a trackpad's running on after it) is over. */
const QUIET_MS = 160;
/** A swipe's speed is that of its last steps, in ms. */
const SPEED_MS = 60;

/**
 * The calendar's pages side by side, as Apple's: swiped sideways (a trackpad's two fingers, a
 * finger, Shift and the wheel) the page before or after comes in and stays – one page per swipe.
 * Once it rests the middle is moved on (`onStep`) and the strip is put back on it unseen.
 * Only the middle can be reached by Tab; the ones beside are there to be swiped in.
 *
 * A finger is the browser's own (snapping to the pages). The wheel is not: it comes as steps
 * without a beginning or end, which snapping takes one by one and sends back – so the page follows
 * the wheel here, once past `TURN` glides on to the next at the speed it has (`useStripGlide`) and
 * takes nothing more of that swipe: its getting faster and a trackpad's running on after it are let
 * pass, a new swipe (rising again after it faded, or the other way) turns again.
 * A swipe keeps the axis it began on: scrolling the hours never pulls the page sideways.
 */
export function CalendarStrip({
  pages,
  onStep,
  onStay,
  ref,
}: {
  pages: readonly [StripPage, StripPage, StripPage];
  onStep: (by: 1 | -1) => void;
  /** It came to rest on the page it was on (a slide sent back). */
  onStay?: () => void;
  ref?: Ref<StripHandle>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const step = useEffectEvent(onStep);
  const stay = useEffectEvent(() => onStay?.());
  const middle = pages[1].key;
  const glideTo = useEffectEvent(useStripGlide());
  const glider = useRef<(by: 1 | -1) => void>(null);
  const halter = useRef<() => 1 | -1 | 0>(null);
  const arrived = useRef<() => void>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.clientWidth;
    // Another page in the middle: a glide still on its way (another view or day asked meanwhile)
    // ends here instead of turning the new one.
    arrived.current?.();
  }, [middle]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let timer = 0;
    // The wheel's swipe: following it (`pull`), turning or springing back (`glide`), its trackpad
    // running on after it was turned (`tail`).
    let phase: 'idle' | 'pull' | 'glide' | 'tail' = 'idle';
    let axis: 'x' | 'y' | null = null;
    let pulled = 0;
    let quiet = 0;
    let last = 0;
    // Since the page was turned: the swipe's largest step, and the least one after that.
    let peak = 0;
    let least = 0;
    let steps: { at: number; by: number }[] = [];
    /** Stops the glide on its way, and where that goes: 1 the next page, -1 the one before, 0 back. */
    let stopGlide: (() => void) | null = null;
    let toward: 1 | -1 | 0 = 0;
    // Turned, the new middle not in yet (the router renders it as a transition): the glide's last
    // `scrollend` comes meanwhile and would turn again, past the day a slide was for.
    let turned = false;
    let unturn = 0;
    // Beside a side panel the page itself goes sideways first, out from under it
    // (`useRoomBesidePanel`); the days turn by the next swipe, once it is at its end.
    const page = el.closest<HTMLElement>('[data-page-scroll]');
    let paging = false;
    const pageGoes = (by: number) =>
      !!page &&
      (by < 0 ? page.scrollLeft > 0 : page.scrollLeft < page.scrollWidth - page.clientWidth - 1);
    const settle = () => {
      if (phase === 'pull' || stopGlide || turned) return; // following the wheel, gliding or turned
      const at = Math.round(el.scrollLeft / el.clientWidth);
      el.style.scrollSnapType = '';
      if (phase === 'glide') phase = axis ? 'tail' : 'idle';
      if (at === 1) return stay();
      turned = true;
      // A turn overtaken (another day asked, the same page again) brings no new middle: the strip
      // does not stay deaf for that.
      window.clearTimeout(unturn);
      unturn = window.setTimeout(() => (turned = false), 1500);
      step(at > 1 ? 1 : -1);
    };
    // Safari before 26 has no `scrollend`: resting is a pause in the scrolling there.
    const hasEnd = 'onscrollend' in window;
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 140);
    };
    el.addEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? settle : onScroll);
    const stop = () => {
      stopGlide?.();
      stopGlide = null;
    };
    const glide = (to: 1 | -1 | 0, speed = 0) => {
      stop();
      phase = 'glide';
      toward = to;
      // Snapping would pull each step of it back.
      el.style.scrollSnapType = 'none';
      let there = false;
      const halt = glideTo(el, el.clientWidth * (1 + to), speed, () => {
        there = true;
        stopGlide = null;
        settle();
      });
      if (!there) stopGlide = halt;
    };
    const far = () => Math.abs(pulled) >= Math.min(el.clientWidth * TURN, TURN_PX);
    const turn = () => {
      const now = steps.at(-1)?.at ?? 0;
      const recent = steps.filter((each) => now - each.at <= SPEED_MS);
      const took = now - (recent[0]?.at ?? now);
      const speed = took ? recent.slice(1).reduce((sum, each) => sum + each.by, 0) / took : 0;
      peak = least = Math.abs(last);
      glide(pulled > 0 ? 1 : -1, speed);
    };
    glider.current = glide;
    halter.current = () => {
      if (!stopGlide) return 0;
      stop();
      el.scrollLeft = el.clientWidth;
      el.style.scrollSnapType = '';
      phase = axis ? 'tail' : 'idle';
      return toward;
    };
    arrived.current = () => {
      turned = false;
      window.clearTimeout(unturn);
      // The next swipe was on already while this page came in: it goes on here.
      if (phase === 'pull') {
        if (far()) turn();
        else if (axis) el.scrollLeft = el.clientWidth + pulled;
        else glide(0);
        return;
      }
      if (!stopGlide) return;
      stop();
      el.style.scrollSnapType = '';
      phase = axis ? 'tail' : 'idle';
    };
    const onTouch = () => {
      if (!stopGlide) return;
      stop();
      el.style.scrollSnapType = '';
      phase = 'idle';
    };
    el.addEventListener('touchstart', onTouch, { passive: true });
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // a pinch (`zoom.ts`)
      const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
      axis ??= event.shiftKey || Math.abs(dx) > Math.abs(event.deltaY) ? 'x' : 'y';
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        axis = null;
        paging = false;
        if (phase === 'pull') {
          if (!turned) glide(0); // not far enough: back to the page one is on
        } else if (phase === 'tail') phase = 'idle';
      }, QUIET_MS);
      if (axis === 'y' || !dx) return;
      event.preventDefault();
      if (page && (paging || (phase === 'idle' && pageGoes(dx)))) {
        paging = true;
        page.scrollLeft += dx * (event.deltaMode === 1 ? 20 : 1);
        return;
      }
      const by = dx * (event.deltaMode === 1 ? 20 : 1);
      const size = Math.abs(by);
      // A swipe gets faster, then fades: only one rising again after it faded is a new one.
      const again =
        Math.sign(by) !== Math.sign(last) ||
        (least < peak / 2 && size > Math.max(3 * least, 6) && size > Math.abs(last));
      last = by;
      if (size >= peak) peak = least = size;
      else least = Math.min(least, size);
      if (phase === 'tail' && !again) return;
      if (phase === 'glide' && toward) {
        if (!again) return;
        // Swiped again before the page was quite there: it is there now.
        stop();
        el.scrollLeft = el.clientWidth * (1 + toward);
        settle();
      }
      const width = el.clientWidth;
      if (phase !== 'pull') {
        stop();
        phase = 'pull';
        // Caught on its way back: from where it is.
        pulled = turned ? 0 : el.scrollLeft - width;
        steps = [];
      }
      steps.push({ at: event.timeStamp, by });
      pulled = Math.max(-width, Math.min(width, pulled + by));
      el.style.scrollSnapType = 'none';
      if (turned) return; // the page turned to is not in yet (`arrived` goes on)
      if (far()) turn();
      else el.scrollLeft = width + pulled;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    const resized = new ResizeObserver(() => {
      el.scrollLeft = el.clientWidth;
    });
    resized.observe(el);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(quiet);
      window.clearTimeout(unturn);
      stop();
      glider.current = null;
      halter.current = null;
      arrived.current = null;
      el.removeEventListener('touchstart', onTouch);
      el.removeEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? settle : onScroll);
      el.removeEventListener('wheel', onWheel);
      resized.disconnect();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    slide: (by) => {
      const el = scroller.current;
      if (!el || !el.clientWidth || !glider.current) return false;
      glider.current(by);
      return true;
    },
    halt: () => halter.current?.() ?? 0,
  }));

  return (
    // Wider than the page by the gap on each side: the pages' gap shows only while one swipes.
    // `overscroll-x-contain`: a swipe past the last page does not go back in the browser's history.
    // `relative`: the pages' offsets are the strip's (`zoom.ts` puts its copy where the page is).
    <div
      ref={scroller}
      data-strip
      className="relative -mx-3 flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {pages.map((page, index) => (
        <div
          key={page.key}
          data-pane={index - 1}
          inert={index !== 1}
          aria-hidden={index !== 1 || undefined}
          className="flex min-h-0 w-full shrink-0 snap-start snap-always flex-col px-3"
        >
          {page.node}
        </div>
      ))}
    </div>
  );
}
