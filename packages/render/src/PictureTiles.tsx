import type { ElementPaint } from '@slider/shared';

type Tile = NonNullable<NonNullable<ElementPaint['fillPicture']>['tile']>;

/**
 * A picture tiled with every other row (or column) moved along by a share of a tile
 * (`tile.offset`, `draw:tile-repeat-offset`), over a `w` × `h` pt box: a pattern two tiles high
 * (wide), as CSS cannot tile so. Laid as Impress lays it (probed R8): the tile at the reference
 * point (`at`, `shift`, as CSS places a background) in a row that stays, the rows above and below
 * it moved right (columns down).
 */
export function PictureTiles({
  src,
  tile,
  w,
  h,
}: {
  src: string;
  tile: Tile;
  w: number;
  h: number;
}) {
  const [across, down] = tile.offset ?? [0, 0];
  const rows = across > 0;
  const x = tile.at[0] * (w - tile.w) + tile.shift[0] * tile.w;
  const y = tile.at[1] * (h - tile.h) + tile.shift[1] * tile.h;
  // Named by what it draws: the same element drawn in several roots (thumbnails, layers) finds
  // its own pattern under the name, or one drawing the same.
  const id = `tiles-${nameOf([src, x, y, tile.w, tile.h, across, down].join(' '))}`;
  const image = (dx: number, dy: number) => (
    <image
      key={`${dx} ${dy}`}
      href={src}
      x={dx}
      y={dy}
      width={tile.w}
      height={tile.h}
      preserveAspectRatio="none"
    />
  );
  const moved = rows ? across * tile.w : down * tile.h;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden' }}
    >
      <defs>
        <pattern
          id={id}
          patternUnits="userSpaceOnUse"
          x={x}
          y={y}
          width={rows ? tile.w : 2 * tile.w}
          height={rows ? 2 * tile.h : tile.h}
        >
          {image(0, 0)}
          {rows
            ? [image(moved, tile.h), image(moved - tile.w, tile.h)]
            : [image(tile.w, moved), image(tile.w, moved - tile.h)]}
        </pattern>
      </defs>
      <rect width={w} height={h} fill={`url(#${id})`} />
    </svg>
  );
}

/** A short name for `text` (FNV-1a). */
function nameOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}
