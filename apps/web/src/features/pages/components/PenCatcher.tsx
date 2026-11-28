import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  type LexicalEditor,
  type NodeKey,
} from 'lexical';
import { useEffect, useEffectEvent } from 'react';
import { isTextTarget } from '@/lib/dom';
import {
  addStrokes,
  boundsOf,
  densify,
  lassoHolds,
  moveStroke,
  newInk,
  parseInk,
  strokeLines,
  touches,
  wipePoints,
  type Ink,
  type InkPoint,
  type InkStroke,
} from '../lib/ink';
import {
  $isOverInk,
  $rewriteInk,
  columnOf,
  deleteHeld,
  INK_EDIT_TAG,
  originOf,
  OVER_INK,
  setInkPreview,
} from '../lib/ink-edit';
import { registerInkKeeper } from '../lib/ink-keep';
import { $createRawBlockNode } from '../lib/nodes';
import {
  inkToolOf,
  NOTHING_HELD,
  penState,
  setPen,
  subscribePen,
  toolFor,
  type PenTool,
} from '../lib/pen';
import { recognize } from '../lib/shapes';
import { ERASER, HOLD_MS, HOLD_SLACK, paint, STEP } from '../lib/ink-paint';

/*
 * The pen on the whole page (as OneNote's): the Pencil always draws – „Auswählen“ is the mouse's
 * text tool – and a mouse draws with a drawing tool in hand; a finger scrolls, selects and pinches.
 * A stroke goes on the words it was drawn on: as ink over the text (```ink 0) right before the
 * block under its first point, y 0 that block's top (`InkOver`). The eraser and the lasso work on
 * all of that ink and make none; what the lasso moves lies on the block under it then. A tap stays
 * a tap (the caret, a link). From Lesen the Pencil is Bearbeiten first. A drawing with room of its
 * own (```ink 360, older pages) keeps its own pen (`InkBlock`).
 */

/** Moved further than this (px) a touch is a stroke, not a tap. */
const TAP_SLACK = 4;
/** Room (units) round what the lasso holds that still grabs it to move. */
const GRAB = 12;

type Client = readonly [x: number, y: number, pressure: number];
type Box = [x0: number, y0: number, x1: number, y1: number];

/** What a pointer's touch must leave to the page: tools, fields, a drawing with its own pen. */
const OWN =
  '.page-ink-editing, .page-palette, button, input, textarea, select, [role="button"], [role="menu"]';

const SVG = 'http://www.w3.org/2000/svg';
const keyOf = (stroke: InkStroke) => strokeLines(stroke).join('\n');

const isStylus = (event: TouchEvent) =>
  Array.from(event.changedTouches).some(
    (touch) => (touch as Touch & { touchType?: string }).touchType === 'stylus',
  );

function scrollerOf(element: HTMLElement): HTMLElement {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === 'auto' || overflowY === 'scroll') && at.scrollHeight > at.clientHeight)
      return at;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** The block a stroke at y lies on: the first whose bottom is below y, else the last. */
function blockAt(root: HTMLElement, y: number): HTMLElement | null {
  const blocks = (Array.from(root.children) as HTMLElement[]).filter(
    (block) => !block.classList.contains(OVER_INK),
  );
  return blocks.find((block) => block.getBoundingClientRect().bottom > y) ?? blocks.at(-1) ?? null;
}

function keyAt(editor: LexicalEditor, element: HTMLElement): NodeKey | null {
  return editor.read(() => {
    const node = $getNearestNodeFromDOMNode(element);
    return (node?.getTopLevelElement() ?? node)?.getKey() ?? null;
  });
}

/** The ink over the text there is, each with its y 0 on the screen now. */
function fencesOf(editor: LexicalEditor): { key: NodeKey; ink: Ink; origin: number }[] {
  const nodes = editor.read(() =>
    $getRoot()
      .getChildren()
      .filter($isOverInk)
      .map((node) => ({ key: node.getKey(), ink: parseInk(node.getText()) })),
  );
  return nodes.flatMap((each) => {
    const element = editor.getElementByKey(each.key);
    return element ? [{ ...each, origin: originOf(element) }] : [];
  });
}

/** The page's layer for what is being drawn: the live stroke, the lasso's loop, what it holds. */
function layerIn(sheet: HTMLElement) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'page-ink-layer');
  svg.setAttribute('aria-hidden', 'true');
  const group = document.createElementNS(SVG, 'g');
  const live = document.createElementNS(SVG, 'path');
  live.setAttribute('class', 'page-ink-live');
  group.append(live);
  const loop = document.createElementNS(SVG, 'path');
  loop.setAttribute('class', 'page-ink-loop');
  const box = document.createElementNS(SVG, 'rect');
  box.setAttribute('class', 'page-ink-box');
  box.setAttribute('rx', '6');
  box.style.display = 'none';
  svg.append(group, loop, box);
  sheet.append(svg);
  return { svg, group, live, loop, box };
}

type Gesture =
  | {
      kind: 'draw';
      anchor: NodeKey;
      stroke: InkStroke;
      still: InkPoint;
      timer: number;
      snapped: boolean;
      frame: number;
    }
  | {
      kind: 'wipe';
      fences: { key: NodeKey; ink: Ink; origin: number; boxes: (Box | null)[] }[];
      last: Client;
      changes: Map<NodeKey, Map<number, InkStroke[]>>;
    }
  | { kind: 'lasso'; loop: Client[] }
  | { kind: 'move'; from: Client; by: [number, number]; box: DOMRect };

export function PenCatcher({ onEdit }: { onEdit?: () => void }) {
  const [editor] = useLexicalComposerContext();
  const edit = useEffectEvent(() => onEdit?.());
  const canEdit = onEdit !== undefined;

  // In the installed app: the Pencil draws here, the iPad's Scribble keeps out (`InkBridge`) –
  // but for a field tapped into, which Scribble writes in.
  useEffect(() => {
    const bridge = window.sliderInk;
    if (!bridge?.pencilDraws) return;
    const inField = () => document.activeElement?.matches('input, textarea, select') ?? false;
    const tell = () => bridge.pencilDraws?.((editor.isEditable() || canEdit) && !inField());
    tell();
    const off = editor.registerEditableListener(tell);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(tell);
    };
    document.addEventListener('focusin', tell);
    document.addEventListener('focusout', later);
    return () => {
      clearTimeout(timer);
      off();
      document.removeEventListener('focusin', tell);
      document.removeEventListener('focusout', later);
      bridge.pencilDraws?.(false);
    };
  }, [editor, canEdit]);

  // Typing keeps ink on its words (`lib/ink-keep.ts`).
  useEffect(() => registerInkKeeper(editor), [editor]);

  // ⌫ deletes what the lasso holds, Esc lets it go – the caret may still be in the text.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { held, tool } = penState();
      if (held.size === 0 || !editor.isEditable()) return;
      const inText = isTextTarget(event.target) && event.target !== editor.getRootElement();
      if (inText || (tool !== 'lasso' && isTextTarget(event.target))) return;
      if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        event.stopPropagation();
        deleteHeld(editor);
      } else if (event.key === 'Escape') {
        event.stopPropagation();
        setPen({ held: NOTHING_HELD });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editor]);

  useEffect(() => {
    let off = () => {};
    const unroot = editor.registerRootListener((root) => {
      off();
      off = root ? watch(root) : () => {};
    });

    function watch(root: HTMLElement) {
      const sheet = (root.closest('.page-sheet') as HTMLElement | null) ?? root;
      const layer = layerIn(sheet);
      /** A point on the screen in the layer's (the sheet's own, unscaled) px. */
      const local = (x: number, y: number) => {
        const box = sheet.getBoundingClientRect();
        const { scale } = columnOf(root);
        return [(x - box.left) / scale, (y - box.top) / scale] as const;
      };

      // ── The tool in hand: the cursor, what the lasso holds framed ──────

      const showTool = () => {
        const { tool } = penState();
        if (editor.isEditable() && tool !== 'select') sheet.dataset.inkTool = tool;
        else delete sheet.dataset.inkTool;
      };
      const showBox = () => {
        const { tool, held } = penState();
        const paths =
          tool === 'lasso' && held.size > 0 && editor.isEditable()
            ? Array.from(root.querySelectorAll('.page-ink-anchor .page-ink-held'))
            : [];
        if (paths.length === 0) {
          layer.box.style.display = 'none';
          return;
        }
        const rects = paths.map((path) => path.getBoundingClientRect());
        const [x0, y0] = local(
          Math.min(...rects.map((rect) => rect.left)),
          Math.min(...rects.map((rect) => rect.top)),
        );
        const [x1, y1] = local(
          Math.max(...rects.map((rect) => rect.right)),
          Math.max(...rects.map((rect) => rect.bottom)),
        );
        layer.box.setAttribute('x', String(x0 - 8));
        layer.box.setAttribute('y', String(y0 - 8));
        layer.box.setAttribute('width', String(x1 - x0 + 16));
        layer.box.setAttribute('height', String(y1 - y0 + 16));
        layer.box.style.display = '';
      };
      let boxFrame = 0;
      const showBoxSoon = () => {
        cancelAnimationFrame(boxFrame);
        boxFrame = requestAnimationFrame(showBox);
      };
      showTool();
      const offPen = subscribePen(() => {
        showTool();
        showBoxSoon();
      });
      // Out of Bearbeiten the lasso lets go: nothing held where nothing is saved.
      const offEditable = editor.registerEditableListener((editable) => {
        if (!editable) setPen({ held: NOTHING_HELD });
        showTool();
        showBoxSoon();
      });
      // Read anew from the file (someone else's step): every block has a new key, what was held by
      // the old ones is let go – else ⌫ would delete nothing and still be taken from the text.
      const offUpdate = editor.registerUpdateListener(({ tags }) => {
        if (tags.has('page-load') && penState().held.size > 0) setPen({ held: NOTHING_HELD });
        showBoxSoon();
      });

      /** What the lasso holds on the screen, room to grab it round it. */
      const heldBox = (): DOMRect | null => {
        if (layer.box.style.display === 'none') return null;
        return layer.box.getBoundingClientRect();
      };

      // ── A touch of the Pencil kept from scrolling and from Scribble ─────

      /** A stylus touch held from the page – its click is the tap's, made here. */
      let held = false;
      // A pen is down: its touch is the stylus's even without `touchType` (Safari only) – Chrome on
      // Android would scroll and cancel the stroke. `pointerdown` comes before `touchstart`.
      let penDown = false;
      const onTouch = (event: TouchEvent) => {
        if (!(penDown || isStylus(event)) || (event.target as Element).closest(OWN)) return;
        if (!editor.isEditable() && !canEdit) return;
        held = true;
        event.preventDefault();
      };

      const onDown = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || (event.button !== 0 && event.button !== 5)) return;
        const target = event.target as Element;
        const isPen = event.pointerType === 'pen';
        const editable = editor.isEditable();
        if (!editable && !(isPen && canEdit)) return;
        const use: PenTool | null =
          (event.buttons & 32) !== 0 ? 'eraser' : toolFor(event.pointerType);
        if (!use) return;
        // A drawing with room of its own draws and lassos with its own pen; the eraser on it wipes
        // its strokes and the ink over the text lying there both.
        const own = target.closest(OWN);
        if (own && !(use === 'eraser' && own.matches('.page-ink-editing'))) return;
        const draws = use === 'pen' || use === 'marker';
        if (!editable && !draws) return;
        // From Lesen on such a drawing: the stroke goes on in it once Bearbeiten stands (`InkBlock`).
        const old = editable ? null : target.closest<HTMLElement>('.page-ink');
        const oldKey = old ? keyAt(editor, old) : null;
        const anchorElement = blockAt(root, event.clientY);
        const anchorKey = anchorElement ? keyAt(editor, anchorElement) : null;
        if (draws && !anchorKey) return;
        event.preventDefault();
        if (isPen) penDown = true;
        const id = event.pointerId;
        const down = { x: event.clientX, y: event.clientY };
        const topOf = () => {
          const element = anchorKey ? editor.getElementByKey(anchorKey) : null;
          return element ? element.getBoundingClientRect().top : 0;
        };
        const top0 = topOf();
        const column = columnOf(root);
        const unit = column.unit;
        /** Points not yet the gesture's (a tap so far, Bearbeiten still coming). */
        const pending: Client[] = [[event.clientX, event.clientY, event.pressure]];
        let begun = false;
        let ready = false;
        let done = false;
        /** Handed to the drawing with room of its own it began on (`oldKey`). */
        let handed = false;
        let gesture: Gesture | null = null;
        // A pinch waits while the pen writes (`usePageScale`).
        setPen({ start: { key: null, pointerId: id, points: [], done: false } });

        /** A point in units from the block the stroke lies on, as it stands now. */
        const unitsOf = ([x, y, pressure]: Client, top = topOf()): InkPoint => {
          const ux = (x - column.left) * unit;
          const uy = (y - top) * unit;
          return isPen && pressure > 0 ? [ux, uy, pressure] : [ux, uy];
        };

        // ── Drawing ───────────────────────────────────────────────────

        const paintLive = (now: Extract<Gesture, { kind: 'draw' }>) => {
          if (now.frame) return;
          now.frame = requestAnimationFrame(() => {
            now.frame = 0;
            if (gesture !== now) return;
            const [x, y] = local(column.left, topOf());
            const k = column.width / column.scale / 1000;
            layer.group.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
            paint(layer.live, now.stroke);
          });
        };
        const snap = (now: Extract<Gesture, { kind: 'draw' }>) => {
          if (gesture !== now || now.snapped) return;
          const form = recognize(now.stroke.points);
          if (!form) return;
          now.snapped = true;
          now.stroke = { ...now.stroke, points: form, exact: true };
          paintLive(now);
        };
        const addPoint = (now: Extract<Gesture, { kind: 'draw' }>, point: InkPoint) => {
          const { points } = now.stroke;
          const last = points.at(-1);
          if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < STEP) return;
          points.push(point);
          if (Math.hypot(point[0] - now.still[0], point[1] - now.still[1]) <= HOLD_SLACK) return;
          now.still = point;
          window.clearTimeout(now.timer);
          now.timer = window.setTimeout(() => snap(now), HOLD_MS);
        };
        const commitDraw = (now: Extract<Gesture, { kind: 'draw' }>) => {
          window.clearTimeout(now.timer);
          cancelAnimationFrame(now.frame);
          const { stroke } = now;
          paint(layer.live, stroke, true);
          editor.update(
            () => {
              const anchor = $getNodeByKey(now.anchor);
              if (!anchor?.isAttached()) return;
              const before = anchor.getPreviousSibling();
              if ($isOverInk(before)) before.setText(addStrokes(before.getText(), [stroke]));
              else anchor.insertBefore($createRawBlockNode(addStrokes(newInk(0), [stroke]), 'ink'));
            },
            { tag: INK_EDIT_TAG },
          );
          // Shown by its own drawing once the page has it.
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (!gesture) paint(layer.live, null);
            }),
          );
        };

        // ── Wiping ────────────────────────────────────────────────────

        const wipeTo = (now: Extract<Gesture, { kind: 'wipe' }>, point: Client) => {
          const mode = penState().eraser;
          const radius = ERASER[mode];
          let changed = false;
          // Each drawing's changes copied once it changes here: the ink that did not change keeps
          // its own (`InkOver` draws anew only what changed).
          const copied = new Set<NodeKey>();
          const changesOf = (key: NodeKey) => {
            if (!copied.has(key)) {
              copied.add(key);
              now.changes.set(key, new Map(now.changes.get(key) ?? []));
            }
            return now.changes.get(key)!;
          };
          // Walked in small steps from the last point: a fast eraser leaves nothing between.
          for (const [x, y] of densify([now.last, point], radius / 2 / unit).slice(1)) {
            for (const fence of now.fences) {
              const at: InkPoint = [(x - column.left) * unit, (y - fence.origin) * unit];
              fence.ink.strokes.forEach(({ stroke }, index) => {
                // Far from the stroke's box: nothing to look at.
                const box = fence.boxes[index];
                if (
                  !box ||
                  at[0] < box[0] - radius ||
                  at[0] > box[2] + radius ||
                  at[1] < box[1] - radius ||
                  at[1] > box[3] + radius
                )
                  return;
                const was = now.changes.get(fence.key)?.get(index);
                if (mode === 'stroke') {
                  if (!was && touches(stroke, at, radius)) {
                    changesOf(fence.key).set(index, []);
                    changed = true;
                  }
                  return;
                }
                const pieces = was ?? [stroke];
                const next = pieces.flatMap((piece) => wipePoints(piece, at, radius));
                if (next.length !== pieces.length || next.some((piece, n) => piece !== pieces[n])) {
                  changesOf(fence.key).set(
                    index,
                    next.filter((piece) => piece.points.length > 0),
                  );
                  changed = true;
                }
              });
            }
          }
          now.last = point;
          if (changed) setInkPreview({ wiped: new Map(now.changes) });
        };
        const commitWipe = (now: Extract<Gesture, { kind: 'wipe' }>) => {
          setInkPreview(null);
          if (now.changes.size === 0) return;
          editor.update(
            () => {
              for (const fence of now.fences) {
                const changes = now.changes.get(fence.key);
                if (!changes) continue;
                const byKey = new Map<string, InkStroke[]>();
                for (const [index, pieces] of changes)
                  byKey.set(fence.ink.strokes[index]!.key, pieces);
                $rewriteInk(fence.key, byKey);
              }
            },
            { tag: INK_EDIT_TAG },
          );
        };

        // ── Lasso ─────────────────────────────────────────────────────

        const showLoop = (loop: readonly Client[]) => {
          const d = loop
            .map(([x, y]) => local(x, y))
            .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
            .join('L');
          layer.loop.setAttribute('d', loop.length > 1 ? `M${d}` : '');
        };
        const commitLasso = (loop: readonly Client[]) => {
          layer.loop.setAttribute('d', '');
          const next = new Map<NodeKey, Set<string>>();
          for (const fence of fencesOf(editor)) {
            const around = loop.map(([x, y]): InkPoint => [
              (x - column.left) * unit,
              (y - fence.origin) * unit,
            ]);
            const keys = fence.ink.strokes
              .filter((entry) => lassoHolds(entry.stroke, around))
              .map((entry) => entry.key);
            if (keys.length > 0) next.set(fence.key, new Set(keys));
          }
          setPen({ held: next.size > 0 ? next : NOTHING_HELD });
        };
        /** What the lasso held moved: onto the block under its top now. */
        const commitMove = (now: Extract<Gesture, { kind: 'move' }>) => {
          setInkPreview(null);
          const [dx, dy] = now.by;
          // Less than a unit (a page drawn large): the file's whole units would not change.
          if (Math.abs(dx * unit) < 1 && Math.abs(dy * unit) < 1) return;
          const target = blockAt(root, now.box.top + dy);
          const targetKey = target ? keyAt(editor, target) : null;
          if (!target || !targetKey) return;
          const targetTop = target.getBoundingClientRect().top;
          const fences = new Map(fencesOf(editor).map((fence) => [fence.key, fence]));
          const { held: holding } = penState();
          let kept: ReadonlyMap<NodeKey, ReadonlySet<string>> = NOTHING_HELD;
          editor.update(
            () => {
              const anchor = $getNodeByKey(targetKey);
              if (!anchor) return;
              const before = anchor.getPreviousSibling();
              const into = $isOverInk(before) ? before : $createRawBlockNode(newInk(0), 'ink');
              const moved: InkStroke[] = [];
              const gone = new Map<NodeKey, Set<string>>();
              for (const [key, keys] of holding) {
                const fence = fences.get(key);
                if (!fence) continue;
                const shift = (fence.origin - targetTop) * unit;
                for (const entry of fence.ink.strokes) {
                  if (!keys.has(entry.key)) continue;
                  const stroke = moveStroke(entry.stroke, dx * unit, dy * unit + shift);
                  // Written where it was, as it was: it stays (taken out by its text, it and its
                  // copy would both go).
                  if (key === into.getKey() && keyOf(stroke) === entry.key) continue;
                  moved.push(stroke);
                  gone.set(key, (gone.get(key) ?? new Set()).add(entry.key));
                }
              }
              if (moved.length === 0) return;
              if (into !== before) anchor.insertBefore(into);
              into.setText(addStrokes(into.getText(), moved));
              for (const [key, keys] of gone)
                $rewriteInk(key, new Map([...keys].map((each) => [each, []])));
              kept = new Map([[into.getKey(), new Set(moved.map(keyOf))]]);
            },
            { tag: INK_EDIT_TAG, discrete: true },
          );
          setPen({ held: kept });
        };

        // ── The gesture ───────────────────────────────────────────────

        /** Bearbeiten stands and the pen moved: the tool takes what was drawn so far. */
        const go = () => {
          if (gesture || !begun) return;
          ready = true;
          const points = pending.splice(0);
          if (oldKey) {
            handed = true;
            setPen({
              start: {
                key: oldKey,
                pointerId: id,
                points: points.map(([x, y, pressure]): InkPoint => [x, y, pressure]),
                done,
              },
            });
            if (done) letGo();
            return;
          }
          if (draws) {
            const tool = inkToolOf(use);
            const { color, size } = penState()[tool];
            const now: Extract<Gesture, { kind: 'draw' }> = {
              kind: 'draw',
              anchor: anchorKey!,
              stroke: { tool, color, width: size, points: [] },
              still: unitsOf(points[0]!),
              timer: 0,
              snapped: false,
              frame: 0,
            };
            gesture = now;
            for (const point of points) addPoint(now, unitsOf(point));
            now.timer = window.setTimeout(() => snap(now), HOLD_MS);
            paintLive(now);
            if (done) finish();
            return;
          }
          if (use === 'eraser') {
            const now: Extract<Gesture, { kind: 'wipe' }> = {
              kind: 'wipe',
              fences: fencesOf(editor).map((fence) => ({
                ...fence,
                boxes: fence.ink.strokes.map(({ stroke }) => boundsOf([stroke])),
              })),
              last: points[0]!,
              changes: new Map(),
            };
            gesture = now;
            for (const point of points) wipeTo(now, point);
            if (done) finish();
            return;
          }
          {
            const box = heldBox();
            const grab = GRAB / unit;
            const first = points[0]!;
            if (
              box &&
              first[0] >= box.left - grab &&
              first[0] <= box.right + grab &&
              first[1] >= box.top - grab &&
              first[1] <= box.bottom + grab
            ) {
              gesture = { kind: 'move', from: first, by: [0, 0], box };
            } else {
              setPen({ held: NOTHING_HELD });
              gesture = { kind: 'lasso', loop: [...points] };
              showLoop(points);
            }
          }
          for (const point of points.slice(1)) more(point);
          if (done) finish();
        };

        const more = (point: Client) => {
          const now = gesture;
          if (!now) return;
          if (now.kind === 'draw') {
            if (!now.snapped) addPoint(now, unitsOf(point));
            paintLive(now);
          } else if (now.kind === 'wipe') wipeTo(now, point);
          else if (now.kind === 'lasso') {
            now.loop.push(point);
            showLoop(now.loop);
          } else {
            now.by = [point[0] - now.from[0], point[1] - now.from[1]];
            setInkPreview({ moved: [now.by[0] * unit, now.by[1] * unit] });
            showBoxSoon();
          }
        };

        const begin = () => {
          begun = true;
          if (editor.isEditable()) {
            go();
            return;
          }
          // From Lesen: Bearbeiten first – what is drawn in Lesen would not be kept. The page, drawn
          // anew, scrolled back so the words drawn on stay under the pen.
          const unlisten = editor.registerEditableListener((editable) => {
            if (!editable) return;
            unlisten();
            requestAnimationFrame(() => {
              if (!begun) return;
              const drift = topOf() - top0;
              if (Math.abs(drift) > 0.5)
                scrollerOf(root).scrollBy({ top: drift, behavior: 'instant' });
              go();
            });
          });
          edit();
        };

        /** Handed on: what the pen does from here is the drawing's, once it took the stroke. */
        const handedOn = (more: Client[], up: boolean) => {
          const start = penState().start;
          if (start?.pointerId !== id || start.key !== oldKey) {
            stop();
            return;
          }
          const points = more.map(([x, y, pressure]): InkPoint => [x, y, pressure]);
          setPen({ start: { ...start, points: [...start.points, ...points], done: up } });
          if (up) letGo();
        };
        /** The pen up before the drawing took the stroke: it takes it whole, or it is let go. */
        const letGo = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          held = false;
          penDown = false;
          window.setTimeout(() => {
            if (penState().start?.pointerId === id) setPen({ start: null });
          }, 1000);
        };

        const onMove = (move: PointerEvent) => {
          if (move.pointerId !== id) return;
          const events = move.getCoalescedEvents?.() ?? [];
          if (handed) {
            handedOn(
              (events.length > 0 ? events : [move]).map((each) => [
                each.clientX,
                each.clientY,
                each.pressure,
              ]),
              false,
            );
            return;
          }
          for (const each of events.length > 0 ? events : [move]) {
            const point: Client = [each.clientX, each.clientY, each.pressure];
            if (ready) more(point);
            else pending.push(point);
          }
          if (!begun && Math.hypot(move.clientX - down.x, move.clientY - down.y) > TAP_SLACK)
            begin();
        };

        const finish = () => {
          const now = gesture;
          gesture = null;
          if (!now) return;
          if (now.kind === 'draw') commitDraw(now);
          else if (now.kind === 'wipe') commitWipe(now);
          else if (now.kind === 'lasso') commitLasso(now.loop);
          else commitMove(now);
        };

        const onUp = (up: PointerEvent) => {
          if (up.pointerId !== id) return;
          if (!begun) {
            // Before `stop()`: it lets go of `held`, which says the click is ours to make.
            tap(up);
            if (use === 'lasso') setPen({ held: NOTHING_HELD });
            stop();
            return;
          }
          done = true;
          if (handed) {
            handedOn([], true);
            return;
          }
          // A mouse let go on a link after a stroke: no click follows it.
          if (!isPen) swallowClick();
          if (ready) finish();
          stop();
        };

        const onCancel = (cancel: PointerEvent) => {
          if (cancel.pointerId !== id) return;
          begun = false;
          if (gesture?.kind === 'draw') {
            window.clearTimeout(gesture.timer);
            cancelAnimationFrame(gesture.frame);
          }
          gesture = null;
          paint(layer.live, null);
          layer.loop.setAttribute('d', '');
          setInkPreview(null);
          stop();
        };

        function stop() {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          held = false;
          penDown = false;
          if (penState().start?.pointerId === id) setPen({ start: null });
        }

        /** A tap: the caret where it touched (Bearbeiten), a link followed. */
        const tap = (up: PointerEvent) => {
          const link = target.closest<HTMLAnchorElement>('a[href]');
          // The stylus's touch was held from the page: its click never comes, it is made here.
          if (link && held) {
            link.click();
            return;
          }
          if (!editor.isEditable()) return;
          const range = document.caretRangeFromPoint?.(up.clientX, up.clientY);
          if (!range) return;
          root.focus({ preventScroll: true });
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      };

      sheet.addEventListener('touchstart', onTouch, { passive: false });
      sheet.addEventListener('touchmove', onTouch, { passive: false });
      sheet.addEventListener('pointerdown', onDown);
      return () => {
        sheet.removeEventListener('touchstart', onTouch);
        sheet.removeEventListener('touchmove', onTouch);
        sheet.removeEventListener('pointerdown', onDown);
        offPen();
        offEditable();
        offUpdate();
        cancelAnimationFrame(boxFrame);
        layer.svg.remove();
        delete sheet.dataset.inkTool;
      };
    }

    return () => {
      unroot();
      off();
    };
  }, [editor, canEdit]);

  return null;
}

/** The click a mouse would make where a stroke ended (a link under it): not made. */
function swallowClick() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
}
