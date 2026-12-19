import type { AnimationEvent, CSSProperties } from 'react';
import { PRODUCT_NAME } from '@slider/shared';
import { cn } from '@/lib/utils';
import type { LogoAnimation } from '@/components/logo-animations';

/** The letters' `--i` runs 0–5 whatever the word's length, so the logo animations keep their timing. */
const LETTER_SPREAD = 5;

/**
 * Eigen's mark alone, `width` px wide (the word mark's is 22): three blocks, as on the website, in
 * the platform's console, at the top of a side bar (`SuiteLogo`) and before every app's name (Cloud
 * and Sender have no marks of their own), in the text's colour. Its
 * parts carry the names the logo animations (index.css) move: the long bar on top `front`, the
 * block under it `bubble`, the corner piece `back`.
 */
export function LogoMark({ width = 24, className }: { width?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={width}
      height={width}
      fill="currentColor"
      aria-hidden
      className={className}
      data-logo-part="icon"
    >
      <rect x="0" width="18" height="8" rx="1" data-logo-part="front" />
      <path
        d="M0 11C0 10.4477 0.447715 10 1 10H17C17.5523 10 18 10.4477 18 11V17C18 17.5523 17.5523 18 17 18H1C0.447715 18 0 17.5523 0 17V11Z"
        data-logo-part="bubble"
      />
      <path
        d="M32 31C32 31.5523 31.5523 32 31 32H9C8.44772 32 8 31.5523 8 31V25C8 24.4477 8.44772 24 9 24H23C23.5523 24 24 23.5523 24 23V9C24 8.44772 24.4477 8 25 8H31C31.5523 8 32 8.44772 32 9V31Z"
        data-logo-part="back"
      />
    </svg>
  );
}

/**
 * A word mark: Eigen's mark beside a word – „Eigen Office“ where no one app is meant, else the app's
 * name (`AppLogo`: „Cloud“, „Sender“).
 */
export function Logo({
  word = PRODUCT_NAME,
  className,
  withText = true,
  animation,
  onAnimationEnd,
}: {
  /** The word beside the mark; the product's name by default. */
  word?: string;
  className?: string;
  withText?: boolean;
  /** Plays once; `onAnimationEnd` fires when the whole animation is over. */
  animation?: LogoAnimation;
  onAnimationEnd?: () => void;
}) {
  // The parts animate on their own; the root always runs the full length, so its end is the end.
  function onRootAnimationEnd(event: AnimationEvent<HTMLSpanElement>) {
    if (event.target === event.currentTarget) onAnimationEnd?.();
  }

  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-foreground', className)}
      data-logo-anim={animation}
      onAnimationEnd={onRootAnimationEnd}
    >
      <LogoMark width={22} />
      {withText && (
        <span className="text-lg font-semibold tracking-tight" data-logo-part="text">
          {/* One box per letter so they can move on their own; read out as one word. */}
          <span className="sr-only">{word}</span>
          {[...word].map((letter, i) => (
            <span
              key={i}
              aria-hidden
              className="inline-block"
              style={{ '--i': (i * LETTER_SPREAD) / Math.max(word.length - 1, 1) } as CSSProperties}
            >
              {/* A space alone in an inline-block collapses. */}
              {letter === ' ' ? ' ' : letter}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
