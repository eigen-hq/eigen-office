import { refShape, type Rect, type Shape } from '@slider/shared';
import { normaliseText } from '../import/parsed';

/**
 * Slide matching between two revisions of a deck (BER-108). Pure and deterministic.
 *
 * Slides have no stable id (an ODP's slides, a PDF's pages): what they show decides.
 *
 * 1. Slides are paired by content similarity (text, title, layout, position) with an optimal
 *    assignment, above {@link MATCH_THRESHOLD}. Two slides with different `creationId`s are
 *    different slides unless their text is nearly the same ({@link NEW_CREATION_MIN_TEXT_SIM}).
 * 2. Unmatched new slides are `new`, unmatched old ones `deleted`. Matched slides are `modified`
 *    when their content changed and `moved` when they left the longest run of slides that kept
 *    their relative order (so an insert does not mark every later slide as moved). Hiding or
 *    showing a slide is reported apart from that (`hiddenChanged`).
 *
 * {@link trackBoxes} then says where each old box went, so comments bound to a box can follow it
 * to another slide.
 */

export interface SlideFingerprint {
  /** Caller's id for the slide, echoed back in the results (e.g. Slider slide id). */
  key: string;
  position: number;
  title: string | null;
  layoutName: string | null;
  textHash: string | null;
  /** All text on the slide. */
  text: string;
  /** Hash of the rendered image: equal hashes mean visually identical slides. */
  renderHash?: string | null;
  /** {@link shapeSignature} of the shapes, used when no render hashes are available. */
  shapeSignature?: string | null;
  /** `ParsedSlide.contentHash`: what the render cannot see (charts, SmartArt, media, fills). */
  contentHash?: string | null;
  /** `p14:creationId`: different = different slides. */
  creationId?: number | null;
  /** `show="0"`: reported as `hiddenChanged`, never as a content change. */
  hidden?: boolean | null;
  /** The slide's boxes, for {@link trackBoxes}; absent (callers from before) means "unknown". */
  shapes?: readonly ShapeLike[];
}

export type SlideMatchStatus = 'unchanged' | 'moved' | 'modified' | 'new' | 'deleted';

export interface SlideMatchResult {
  prevKey: string | null;
  nextKey: string | null;
  status: SlideMatchStatus;
  /** The slide left its relative order (also set for modified slides). */
  moved: boolean;
  /** 0–1, two decimals. For new/deleted slides: how sure we are there is no counterpart. */
  confidence: number;
  matchedBy: 'content' | null;
  previousPosition: number | null;
  position: number | null;
  /** Matched slides only, and only when it changed: the slide was hidden / shown again. */
  hiddenChanged?: 'hidden' | 'shown';
}

export interface MatchOptions {
  /** Minimum content score for a phase B pair; default {@link MATCH_THRESHOLD}. */
  threshold?: number;
}

export const MATCH_THRESHOLD = 0.45;
/**
 * Two slides with different `creationId`s are paired (PowerPoint says: different slides) only
 * when they are exact twins or share at least this much text – a slide re-created by cut/paste
 * or copied in from another deck, not a new slide that merely reuses the title and position.
 */
const NEW_CREATION_MIN_TEXT_SIM = 0.6;
/** Above this size the O(n³) assignment gives way to a greedy best-first one. */
const HUNGARIAN_MAX = 300;

const WEIGHTS = { text: 0.55, title: 0.15, layout: 0.1, position: 0.08 };

// ── Fingerprints ────────────────────────────────────────────────────────────

export interface ShapeLike {
  id: string;
  /** `p:cNvPr/@name`; with the box it tells a shape apart from one that inherited its id. */
  name?: string;
  bbox: { x: number; y: number; w: number; h: number };
  text: string;
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** Stable string of the shapes' ids, rounded boxes and text: equal when nothing visible moved. */
export function shapeSignature(shapes: readonly ShapeLike[]): string {
  return JSON.stringify(
    shapes.map((shape) => [
      shape.id,
      round4(shape.bbox.x),
      round4(shape.bbox.y),
      round4(shape.bbox.w),
      round4(shape.bbox.h),
      shape.text,
    ]),
  );
}

/** Fingerprint from stored data (e.g. a `slide_versions` row). */
export function fingerprintFromShapes(input: {
  key: string;
  position: number;
  title: string | null;
  layoutName: string | null;
  textHash: string | null;
  shapes: readonly ShapeLike[];
  renderHash?: string | null;
  contentHash?: string | null;
  creationId?: number | null;
  hidden?: boolean | null;
}): SlideFingerprint {
  return {
    key: input.key,
    position: input.position,
    title: input.title,
    layoutName: input.layoutName,
    textHash: input.textHash,
    text: input.shapes.map((shape) => shape.text).join('\n'),
    renderHash: input.renderHash ?? null,
    shapeSignature: shapeSignature(input.shapes),
    contentHash: input.contentHash ?? null,
    creationId: input.creationId ?? null,
    hidden: input.hidden ?? null,
    shapes: input.shapes,
  };
}

// ── Boxes ───────────────────────────────────────────────────────────────────

/**
 * The shape among `candidates` that is `shape` (same slide, or a slide matched to it): the same
 * id, and the same name or – renamed – still largely in the same place. The rule comment anchors
 * follow a shape by (`refShape` in @slider/shared), so a shape that merely inherited the id is
 * not mistaken for it.
 */
export function sameShapeIn(shape: ShapeLike, candidates: readonly ShapeLike[]): ShapeLike | null {
  const found = refShape(candidates as readonly Shape[], {
    shapeId: shape.id,
    offset: { x: 0.5, y: 0.5 },
    ...(shape.name !== undefined ? { name: shape.name } : {}),
    bbox: shape.bbox,
  });
  return found ?? null;
}

/** Intersection over union of two boxes, 0–1. */
function boxIoU(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const common = w * h;
  const union = a.w * a.h + b.w * b.h - common;
  return union <= 0 ? 0 : common / union;
}

/** Every edge within this (normalised) of the other box: "the same place". */
const SAME_PLACE = 0.02;
const samePlace = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) <= SAME_PLACE &&
  Math.abs(a.y - b.y) <= SAME_PLACE &&
  Math.abs(a.x + a.w - (b.x + b.w)) <= SAME_PLACE &&
  Math.abs(a.y + a.h - (b.y + b.h)) <= SAME_PLACE;

/**
 * Could `b` (on another slide, under another id) be `a` cut and pasted? A text box keeps its
 * text and its name or place; a box without text (picture, plain shape) its name and place.
 */
function looksMoved(a: ShapeLike, b: ShapeLike): boolean {
  const textA = normaliseText(a.text);
  const textB = normaliseText(b.text);
  const sameName = a.name !== undefined && a.name !== '' && a.name === b.name;
  if (textA || textB) return textA === textB && (sameName || boxIoU(a.bbox, b.bbox) >= 0.5);
  return sameName && samePlace(a.bbox, b.bbox);
}

/** Where a box of the previous revision is now: a slide (by key) and the shape's id there. */
export interface BoxTarget {
  key: string;
  shapeId: string;
}

/**
 * Where each box of the previous revision went (BER-111), from {@link matchSlides}' results:
 * prev slide key → shape id → its place in `next`, or `null` when it is gone.
 *
 * - On a matched slide a box is found by its id ({@link sameShapeIn}).
 * - A box that is not there any more (or whose slide was deleted) is looked for on every other
 *   slide: a shape that is new on its slide and {@link looksMoved | looks like it} – and only
 *   when that is unambiguous both ways (one such shape in the whole new deck, and no other old
 *   box like it), so a footer, logo or repeated title never pulls a comment elsewhere.
 */
export function trackBoxes(
  previous: readonly SlideFingerprint[],
  nextSlides: readonly SlideFingerprint[],
  results: readonly SlideMatchResult[],
): Map<string, Map<string, BoxTarget | null>> {
  const nextByKey = new Map(nextSlides.map((fp) => [fp.key, fp]));
  const counterpart = new Map<string, string>(); // prev key → next key
  for (const result of results)
    if (result.prevKey !== null && result.nextKey !== null)
      counterpart.set(result.prevKey, result.nextKey);

  const out = new Map<string, Map<string, BoxTarget | null>>();
  // Shapes of the new deck that are an old box (on the matched slide): not up for grabs.
  const survivors = new Set<ShapeLike>();
  const lost: { key: string; shape: ShapeLike }[] = [];
  for (const prev of previous) {
    const boxes = new Map<string, BoxTarget | null>();
    out.set(prev.key, boxes);
    const nextKey = counterpart.get(prev.key);
    const next = nextKey === undefined ? undefined : nextByKey.get(nextKey);
    for (const shape of prev.shapes ?? []) {
      const found = next ? sameShapeIn(shape, next.shapes ?? []) : null;
      if (found && next) {
        boxes.set(shape.id, { key: next.key, shapeId: found.id });
        survivors.add(found);
      } else {
        boxes.set(shape.id, null);
        lost.push({ key: prev.key, shape });
      }
    }
  }
  if (lost.length === 0) return out;

  const allPrev = previous.flatMap((fp) => fp.shapes ?? []);
  const allNext = nextSlides.flatMap((fp) =>
    (fp.shapes ?? []).map((shape) => ({ key: fp.key, shape })),
  );
  for (const { key, shape } of lost) {
    const like = allNext.filter((candidate) => looksMoved(shape, candidate.shape));
    if (like.length !== 1) continue;
    const [target] = like;
    if (!target || survivors.has(target.shape)) continue;
    // Another old box that looks just like it: which one moved there is a guess.
    if (allPrev.filter((other) => looksMoved(other, target.shape)).length !== 1) continue;
    out.get(key)?.set(shape.id, { key: target.key, shapeId: target.shape.id });
  }
  return out;
}

// ── Similarity features ─────────────────────────────────────────────────────

/** Normalised words of at least two letters or digits. */
export function tokens(text: string | null | undefined): Set<string> {
  if (!text) return new Set();
  return new Set(
    normaliseText(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length >= 2),
  );
}

/** |A ∩ B| / |A ∪ B|; `null` when both sets are empty. */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number | null {
  if (a.size === 0 && b.size === 0) return null;
  let common = 0;
  for (const token of a) if (b.has(token)) common += 1;
  return common / (a.size + b.size - common);
}

interface Prepared {
  fp: SlideFingerprint;
  index: number;
  textTokens: Set<string>;
  titleTokens: Set<string>;
}

const prepare = (fps: readonly SlideFingerprint[]): Prepared[] =>
  [...fps]
    .sort((a, b) => a.position - b.position)
    .map((fp, index) => ({
      fp,
      index,
      textTokens: tokens(fp.text),
      titleTokens: tokens(fp.title),
    }));

/** Content hashes differ (only when both sides have one – rows from before it have none). */
const contentHashDiffers = (a: SlideFingerprint, b: SlideFingerprint) =>
  Boolean(a.contentHash && b.contentHash && a.contentHash !== b.contentHash);

/** Visually identical, and nothing the render cannot see (charts, media, …) differs either. */
const renderEqual = (a: SlideFingerprint, b: SlideFingerprint) =>
  Boolean(a.renderHash && b.renderHash && a.renderHash === b.renderHash) &&
  !contentHashDiffers(a, b);

/** Same render, or the same (non-empty) text: as sure a counterpart as content can give. */
const isExact = (a: Prepared, b: Prepared) =>
  renderEqual(a.fp, b.fp) ||
  (a.textTokens.size > 0 &&
    Boolean(a.fp.textHash && a.fp.textHash === b.fp.textHash) &&
    !contentHashDiffers(a.fp, b.fp));

function textSim(a: Prepared, b: Prepared): number | null {
  if (a.textTokens.size === 0 && b.textTokens.size === 0) return null;
  if (a.fp.textHash && a.fp.textHash === b.fp.textHash) return 1;
  return jaccard(a.textTokens, b.textTokens);
}

function titleSim(a: Prepared, b: Prepared): number | null {
  if (a.fp.title === null && b.fp.title === null) return null;
  return jaccard(a.titleTokens, b.titleTokens) ?? 1;
}

function layoutEq(a: Prepared, b: Prepared): number | null {
  if (a.fp.layoutName === null || b.fp.layoutName === null) return null;
  return a.fp.layoutName === b.fp.layoutName ? 1 : 0;
}

const relative = (index: number, count: number) => (count <= 1 ? 0 : index / (count - 1));

interface Context {
  prev: Prepared[];
  next: Prepared[];
}

/** Mean of the features that are there (`null`: not available), by their weights; 0 without any. */
function weightedMean(features: readonly (readonly [number | null, number])[]): number {
  let sum = 0;
  let weight = 0;
  for (const [value, w] of features) {
    if (value === null) continue;
    sum += value * w;
    weight += w;
  }
  return weight === 0 ? 0 : sum / weight;
}

/** Weighted mean of the available features, 0–1. Identical renders score 1 outright. */
function score(ctx: Context, a: Prepared, b: Prepared): number {
  if (renderEqual(a.fp, b.fp)) return 1;
  const features: [number | null, number][] = [
    [textSim(a, b), WEIGHTS.text],
    [titleSim(a, b), WEIGHTS.title],
    [layoutEq(a, b), WEIGHTS.layout],
    [
      1 - Math.abs(relative(a.index, ctx.prev.length) - relative(b.index, ctx.next.length)),
      WEIGHTS.position,
    ],
  ];
  return weightedMean(features);
}

// ── Assignment ──────────────────────────────────────────────────────────────

/**
 * Minimum-cost assignment of rows to columns (Hungarian algorithm with potentials, O(n²m)).
 * Works for rectangular matrices; returns for each row its column, or -1.
 */
export function hungarian(cost: readonly (readonly number[])[]): number[] {
  const rows = cost.length;
  const cols = rows === 0 ? 0 : (cost[0]?.length ?? 0);
  if (rows === 0 || cols === 0) return Array<number>(rows).fill(-1);
  if (rows > cols) {
    const transposed = Array.from({ length: cols }, (_, c) =>
      Array.from({ length: rows }, (_, r) => cost[r]?.[c] ?? 0),
    );
    const byCol = hungarian(transposed);
    const result = Array<number>(rows).fill(-1);
    byCol.forEach((r, c) => {
      if (r >= 0) result[r] = c;
    });
    return result;
  }
  // 1-based arrays as in the classic formulation; p[j] = row assigned to column j.
  const u = new Float64Array(rows + 1);
  const v = new Float64Array(cols + 1);
  const p = new Int32Array(cols + 1);
  const way = new Int32Array(cols + 1);
  for (let i = 1; i <= rows; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(cols + 1).fill(Infinity);
    const used = new Uint8Array(cols + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0] ?? 0;
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= cols; j++) {
        if (used[j]) continue;
        const cur = (cost[i0 - 1]?.[j - 1] ?? 0) - (u[i0] ?? 0) - (v[j] ?? 0);
        if (cur < (minv[j] ?? Infinity)) {
          minv[j] = cur;
          way[j] = j0;
        }
        if ((minv[j] ?? Infinity) < delta) {
          delta = minv[j] ?? Infinity;
          j1 = j;
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (used[j]) {
          u[p[j] ?? 0] = (u[p[j] ?? 0] ?? 0) + delta;
          v[j] = (v[j] ?? 0) - delta;
        } else {
          minv[j] = (minv[j] ?? Infinity) - delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0] ?? 0;
      p[j0] = p[j1] ?? 0;
      j0 = j1;
    } while (j0 !== 0);
  }
  const result = Array<number>(rows).fill(-1);
  for (let j = 1; j <= cols; j++) {
    const row = p[j] ?? 0;
    if (row > 0) result[row - 1] = j - 1;
  }
  return result;
}

/** Best-first pairing for very large decks, where O(n³) would be too slow. */
function greedyAssign(scores: readonly (readonly number[])[]): number[] {
  const cells: [number, number, number][] = [];
  scores.forEach((row, r) => row.forEach((s, c) => cells.push([s, r, c])));
  cells.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
  const result = Array<number>(scores.length).fill(-1);
  const takenCols = new Set<number>();
  for (const [, r, c] of cells) {
    if (result[r] !== -1 || takenCols.has(c)) continue;
    result[r] = c;
    takenCols.add(c);
  }
  return result;
}

/**
 * Pairs rows with columns so the summed score is maximal, ignoring pairs below `threshold`.
 * Returns for each row its column, or -1.
 */
export function assignPairs(
  scores: readonly (readonly number[])[],
  threshold = MATCH_THRESHOLD,
): number[] {
  const eligible = scores.map((row) => row.map((s) => (s >= threshold ? s : 0)));
  const rows = eligible.length;
  const cols = rows === 0 ? 0 : (eligible[0]?.length ?? 0);
  const assignment =
    Math.max(rows, cols) > HUNGARIAN_MAX
      ? greedyAssign(eligible)
      : hungarian(eligible.map((row) => row.map((s) => 1 - s)));
  return assignment.map((c, r) => (c >= 0 && (eligible[r]?.[c] ?? 0) > 0 ? c : -1));
}

/** Indexes (into `values`) of one longest strictly increasing subsequence. */
export function longestIncreasingSubsequence(values: readonly number[]): Set<number> {
  const tails: number[] = []; // index into values of the smallest tail for each length
  const parent = Array<number>(values.length).fill(-1);
  values.forEach((value, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((values[tails[mid] ?? 0] ?? 0) < value) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) parent[i] = tails[lo - 1] ?? -1;
    tails[lo] = i;
  });
  const result = new Set<number>();
  let cursor = tails.length > 0 ? (tails[tails.length - 1] ?? -1) : -1;
  while (cursor >= 0) {
    result.add(cursor);
    cursor = parent[cursor] ?? -1;
  }
  return result;
}

// ── Matching ────────────────────────────────────────────────────────────────

const round2 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;

function contentChanged(a: SlideFingerprint, b: SlideFingerprint): boolean {
  if (contentHashDiffers(a, b)) return true;
  if (a.renderHash && b.renderHash) return a.renderHash !== b.renderHash;
  if ((a.textHash ?? null) !== (b.textHash ?? null)) return true;
  if ((a.layoutName ?? null) !== (b.layoutName ?? null)) return true;
  if (a.shapeSignature && b.shapeSignature) return a.shapeSignature !== b.shapeSignature;
  return false;
}

/** Both slides carry a `creationId` and they differ. */
const creationDiffers = (a: SlideFingerprint, b: SlideFingerprint) =>
  a.creationId != null && b.creationId != null && a.creationId !== b.creationId;

interface Pair {
  p: number;
  n: number;
  confidence: number;
  matchedBy: 'content';
}

/** Matches the slides of the previous revision to the next one. See the file comment. */
export function matchSlides(
  previous: readonly SlideFingerprint[],
  nextSlides: readonly SlideFingerprint[],
  options: MatchOptions = {},
): SlideMatchResult[] {
  const threshold = options.threshold ?? MATCH_THRESHOLD;
  const ctx: Context = { prev: prepare(previous), next: prepare(nextSlides) };
  const { prev, next } = ctx;

  // A different creationId says "different slide": only near-identical text overrules it.
  const scores = prev.map((a) =>
    next.map((b) =>
      creationDiffers(a.fp, b.fp) &&
      !isExact(a, b) &&
      (textSim(a, b) ?? 0) < NEW_CREATION_MIN_TEXT_SIM
        ? 0
        : score(ctx, a, b),
    ),
  );
  const pairs: Pair[] = [];
  assignPairs(scores, threshold).forEach((c, r) => {
    const a = prev[r];
    const b = next[c];
    if (c < 0 || !a || !b) return;
    pairs.push({ p: a.index, n: b.index, confidence: scores[r]?.[c] ?? 0, matchedBy: 'content' });
  });

  const bestByPrev = new Map<number, number>();
  const bestByNext = new Map<number, number>();
  prev.forEach((a, r) =>
    next.forEach((b, c) => {
      const s = scores[r]?.[c] ?? 0;
      bestByPrev.set(a.index, Math.max(bestByPrev.get(a.index) ?? 0, s));
      bestByNext.set(b.index, Math.max(bestByNext.get(b.index) ?? 0, s));
    }),
  );

  // Moved: matched slides outside the longest run that kept its relative order.
  const inNextOrder = [...pairs].sort((x, y) => x.n - y.n);
  const keep = longestIncreasingSubsequence(inNextOrder.map((pair) => pair.p));
  const movedByNext = new Map(inNextOrder.map((pair, i) => [pair.n, !keep.has(i)]));
  const pairByNext = new Map(pairs.map((pair) => [pair.n, pair]));
  const pairedPrev = new Set(pairs.map((pair) => pair.p));

  const results: SlideMatchResult[] = next.map((b) => {
    const pair = pairByNext.get(b.index);
    const a = pair ? prev[pair.p] : undefined;
    if (!pair || !a) {
      return {
        prevKey: null,
        nextKey: b.fp.key,
        status: 'new',
        moved: false,
        confidence: round2(1 - (bestByNext.get(b.index) ?? 0)),
        matchedBy: null,
        previousPosition: null,
        position: b.fp.position,
      };
    }
    const moved = movedByNext.get(b.index) ?? false;
    const status = contentChanged(a.fp, b.fp) ? 'modified' : moved ? 'moved' : 'unchanged';
    const wasHidden = a.fp.hidden ?? null;
    const isHidden = b.fp.hidden ?? null;
    return {
      prevKey: a.fp.key,
      nextKey: b.fp.key,
      status,
      moved,
      confidence: round2(pair.confidence),
      matchedBy: pair.matchedBy,
      previousPosition: a.fp.position,
      position: b.fp.position,
      ...(wasHidden !== null && isHidden !== null && wasHidden !== isHidden
        ? { hiddenChanged: isHidden ? ('hidden' as const) : ('shown' as const) }
        : {}),
    };
  });
  for (const a of prev) {
    if (pairedPrev.has(a.index)) continue;
    results.push({
      prevKey: a.fp.key,
      nextKey: null,
      status: 'deleted',
      moved: false,
      confidence: round2(1 - (bestByPrev.get(a.index) ?? 0)),
      matchedBy: null,
      previousPosition: a.fp.position,
      position: null,
    });
  }
  return results;
}

// ── Re-linking slides deleted in an earlier revision ────────────────────────

/** Minimum content similarity for a new slide to be recognised as an earlier deleted one. */
export const RELINK_THRESHOLD = 0.8;

/**
 * Content-only similarity for {@link relinkDeletedSlides}: positions and neighbours of slides
 * deleted revisions ago mean nothing, so only render, text, title and layout count. Slides
 * without text only qualify with an identical render.
 */
function relinkScore(a: Prepared, b: Prepared): number {
  if (renderEqual(a.fp, b.fp)) return 1;
  const text = textSim(a, b);
  if (text === null) return 0;
  const features: [number | null, number][] = [
    [text, 0.7],
    [titleSim(a, b), 0.2],
    [layoutEq(a, b), 0.1],
  ];
  return weightedMean(features);
}

/**
 * Recognises slides that came back: `deleted` are slides missing from the previous revision
 * (with their last version), `added` the slides {@link matchSlides} reported as `new`. Returns
 * added key → deleted key for pairs with a content similarity of at least `threshold`, so a
 * restored slide gets its old identity (and comments) back. Optimal one-to-one assignment.
 */
export function relinkDeletedSlides(
  deleted: readonly SlideFingerprint[],
  added: readonly SlideFingerprint[],
  threshold = RELINK_THRESHOLD,
): Map<string, string> {
  const result = new Map<string, string>();
  if (deleted.length === 0 || added.length === 0) return result;
  const a = prepare(deleted);
  const b = prepare(added);
  const scores = b.map((next) => a.map((prev) => relinkScore(prev, next)));
  assignPairs(scores, threshold).forEach((c, r) => {
    const next = b[r];
    const prev = a[c];
    if (c >= 0 && next && prev) result.set(next.fp.key, prev.fp.key);
  });
  return result;
}
