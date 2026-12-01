import type { Guide, Rect, SlideTransition } from '@slider/shared';

/*
 * A deck file as the import reads it – an ODP's slides or a PDF's pages (`odp-deck.ts`,
 * `pdf-deck.ts`), with what slide matching compares (BER-108, `sync/matching.ts`).
 * All geometry is normalised to the slide size (0–1).
 */

export interface ParsedPresentation {
  /** Slide size in EMU. */
  size: { cx: number; cy: number };
  /** Slides in presentation order, including hidden ones. */
  slides: ParsedSlide[];
  /**
   * Who last saved the file, else who created it (its document properties); `null` if neither is set.
   * Usually the colleague who sent it – they need no Slider account to be shown.
   */
  author: string | null;
}

export interface ParsedSlide {
  /** A stable slide id from the file where it has one; 0 for an ODP's slide, a PDF's page. */
  sldId: number;
  /** 0-based position in the deck. */
  index: number;
  /** Where it is in the file; an ODP's slides and a PDF's pages are under `PAGE_PATH`. */
  path: string;
  /** Hidden when presenting. */
  hidden: boolean;
  /** Text of the title / ctrTitle placeholder, if any. */
  title: string | null;
  layoutName: string | null;
  /** Normalised full text (lower-case, collapsed whitespace) hashed with FNV-1a, hex. */
  textHash: string;
  /**
   * SHA-256 (hex) of what the SVG preview cannot see: geometry, fills, crops, media bytes and
   * the parts behind charts, SmartArt and OLE objects. Producer-neutral (no ids, positions or
   * relationship ids), so an unchanged slide keeps it across saves.
   */
  contentHash: string;
  /** A random id per created slide where the file writes one; `null` if not written. */
  creationId: number | null;
  shapes: ParsedShape[];
  /** Shape groups (flattened in `shapes`) with the union box of their children. */
  groups: { id: string; bbox: Rect }[];
  /** Solid background colour as `#rrggbb`, if one is set on slide, layout or master. */
  background: string | null;
  /** Drawing guides shown on the slide. */
  guides: Guide[];
  /** How it comes in when presenting (ODP slides); `null`: one Slider does not play. */
  transition?: SlideTransition | null;
}

export type ParsedShapeKind = 'text' | 'picture' | 'table' | 'connector' | 'other';

export interface ParsedShape {
  /** The element's id in the file, as string. */
  id: string;
  name: string;
  kind: ParsedShapeKind;
  /** Bounding box, normalised, after applying group transforms and placeholder inheritance. */
  bbox: Rect;
  /** Plain text, paragraphs joined with `\n`. */
  text: string;
  /** Rich text for rendering; empty for non-text shapes. */
  paragraphs: ParsedParagraph[];
  /** Zip path of the embedded image for pictures (e.g. `Pictures/image1.png`). */
  imagePath: string | null;
  /** Solid fill as `#rrggbb`, if any. */
  fill: string | null;
  /** Placeholder type (`title`, `body`, `ctrTitle`, …), if this is a placeholder. */
  placeholder: string | null;
  /** Tables only: cell texts row by row (`text` holds the same, tab/newline separated). */
  tableRows?: string[][];
  /** Turned clockwise by this many degrees around the box's centre (ODP elements). */
  rotation?: number;
  /** Tilted in depth, degrees (ODP elements, `setTilt`). */
  tilt?: { x: number; y: number };
}

export interface ParsedParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  runs: ParsedRun[];
}

export interface ParsedRun {
  text: string;
  /** Font size in points, if specified on the run or inherited from the placeholder. */
  sizePt: number | null;
  bold: boolean;
  italic: boolean;
  /** `#rrggbb`, if specified. */
  color: string | null;
  /**
   * Set for fields whose text is rewritten on every save (slide number, date). Their text is
   * shown, but kept out of `ParsedShape.text` and `textHash`, so it does not mark slides as
   * changed.
   */
  volatileField?: string;
}

/**
 * The most slides a deck may have, hidden ones included. Checked on the slide list, before any
 * slide is parsed: a bigger deck is refused as a whole (`too_many_slides`).
 */
export const MAX_SLIDES = 1024;

/** Thrown for encrypted (password protected), corrupt, unreadable or oversized deck files. */
export class DeckFileError extends Error {
  constructor(
    readonly code: 'encrypted' | 'corrupt' | 'not_a_deck' | 'too_many_slides',
    message: string,
  ) {
    super(message);
    this.name = 'DeckFileError';
  }
}

/** A deck file opened for the import: its slides, and an SVG preview of each. */
export interface DeckDocument {
  presentation: ParsedPresentation;
  renderSlideSvg(slide: ParsedSlide): Promise<string>;
}

/** Opens a deck file (`openDeckFile`); injected where tests read made-up files. */
export type OpenDeck = (bytes: Uint8Array) => Promise<DeckDocument>;

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Lower-cases and collapses whitespace so cosmetic edits do not change a slide's text hash. */
export function normaliseText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * FNV-1a (32 bit) over the UTF-8 bytes of `text`, as 8 hex digits. Not cryptographic – it only
 * needs to be stable and cheap, and it runs unchanged in Node and the browser.
 */
export function fnv1a32(text: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export const textHash = (text: string): string => fnv1a32(normaliseText(text));
