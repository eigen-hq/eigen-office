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
import { Fold, useFoldPopover } from '@/components/motion';
import { useMotionMs } from '@/lib/preferences/motion-ms';
import { cn } from '@/lib/utils';

/*
 * „Gemeinschaft“'s areas over an area that fills the page (the user, 2026-12-22): the list
 * comes as the pointer rests on „Gemeinschaft“ in the side bar and goes as it leaves both. The bar
 * holds the card, the page beside it (`CommunityLayout`) puts the list into it (`slot`).
 */
interface Float {
  /** Whether there is one: an area fills the page, its column is not beside it. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** It stays though the pointer has left: a menu opened in it is open. */
  held: boolean;
  setHeld: (held: boolean) => void;
  /** The open card, where the list goes. */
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
 * edge – so the pointer goes from the bar's rows to the list without a gap.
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

/**
 * The pointer neither on „Gemeinschaft“ nor on the list for `ms`: `onGone`. React Aria alone keeps
 * the card open anywhere between the two (the user, 2026-12-22: it stayed for ever). Only a pointer
 * that moves counts – opened by the keyboard the card stays.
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
        onGone();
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
 * Around „Gemeinschaft“'s link in the side bar: shadcn's hover card, without a look of its own – only
 * the areas show, each on its own ground (the user, 2026-12-22). They stand where the column beside
 * the page has them, the page around them free. The list unfolds from the top once the pointer has
 * rested on the link for half the movements' time (`useMotionMs`), and folds back up once the pointer
 * has been on neither for all of it (the user, 2026-12-22); the unfolding itself takes all of it.
 */
export function CommunityFloatCard({ children }: { children: ReactNode }) {
  const float = useCommunityFloat();
  const [peek, setPeek] = useState(false);
  const on = !!float?.on;
  const open = on && (peek || !!float?.held);
  const { popover, fold } = useFoldPopover(open);
  const ms = useMotionMs();
  const card = float?.slot?.closest<HTMLElement>('[data-slot=hover-card-content]') ?? null;
  const close = useCallback(() => setPeek(false), []);
  usePointerGone(peek && !float?.held ? card : null, ms, close);
  return (
    <HoverCardTrigger
      delay={ms / 2}
      closeDelay={ms}
      isDisabled={!on}
      isOpen={open}
      onOpenChange={(next) => setPeek(next && on)}
    >
      {children}
      <UNSAFE_PortalProvider getContainer={() => float?.place ?? null}>
        <HoverCard
          aria-label="Gemeinschaft"
          isExiting={popover.isExiting}
          // Past the bar, two of its rows down: under the column's tabs and search, which are not here.
          className="mt-20 w-max rounded-none bg-transparent py-0 pr-0 pl-(--bar-width) shadow-none ring-0"
          // It stands in its place, from the window's corner: React Aria's `left` and `top` beside the
          // link, written on the element itself, count for nothing.
          style={{ ...popover.style, position: 'static' }}
        >
          <Fold {...fold}>
            <div
              ref={float?.setSlot}
              className="max-h-[calc(100dvh-var(--spacing)*20)] overflow-y-auto px-2 pb-2"
            />
          </Fold>
        </HoverCard>
      </UNSAFE_PortalProvider>
    </HoverCardTrigger>
  );
}
