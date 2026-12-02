import { z } from 'zod';
import { MAX_CHAT_MESSAGE, type CloudChatEvent } from './cloud-chat';

/*
 * The AI's surface (prototype, Cloud's tab under the AI's name): no chat – one surface the AI
 * arranges for what one is doing now. A request changes the surface where it stands (blocks put
 * on, changed, taken off); what is to be read stands on it as a text block; a block picked first
 * is what a follow-up is about. The surface lives in the browser (kept per workspace) and goes
 * along with each request, as the chats bring their talk so far.
 */

/** Of twelve columns: a third, half, two thirds, all. */
export const SURFACE_WIDTHS = [4, 6, 8, 12] as const;
export type SurfaceWidth = (typeof SURFACE_WIDTHS)[number];

/** „Zuletzt“'s widgets that stand on the surface as they are (`todos`: one's own). */
export const SURFACE_WIDGETS = [
  'todos',
  'events',
  'unread',
  'decks',
  'agents',
  'continue',
  'since',
] as const;
export type SurfaceWidget = (typeof SURFACE_WIDGETS)[number];

export const SURFACE_LINK_KINDS = ['file', 'folder', 'presentation', 'area'] as const;
export type SurfaceLinkKind = (typeof SURFACE_LINK_KINDS)[number];

export const MAX_SURFACE_BLOCKS = 16;
export const MAX_SURFACE_TEXT = 6000;
export const MAX_SURFACE_TITLE = 80;

const id = z.string().trim().min(1).max(100);
const base = {
  /** Kept while the block stays – a block changed keeps its id. */
  id: z.string().trim().min(1).max(40),
  w: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(12)]),
  /** Its heading; none: the kind's own („Aufgaben“, „Termine“ …). */
  title: z.string().trim().max(MAX_SURFACE_TITLE).optional(),
};

export const surfaceBlockSchema = z.discriminatedUnion('kind', [
  /** What is to be read: Markdown (headings, lists, bold, links). */
  z.object({ ...base, kind: z.literal('text'), markdown: z.string().max(MAX_SURFACE_TEXT) }),
  /**
   * To-dos, live: an area's (`areaId`), of one of its projects (`projectId`; `null`: its
   * „Standard“) – without an area one's own.
   */
  z.object({
    ...base,
    kind: z.literal('todos'),
    areaId: id.nullish(),
    projectId: id.nullish(),
  }),
  /** Things to open: files, folders, presentations, areas – by their ids, with a line each. */
  z.object({
    ...base,
    kind: z.literal('links'),
    items: z
      .array(
        z.object({
          kind: z.enum(SURFACE_LINK_KINDS),
          id,
          label: z.string().trim().min(1).max(200),
          note: z.string().trim().max(200).optional(),
        }),
      )
      .max(20),
  }),
  /** A widget of „Zuletzt“ as it is. */
  z.object({ ...base, kind: z.literal('widget'), widget: z.enum(SURFACE_WIDGETS) }),
]);
export type SurfaceBlock = z.infer<typeof surfaceBlockSchema>;

export const surfaceSchema = z.object({
  title: z.string().trim().max(MAX_SURFACE_TITLE),
  blocks: z.array(surfaceBlockSchema).max(MAX_SURFACE_BLOCKS),
});
export type Surface = z.infer<typeof surfaceSchema>;

export const surfaceInputSchema = z.object({
  text: z.string().trim().min(1).max(MAX_CHAT_MESSAGE),
  /** The surface as it stands. */
  surface: surfaceSchema,
  /** The block picked: the request is about it. */
  focus: z.string().trim().min(1).max(40).nullish(),
});
export type SurfaceInput = z.input<typeof surfaceInputSchema>;

/** The answer's stream: as Cloud's chat's, and `surface` – the surface as it is to stand now. */
export type SurfaceEvent = CloudChatEvent | { type: 'surface'; surface: Surface };
