import type { DeckCreation } from '@slider/shared';
import { memo } from 'react';
import { cn } from '@/ui';
import { useViewerData } from '../state/viewer-data';
import { useViewerDispatch } from '../state/viewer-state';

/*
 * The AI's light on the track, round every slide it works on (user 2026-11-30: „statt diesem
 * popup soll um jede folie an der gearbeitet wird der ki effekt angezeigt werden“) – what it does
 * in detail is listed at the top of its panel (`DeckAiWork`).
 */

/**
 * A slide the AI edits for a comment: its light runs round the slide's rim (`ai-rim`) and glows
 * softly round it (`ai-glow`), as round a comment it answers – the slide itself stays readable,
 * a marked area keeps its own scan (`AiScan`). `under` is drawn before the slide, the rim after.
 */
export const SlideAiLight = memo(function SlideAiLight({
  x,
  w,
  h,
  under = false,
}: {
  x: number;
  w: number;
  h: number;
  under?: boolean;
}) {
  return (
    <div
      aria-hidden
      data-ai-light={under ? 'glow' : 'rim'}
      className={cn('pointer-events-none absolute top-0', !under && 'z-(--z-overlay)')}
      style={{ left: x, width: w, height: h }}
    >
      {under ? (
        <span className="ai-glow absolute -inset-1.5 rounded-panel" />
      ) : (
        <span className="ai-rim absolute -inset-px rounded-panel" />
      )}
    </div>
  );
});

/**
 * The slide the AI is writing while it builds the deck – on the track where it will be, in the
 * AI's light as a variant in the making (`VariantGround`): its number, and from the outline what
 * it will say. A click opens the AI's panel, where the whole outline and „Abbrechen“ are.
 */
export const SlideInTheMaking = memo(function SlideInTheMaking({
  creation,
  x,
  w,
  h,
}: {
  creation: DeckCreation;
  x: number;
  w: number;
  h: number;
}) {
  const { canComment } = useViewerData();
  const dispatch = useViewerDispatch();
  const outline = creation.outline;
  const number = creation.built + 1;
  const planned = outline?.[creation.built] ?? null;
  const card = w >= 240 && h >= 160;
  const label = planned
    ? `Die KI erstellt Folie ${number}: ${planned.title}`
    : `Die KI erstellt die Präsentation: ${creation.step ?? 'Arbeitet'}`;
  const body = (
    <>
      <span aria-hidden className="ai-scan-tint absolute inset-0" />
      <span aria-hidden className="ai-scan-wash absolute inset-0" />
      <span aria-hidden className="ai-scan-dots absolute inset-0">
        <span className="ai-scan-wash ai-scan-wash-bright absolute inset-0" />
      </span>
      <span aria-hidden className="ai-rim absolute inset-0 rounded-[inherit]" />
      {w >= 120 && planned && (
        <span className="glass-dark absolute top-3 left-3 rounded-chip px-2.5 py-1.5 text-xs text-fg">
          Folie {number}
        </span>
      )}
      {card && (
        <span
          className="glass-elevated absolute bottom-3 left-3 flex flex-col gap-0.5 rounded-panel px-3.5 py-3"
          style={{ width: Math.min(320, w - 24) }}
        >
          <span className="line-clamp-2 text-body text-fg">
            {planned?.title ?? 'KI erstellt die Präsentation'}
          </span>
          <span aria-live="polite" className="line-clamp-2 text-xs text-fg-muted">
            {planned?.message ?? creation.step ?? 'Arbeitet'}
          </span>
        </span>
      )}
    </>
  );
  // Over the blank start slide while it is the first one in the making.
  const className =
    'absolute top-0 z-(--z-overlay) overflow-hidden rounded-panel bg-glass-solid text-left';
  const style = { left: x, width: w, height: h };
  return canComment ? (
    <button
      type="button"
      data-slide-in-the-making
      aria-busy
      aria-label={label}
      onClick={() => dispatch({ type: 'aiChatSet', open: true })}
      className={className}
      style={style}
    >
      {body}
    </button>
  ) : (
    <div
      data-slide-in-the-making
      role="status"
      aria-busy
      aria-label={label}
      className={className}
      style={style}
    >
      {body}
    </div>
  );
});
