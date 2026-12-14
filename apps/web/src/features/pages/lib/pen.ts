import { useSyncExternalStore } from 'react';
import { readString, writeString } from '@/lib/storage';
import type { InkColor, InkPoint, InkTool } from './ink';

/*
 * The pen in hand, the same for every page (as Apple's tool picker; the palette in the row under
 * the title, `InkPalette`): the tool, each tool's colour and size, how the eraser wipes, and what the lasso
 * holds. Kept for the tab. „Ansehen“ (`view`, as a page first opens) only reads – nothing typable, the
 * page as one who may only read gets it; „Schreiben“ (`select`) is the mouse's text tool: the
 * caret, typing, picking blocks. The Pencil draws with the pen in either (from „Ansehen“ it takes
 * „Schreiben“ first, `PenCatcher`); every other tool is a drawing tool on a typable page.
 */

/** A drawing on the page, as its view knows it (`registerInk`). */
export type InkKey = string;

export type PenTool = 'view' | 'select' | InkTool | 'eraser' | 'lasso';
export type EraserMode = 'stroke' | 'point';
/** The tools in the palette's order – Tab steps through them (`tabStep`). */
export const PEN_TOOLS: readonly PenTool[] = ['view', 'select', 'pen', 'marker', 'eraser', 'lasso'];

export interface PenState {
  tool: PenTool;
  eraser: EraserMode;
  pen: { color: InkColor; size: number };
  marker: { color: InkColor; size: number };
  /** What the lasso holds: each drawing's strokes (their keys, `InkEntry.key`). */
  held: ReadonlyMap<InkKey, ReadonlySet<string>>;
  /** The Pencil's stroke under way; one begun on a drawing with room of its own is for it to take. */
  start: PenStart | null;
}

/**
 * The Pencil down on the page (`PenCatcher`) – a pinch waits, the others' changes wait. Begun
 * on a drawing with room of its own, the stroke goes on in it: `key` is that drawing, the
 * points so far on the screen (client px), and whether the pen is already up.
 */
export interface PenStart {
  key: InkKey | null;
  pointerId: number;
  points: InkPoint[];
  done: boolean;
}

/** Three sizes a tool comes in, in the drawing's units (it is 1000 wide). */
export const SIZES: Record<InkTool, readonly [number, number, number]> = {
  pen: [3, 5, 9],
  marker: [14, 24, 36],
};

export const NOTHING_HELD: ReadonlyMap<InkKey, ReadonlySet<string>> = new Map();

let state: PenState = {
  tool: 'view',
  eraser: 'stroke',
  pen: { color: 'text', size: SIZES.pen[1] },
  marker: { color: 'yellow', size: SIZES.marker[1] },
  held: NOTHING_HELD,
  start: null,
};
const listeners = new Set<() => void>();
/** The tool in hand before this one – what the Pencil's double tap goes back to. */
let before: PenTool = 'view';

export const penState = () => state;

/** Strokes, the eraser or the lasso under way in a drawing (`InkBlock`'s own pen). */
let drawing = 0;

/**
 * The pen busy on the page – begun outside (`start`, `PenCatcher`) or in a drawing (`holdPen`): the
 * others' changes wait (`PageSync`), read anew every block would get a new key and lose it.
 */
export const penBusy = () => drawing > 0 || state.start !== null;

/** The pen down in a drawing: busy until the returned let-go is called (once), then told. */
export function holdPen(): () => void {
  drawing += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    drawing -= 1;
    for (const listener of listeners) listener();
  };
}

export function setPen(change: Partial<PenState> | ((now: PenState) => Partial<PenState>)) {
  const patch = typeof change === 'function' ? change(state) : change;
  const next = { ...state, ...patch };
  // Another tool: the lasso lets go.
  if (next.tool !== state.tool && !('held' in patch)) next.held = NOTHING_HELD;
  if (
    Object.keys(next).every((key) => next[key as keyof PenState] === state[key as keyof PenState])
  )
    return;
  if (next.tool !== state.tool) before = state.tool;
  state = next;
  for (const listener of listeners) listener();
}

/**
 * The tool each page was left with (by its file, a Startseite by its place), for the tab: opened again, it is in hand again –
 * one page read in „Ansehen“, another written in, a third drawn on. The last ones only.
 */
const PAGE_TOOLS_KEY = 'slider.pageTools';
const PAGE_TOOLS_KEPT = 200;
let pageTools: Map<string, PenTool> | null = null;

function keptPageTools(): Map<string, PenTool> {
  if (pageTools) return pageTools;
  pageTools = new Map();
  try {
    const raw: unknown = JSON.parse(readString(PAGE_TOOLS_KEY, 'session') ?? '[]');
    if (Array.isArray(raw))
      for (const entry of raw)
        if (
          Array.isArray(entry) &&
          typeof entry[0] === 'string' &&
          PEN_TOOLS.includes(entry[1] as PenTool)
        )
          pageTools.set(entry[0], entry[1] as PenTool);
  } catch {
    // Unreadable: nothing kept.
  }
  return pageTools;
}

/** The tool the page was left with in this tab, if it was opened here before. */
export const pageTool = (page: string): PenTool | undefined => keptPageTools().get(page);

/** Keeps the tool in hand as the page's. */
export function keepPageTool(page: string, tool: PenTool) {
  const tools = keptPageTools();
  if (tools.get(page) === tool) return;
  tools.delete(page);
  tools.set(page, tool);
  for (const oldest of tools.keys()) {
    if (tools.size <= PAGE_TOOLS_KEPT) break;
    tools.delete(oldest);
  }
  writeString(PAGE_TOOLS_KEY, JSON.stringify([...tools]), 'session');
}

/** Told whenever the pen changes (outside React). */
export const subscribePen = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const usePen = (): PenState => useSyncExternalStore(subscribePen, penState, penState);

/** The tool that lays ink down – the pen unless the marker is in hand. */
export const inkToolOf = (tool: PenTool): InkTool => (tool === 'marker' ? 'marker' : 'pen');

/**
 * What a pointer does with the tool in hand: the Pencil always draws (the pen while „Ansehen“ or
 * „Schreiben“ is the mouse's), a mouse draws only with a drawing tool, a finger never (it scrolls).
 */
export function toolFor(pointerType: string, tool: PenTool = state.tool): PenTool | null {
  if (pointerType === 'touch') return null;
  if (tool === 'view' || tool === 'select') return pointerType === 'pen' ? 'pen' : null;
  return tool;
}

/** The stroke begun outside, taken by the drawing it was meant for (once). */
export function claimPenStart(key: InkKey): PenStart | null {
  const start = state.start;
  if (!start || start.key !== key) return null;
  setPen({ start: null });
  return { ...start, points: [...start.points] };
}

/**
 * The Pencil's double tap, as the iPad is set to answer it (the installed app sends it,
 * `sliderpenciltap`): `eraser` – the eraser, or back from it to the tool before; `previous` – the
 * tool before. Anything else the iPad offers (a palette) has none here.
 */
export function pencilTap(action: string) {
  if (action === 'eraser')
    setPen({
      tool: state.tool === 'eraser' ? (before === 'eraser' ? 'view' : before) : 'eraser',
    });
  else if (action === 'previous') setPen({ tool: before });
}

if (typeof window !== 'undefined')
  window.addEventListener('sliderpenciltap', (event) => {
    const action = (event as CustomEvent<{ action?: string }>).detail?.action;
    if (action) pencilTap(action);
  });
