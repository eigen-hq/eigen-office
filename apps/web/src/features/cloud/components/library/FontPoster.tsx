import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { API_PREFIX } from '@slider/shared';

/** A line of the name: its words, its size and where it starts (its baseline). */
interface Line {
  text: string;
  size: number;
  x: number;
  y: number;
}
interface Poster {
  lines: Line[];
  height: number;
}

/** The poster's width in its own units; it is drawn as large as the tile lets it. */
const WIDTH = 100;
/** Between two lines, from ink to ink. */
const GAP = 6;
/** Which breaks fill a tile best: how high it is for its width, its edge taken off. */
const SHAPE = 0.62;
/** How much lines of one size count against a full tile. */
const EVENNESS = 0.4;
/** Of a name of very many words the last stay together. */
const MAX_PARTS = 8;

/** Every way to put the parts on one, two or three lines. */
function* breaks(parts: readonly string[]): Generator<string[][]> {
  yield [[...parts]];
  for (let a = 1; a < parts.length; a++) {
    yield [parts.slice(0, a), parts.slice(a)];
    for (let b = a + 1; b < parts.length; b++)
      yield [parts.slice(0, a), parts.slice(a, b), parts.slice(b)];
  }
}

/**
 * The name as a poster: every line as wide as the others, by its ink – what the letters fill, not
 * the room their font keeps around them. Of all breaks the one that fills the tile most.
 */
function setPoster(parts: readonly string[], family: string): Poster | null {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return null;
  const measured = new Map<string, { line: Line; height: number } | null>();
  const measure = (text: string) => {
    let known = measured.get(text);
    if (known !== undefined) return known;
    context.font = `100px ${family}`;
    const ink = context.measureText(text);
    const width = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight;
    const height = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
    const scale = WIDTH / width;
    // Nothing drawn (a font of signs only): no line.
    known =
      width > 0 && height > 0
        ? {
            line: {
              text,
              size: 100 * scale,
              x: ink.actualBoundingBoxLeft * scale,
              y: ink.actualBoundingBoxAscent * scale,
            },
            height: height * scale,
          }
        : null;
    measured.set(text, known);
    return known;
  };
  const few =
    parts.length > MAX_PARTS
      ? [...parts.slice(0, MAX_PARTS - 1), parts.slice(MAX_PARTS - 1).join('')]
      : parts;
  let best: (Poster & { fills: number }) | null = null;
  for (const way of breaks(few)) {
    const lines: Line[] = [];
    let height = 0;
    for (const words of way) {
      const set = measure(words.join('').replace(/[_-]+/g, ' ').trim());
      if (!set) break;
      if (lines.length > 0) height += GAP;
      lines.push({ ...set.line, y: height + set.line.y });
      height += set.height;
    }
    if (lines.length < way.length) continue;
    // Higher than the tile it gets narrower: how much of the tile is covered then – less good the
    // further its lines are apart in size („Source Code“ tiny over a huge „Pro“).
    const shape = height / WIDTH;
    const sizes = lines.map(({ size }) => size);
    const even = (Math.min(...sizes) / Math.max(...sizes)) ** EVENNESS;
    const fills = (shape > SHAPE ? SHAPE / shape : shape / SHAPE) * even;
    if (!best || fills > best.fills) best = { lines, height, fills };
  }
  return best;
}

/** A font's name in the font of the file at `path` (under `API_PREFIX`), over its whole tile – nothing until it is there. */
export function FontPoster({
  path,
  name,
  parts,
  typed,
}: {
  path: string;
  /** Said on hover. */
  name: string;
  /** The name in pieces it may be broken between. */
  parts: readonly string[];
  /** The field its name is typed into, in its place. */
  typed: ReactNode;
}) {
  const own = `font-${useId()}`;
  // Not a font the browser reads, or a letter it lacks: in the page's own.
  const family = `"${own}", sans-serif`;
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let gone = false;
    const face = new FontFace(own, `url("${API_PREFIX}${path}")`);
    document.fonts.add(face);
    const done = () => !gone && setLoaded(true);
    face.load().then(done, done);
    return () => {
      gone = true;
      // Its page's picture still slides out with it (`TabSlide`), two of the longest movements at most.
      window.setTimeout(() => document.fonts.delete(face), 2000);
    };
  }, [own, path]);
  const pieces = parts.join('\n');
  const poster = useMemo(
    () => (loaded ? setPoster(pieces.split('\n'), family) : null),
    [loaded, pieces, family],
  );
  if (typed)
    return (
      <span className="w-full px-3" style={{ fontFamily: family }}>
        {typed}
      </span>
    );
  return (
    <span title={name} className="size-full p-3 text-foreground">
      {poster && (
        <svg
          aria-hidden
          viewBox={`0 0 ${WIDTH} ${poster.height}`}
          className="size-full overflow-visible"
          fill="currentColor"
          style={{ fontFamily: family }}
        >
          {poster.lines.map((line) => (
            <text key={line.y} x={line.x} y={line.y} fontSize={line.size}>
              {line.text}
            </text>
          ))}
        </svg>
      )}
    </span>
  );
}
