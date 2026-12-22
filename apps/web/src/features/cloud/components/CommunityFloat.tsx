import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { UNSAFE_PortalProvider } from 'react-aria';
import { HoverCard, HoverCardTrigger } from '@/components/ui/hover-card';
import { useSlideFromBar } from '@/components/motion';
import { useMotionMs } from '@/lib/preferences/motion-ms';
import { cn } from '@/lib/utils';

/*
 * „Gemeinschaft“'s column floating over an area that fills the page (the user, 2026-12-22): it
 * comes as the pointer rests on „Gemeinschaft“ in the side bar and goes as it leaves both. The bar
 * holds the card, the page beside it (`CommunityLayout`) puts the column into it (`slot`).
 */
interface Float {
  /** Whether there is one: an area fills the page, its column is not beside it. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** It stays though the pointer has left: a menu opened in it is open. */
  held: boolean;
  setHeld: (held: boolean) => void;
  /** The open card, where the column goes. */
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
  /** Where the card stands (`CommunityFloatPlace`). */
  place: HTMLElement | null;
  setPlace: (place: HTMLElement | null) => void;
}

const FloatContext = createContext<Float | null>(null);

/** Around the side bar and the page. */
export function CommunityFloatProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const value = useMemo(
    () => ({ on, setOn, held, setHeld, slot, setSlot, place, setPlace }),
    [on, held, slot, place],
  );
  return <FloatContext value={value}>{children}</FloatContext>;
}

export const useCommunityFloat = () => use(FloatContext);

/**
 * Where the card stands: over the page, under the side bar's rows (its `z-20`), from the window's
 * edge – so the bar and the column lie on one glass, no edge between them (the user, 2026-12-22).
 */
export function CommunityFloatPlace({ folded }: { folded: boolean }) {
  const setPlace = useCommunityFloat()?.setPlace;
  return (
    <div
      ref={setPlace}
      // The bar's width, its padding with it (`sideBarNav`).
      className={cn(
        'sticky top-0 z-10 h-dvh w-0',
        folded ? '[--bar-width:calc(var(--spacing)*12)]' : '[--bar-width:calc(var(--spacing)*68)]',
      )}
    />
  );
}

/** Whether the card is in use without the pointer: a menu opened in it, words typed in its search. */
function inUse(card: HTMLElement): boolean {
  if (card.querySelector('[aria-haspopup][aria-expanded="true"]')) return true;
  const field = document.activeElement;
  return field instanceof HTMLInputElement && card.contains(field) && field.value !== '';
}

/**
 * The pointer neither on „Gemeinschaft“ nor on the column for `ms`: `onGone`. React Aria alone keeps
 * the card open anywhere between the two, and as high as the window that is half the side bar (the
 * user, 2026-12-22: it stayed for ever). Only a pointer that moves counts – opened by the keyboard
 * the card stays.
 */
function usePointerGone(card: HTMLElement | null, ms: number, onGone: () => void) {
  useEffect(() => {
    if (!card) return;
    let timer: number | undefined;
    const back = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const away = () => {
      timer ??= window.setTimeout(() => {
        timer = undefined;
        if (!inUse(card)) onGone();
      }, ms);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const at = event.target instanceof Element ? event.target : null;
      const onLink = at?.closest(`[aria-controls="${card.id}"]`);
      if (onLink || card.contains(at)) back();
      else away();
    };
    const root = document.documentElement;
    window.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', away);
    return () => {
      back();
      window.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', away);
    };
  }, [card, ms, onGone]);
}

/**
 * Around „Gemeinschaft“'s link in the side bar: shadcn's hover card, as high as the window, its
 * column flush with the bar, so its rows stand where the column's do. Of the side panels' look
 * (`panel-glass`) only the clear, blurred ground – in the page's colour, as the bar's – and the round
 * corners, here at the right: no shadow, no line (the user, 2026-12-22). It slides out from behind
 * the bar once the pointer has rested on the link for half the movements' time (`useMotionMs`), and
 * goes once the pointer has been on neither for all of it (the user, 2026-12-22).
 */
export function CommunityFloatCard({ children }: { children: ReactNode }) {
  const float = useCommunityFloat();
  const [peek, setPeek] = useState(false);
  const on = !!float?.on;
  const slide = useSlideFromBar();
  const ms = useMotionMs();
  const card = float?.slot?.closest<HTMLElement>('[data-slot=hover-card-content]') ?? null;
  const close = useCallback(() => setPeek(false), []);
  usePointerGone(peek && !float?.held ? card : null, ms, close);
  return (
    <HoverCardTrigger
      delay={ms / 2}
      closeDelay={ms}
      isDisabled={!on}
      isOpen={on && (peek || !!float?.held)}
      onOpenChange={(open) => {
        // React Aria's own closing leaves it too while it is in use.
        if (!open && card && inUse(card)) return;
        setPeek(open && on);
      }}
    >
      {children}
      <UNSAFE_PortalProvider getContainer={() => float?.place ?? null}>
        <HoverCard
          aria-label="Gemeinschaft"
          // Back within half a second React Aria shows it at once: it slides every time.
          shouldSkipAnimation={false}
          className={cn(
            'min-h-dvh w-max rounded-l-none rounded-r-3xl bg-background/50 py-0 pr-0 pl-(--bar-width) shadow-none ring-0 backdrop-blur-md backdrop-saturate-150',
            slide.className,
          )}
          // It stands in its place, from the window's corner: React Aria's `left` and `top` beside the
          // link, written on the element itself, count for nothing.
          style={{ ...slide.style, position: 'static' }}
        >
          <div ref={float?.setSlot} className={cn('h-dvh px-2 pt-2', slide.inside)} />
        </HoverCard>
      </UNSAFE_PortalProvider>
    </HoverCardTrigger>
  );
}
