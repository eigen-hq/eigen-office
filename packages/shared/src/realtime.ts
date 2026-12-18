import { z } from 'zod';
import type { SlideOperation } from './editing';
import { aroundPointSchema, type Author } from './model';

/**
 * Realtime in the viewer (BER-104): who is in a deck right now, on which slide, where their
 * pointer is, which comment they have open – and a nudge when comments changed. Server → client over SSE
 * (`GET /decks/:deckId/live`), client → server as small posts (`POST /live/:connectionId`).
 */

const liveId = z.string().min(1).max(200);

/**
 * Pointer position over a slide, normalised to its box (like comment anchors) – every viewer
 * lays the deck out for its own window, so plain pixels would land elsewhere. Off the slides the
 * cursor is hidden.
 */
export const liveCursorSchema = z.object({ slideId: liveId, point: aroundPointSchema });

// ── Typing together (`@slider/shared/live-text`) ────────────────────────────

/** Largest update one post may carry (base64): a long paste of the most text an element holds. */
export const MAX_LIVE_TEXT_UPDATE = 512 * 1024;

const base64 = z
  .string()
  .max(MAX_LIVE_TEXT_UPDATE)
  .regex(/^[A-Za-z0-9+/]*={0,2}$/);

/**
 * Where someone's caret is in the text they type in: Y relative positions (base64), which stay
 * on their character whatever is typed around it.
 */
export const liveTextCaretSchema = z.object({
  elementId: z.string().min(1).max(100),
  anchor: base64.max(1000),
  head: base64.max(1000),
});

/** Where an element someone drags is right now (shares of the slide, degrees) – no step yet. */
export const liveDragSchema = z.object({
  elementId: z.string().min(1).max(100),
  x: z.number().min(-10).max(10),
  y: z.number().min(-10).max(10),
  w: z.number().min(0).max(20),
  h: z.number().min(0).max(20),
  rotation: z.number().min(-720).max(720),
  /** A table's line dragged: its columns' or rows' shares as they are now. */
  columns: z.array(z.number().min(0).max(1)).max(256).optional(),
  rows: z.array(z.number().min(0).max(1)).max(256).optional(),
});

/** What a viewer reports about itself. */
export const livePresenceInputSchema = z.object({
  activeSlideId: liveId.nullable(),
  /** `null`: the pointer is not over a slide. */
  cursor: liveCursorSchema.nullable(),
  /** The comment thread they have selected (expanded card or thread panel). */
  focusedThreadId: liveId.nullable(),
  /** Their caret in the text they type in; `null` (or left out): they type in none. */
  textCaret: liveTextCaretSchema.nullable().default(null),
  /** The element they have picked in Bearbeiten; `null` (or left out): none. */
  picked: z.string().min(1).max(100).nullable().default(null),
  /** The element they drag, resize or turn, where it is now; `null` (or left out): none. */
  drag: liveDragSchema.nullable().default(null),
});
export type LivePresenceInput = z.infer<typeof livePresenceInputSchema>;

/** One open viewer (a browser tab) – the same person may be here twice. */
export interface LivePeer extends LivePresenceInput {
  /** Public id of the connection – not the secret key its own `hello` carries. */
  connectionId: string;
  author: Author;
}

export type LiveEvent =
  /**
   * First event of a stream: your connection's secret key (for posting presence and goodbye; the
   * others know you by a different, public id) and who is here.
   */
  | { type: 'hello'; connectionId: string; peers: LivePeer[] }
  /** Someone joined, moved, switched slides or opened a comment. */
  | { type: 'peer'; peer: LivePeer }
  | { type: 'leave'; connectionId: string }
  /** Comments of the deck changed (new, edited, resolved, deleted) – refetch them. */
  | { type: 'comments' }
  /**
   * The deck was edited in Slider (BER-180): its slides and edit state changed – refetch them. A
   * new step brings what it did (`step`): the editors there show it at once, before the refetch.
   */
  | { type: 'slides'; step?: LiveStep }
  /** An AI proposal of the deck started, finished or was taken (BER-183) – refetch them. */
  | { type: 'proposals' }
  /** A deck being built from the prompt on Folie 1 moved on (outline, a slide, done) – refetch it. */
  | { type: 'creation' }
  /** Someone typed in a text others type in too: a Y update of its shared text. */
  | { type: 'text'; elementId: string; update: string };

/** A new step as the editors see it at once: its number, its operations, whose edit it was. */
export interface LiveStep {
  seq: number;
  operations: SlideOperation[];
  /** The editor's own id for the edit (`clientEditId`) – its own tab knows it; `null`: the AI's. */
  clientEditId: string | null;
}
