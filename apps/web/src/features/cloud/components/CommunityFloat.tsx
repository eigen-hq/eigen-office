import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import { HoverCard, HoverCardTrigger } from '@/components/ui/hover-card';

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
}

const FloatContext = createContext<Float | null>(null);

/** Around the side bar and the page. */
export function CommunityFloatProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ on, setOn, held, setHeld, slot, setSlot }), [on, held, slot]);
  return <FloatContext value={value}>{children}</FloatContext>;
}

export const useCommunityFloat = () => use(FloatContext);

/**
 * Around „Gemeinschaft“'s link in the side bar: shadcn's hover card, flush with the bar and as high
 * as the window, so its rows stand where the column's do. Of the side panels' look (`panel-glass`)
 * only the clear, blurred ground and the round corners, here at the right – no shadow, no line (the
 * user, 2026-12-22).
 */
export function CommunityFloatCard({ children }: { children: ReactNode }) {
  const float = useCommunityFloat();
  const [peek, setPeek] = useState(false);
  const on = !!float?.on;
  return (
    <HoverCardTrigger
      delay={100}
      isDisabled={!on}
      isOpen={on && (peek || !!float?.held)}
      onOpenChange={(open) => setPeek(open && on)}
    >
      {children}
      <HoverCard
        aria-label="Gemeinschaft"
        placement="right top"
        offset={8}
        containerPadding={0}
        className="h-dvh w-auto rounded-l-none rounded-r-3xl bg-popover/50 px-2 pt-2 pb-0 shadow-none ring-0 backdrop-blur-md backdrop-saturate-150"
      >
        <div ref={float?.setSlot} className="h-full" />
      </HoverCard>
    </HoverCardTrigger>
  );
}
