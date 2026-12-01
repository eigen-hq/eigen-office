import { useLayoutEffect, useRef } from 'react';
import { SlideCompositor, type ComposedPart } from '../editing/compose/SlideCompositor';
import type { MorphPart, MorphPlan } from './lib/morph';

const EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';

type Box = { x: number; y: number; w: number; h: number };

/**
 * The transform that lays a piece the size of the slide, its element at `from`, onto `to` (both
 * 0–1 of the slide): scaled and moved from the slide's top left corner.
 */
const onto = (from: Box, to: Box) => {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  const x = (to.x - from.x * sx) * 100;
  const y = (to.y - from.y * sy) * 100;
  return `translate(${x}%, ${y}%) scale(${sx}, ${sy})`;
};

/**
 * The morph over the slide show (`morph.ts`), from the composed slides' own pieces – never a
 * picture of a whole slide: the slide left's ground (its master's parts on it) under the new one's
 * fading in, each element alone gliding and fading over them, the size of the slide each. Laid out
 * ahead, hidden (`playing` false), while the slide before is shown: its pieces composed and their
 * pictures decoded by then, `onReady` says so – only then does a step play it (else a crossfade).
 * Calls `onDone` once over – the new slide, composed the same, then shows alone.
 */
export function MorphStage({
  plan,
  aspect,
  duration,
  playing,
  onReady,
  onDone,
}: {
  plan: MorphPlan;
  /** Width over height of the slides. */
  aspect: number;
  duration: number;
  playing: boolean;
  onReady: () => void;
  onDone: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  const ready = useRef(onReady);
  useLayoutEffect(() => {
    done.current = onDone;
    ready.current = onReady;
  });
  const pieces = 2 + plan.leaving.length + plan.coming.reduce((n, p) => n + (p.from ? 2 : 1), 0);

  // Ready once every piece shows composed (its pictures decoded, the fonts in).
  useLayoutEffect(() => {
    const stage = root.current;
    if (!stage || playing) return;
    let frame = 0;
    const check = () => {
      if (stage.querySelectorAll('[data-compose-shown]').length >= pieces) ready.current();
      else frame = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [plan, pieces, playing]);

  useLayoutEffect(() => {
    const stage = root.current;
    if (!stage || !playing) return;
    const timing = (extra: KeyframeAnimationOptions = {}): KeyframeAnimationOptions => ({
      duration,
      easing: EASING,
      fill: 'both',
      ...extra,
    });
    const animations: Animation[] = [];
    const animate = (selector: string, frames: Keyframe[], extra?: KeyframeAnimationOptions) => {
      for (const node of stage.querySelectorAll<HTMLElement>(selector))
        animations.push(node.animate(frames, timing(extra)));
    };
    animate('[data-morph="ground-to"]', [{ opacity: 0 }, { opacity: 1 }]);
    animate('[data-morph="out"]', [{ opacity: 1 }, { opacity: 0 }], { duration: duration * 0.6 });
    animate('[data-morph="in"]', [{ opacity: 0 }, { opacity: 1 }], {
      delay: duration * 0.4,
      duration: duration * 0.6,
    });
    for (const node of stage.querySelectorAll<HTMLElement>('[data-glide]')) {
      animations.push(
        node.animate(
          [{ transform: node.dataset.glideFrom }, { transform: node.dataset.glideTo }],
          timing(),
        ),
      );
    }
    // The new look comes in over the old one, which goes once it is mostly there.
    animate('[data-morph="look-to"]', [{ opacity: 0 }, { opacity: 1 }], {
      duration: duration * 0.6,
    });
    animate('[data-morph="look-from"]', [{ opacity: 1 }, { opacity: 0 }], {
      delay: duration * 0.4,
      duration: duration * 0.6,
    });
    const timer = window.setTimeout(() => done.current(), duration);
    return () => {
      window.clearTimeout(timer);
      for (const animation of animations) animation.cancel();
    };
  }, [plan, duration, playing]);

  return (
    <div
      ref={root}
      aria-hidden
      data-morph-stage
      data-morph-playing={playing || undefined}
      className="pointer-events-none absolute inset-0 z-2 m-auto overflow-hidden"
      style={{
        width: `min(100vw, calc(100vh * ${aspect}))`,
        aspectRatio: `${aspect}`,
        containerType: 'inline-size',
        visibility: playing ? undefined : 'hidden',
      }}
    >
      <Piece slideId={plan.from} part="ground" />
      <Piece slideId={plan.to} part="ground" morph="ground-to" />
      {plan.leaving.map((part, i) => (
        <Piece
          key={`out-${part.key}-${i}`}
          slideId={plan.from}
          part={{ elementId: part.from!.id }}
          morph="out"
        />
      ))}
      {plan.coming.map((part, i) => (
        <Coming key={`in-${part.key}-${i}`} plan={plan} part={part} />
      ))}
    </div>
  );
}

function Coming({ plan, part }: { plan: MorphPlan; part: MorphPart }) {
  const to = part.to!;
  if (!part.from) return <Piece slideId={plan.to} part={{ elementId: to.id }} morph="in" />;
  return (
    <>
      <Piece
        slideId={plan.from}
        part={{ elementId: part.from.id }}
        morph="look-from"
        glide={['none', onto(part.from.box, to.box)]}
      />
      <Piece
        slideId={plan.to}
        part={{ elementId: to.id }}
        morph="look-to"
        glide={[onto(to.box, part.from.box), 'none']}
      />
    </>
  );
}

/** One piece of a composed slide, the size of the slide. */
function Piece({
  slideId,
  part,
  morph,
  glide,
}: {
  slideId: string;
  part: ComposedPart;
  morph?: string;
  /** Its transform at the start and at the end. */
  glide?: [string, string];
}) {
  return (
    <div
      data-morph={morph}
      data-glide={glide ? '' : undefined}
      data-glide-from={glide?.[0]}
      data-glide-to={glide?.[1]}
      className="absolute inset-0 origin-top-left"
      style={glide ? { transform: glide[1] } : undefined}
    >
      <SlideCompositor slideId={slideId} rounded="" still part={part} />
    </div>
  );
}
