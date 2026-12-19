import type { CommentReactionKind } from '@slider/shared';
import { useId } from 'react';

/** The thumb, pointing up; the cuff on the left. Rotated, it is the thumb down. */
const THUMB =
  'M7 11.2 10.1 5c.45-.88 1.5-1.24 2.37-.8.82.42 1.22 1.36.97 2.24L12.7 9.6h5.4a2 2 0 0 1 1.96 2.4l-1.25 6.4A2 2 0 0 1 16.85 20H7Z';

/**
 * Drawn reaction icons (👍 / 👎 / egal) – solid shapes, which stay crisp at small sizes where thin
 * outlines blur; our icon set has none of them. An icon like any other: 24px unless the part it
 * stands in sizes it (shadcn's button, a menu's item), in the text's colour.
 */
export function ReactionGlyph({
  kind,
  className,
}: {
  kind: CommentReactionKind;
  className?: string;
}) {
  const maskId = useId();
  // A thin outline in the fill's colour rounds the shapes' corners.
  const body = { fill: 'currentColor', stroke: 'currentColor', strokeWidth: 1.5 };
  return (
    <svg
      aria-hidden
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      className={className}
    >
      {kind === 'neutral' ? (
        // Abstaining: a disc with a level bar cut out of it, like a vote left out.
        <>
          <mask id={maskId}>
            <circle cx="12" cy="12" r="9.6" fill="#fff" />
            <rect x="7" y="10.75" width="10" height="2.5" rx="1.25" fill="#000" />
          </mask>
          <circle cx="12" cy="12" r="9.6" fill="currentColor" mask={`url(#${maskId})`} />
        </>
      ) : (
        <g transform={kind === 'down' ? 'rotate(180 12 12)' : undefined}>
          <rect x="1.6" y="10.6" width="2.9" height="9.4" rx="1" {...body} />
          <path d={THUMB} {...body} />
        </g>
      )}
    </svg>
  );
}
