import { z } from 'zod';

/**
 * Domain model shared by API and web (BER-90).
 * Zod schemas are the single source of truth; TypeScript types are inferred from them.
 */

// ── Geometry ────────────────────────────────────────────────────────────────

const unit = z.number().min(0).max(1);

export const pointSchema = z.object({ x: unit, y: unit });
export const rectSchema = z.object({ x: unit, y: unit, w: unit, h: unit });

/**
 * How far off a slide things may lie, of the slide: an element (`elementBoxSchema`) and what a
 * comment marks – a slide zoomed out shows the room around it, worked in as on the slide.
 */
export const AROUND_SLIDE = { min: -10, max: 10, size: 20 } as const;
const around = z.number().min(AROUND_SLIDE.min).max(AROUND_SLIDE.max);
const aroundSize = z.number().min(0).max(AROUND_SLIDE.size);
/** A point on the slide or in the room around it. */
export const aroundPointSchema = z.object({ x: around, y: around });
/** A box on the slide or in the room around it. */
export const aroundRectSchema = z.object({ x: around, y: around, w: aroundSize, h: aroundSize });

// ── People ──────────────────────────────────────────────────────────────────

/** Ordered by hue; picked so every pair stays as far apart as possible. */
export const ACCENT_COLORS = ['red', 'yellow', 'green', 'cyan', 'blue', 'violet'] as const;
export const accentColorSchema = z.enum(ACCENT_COLORS);
export type AccentColor = z.infer<typeof accentColorSchema>;

/**
 * The brand's colours – the website's four, a school exercise book's, in its order, and violet
 * (the Eingang's, the user, 2026-12-22): the only ones offered and handed out (a person's colour,
 * an area's beside one's own). Cyan stays valid for what already wears it.
 */
export const BRAND_COLORS = [
  'green',
  'blue',
  'yellow',
  'red',
  'violet',
] as const satisfies readonly AccentColor[];
export type BrandColor = (typeof BRAND_COLORS)[number];

/** The brand's colours as values, to copy – as `--color-accent-*` in the web's `index.css`. */
export const BRAND_COLOR_VALUES: Readonly<Record<BrandColor, `#${string}`>> = {
  green: '#1eaa6d',
  blue: '#6595e5',
  yellow: '#ffb100',
  red: '#fc6064',
  violet: '#a259ff',
};

/** The brand colour fewest of these wear – the first of the brand's order on a tie. */
export const freeBrandColor = (taken: readonly string[]): BrandColor => {
  const count = (color: BrandColor) => taken.filter((each) => each === color).length;
  return BRAND_COLORS.reduce((best, color) => (count(color) < count(best) ? color : best));
};

/** Colours an author can show in: an accent, or grey for a deleted account – nobody picks grey. */
export const AUTHOR_COLORS = [...ACCENT_COLORS, 'deleted'] as const;
export const authorColorSchema = z.enum(AUTHOR_COLORS);
export type AuthorColor = z.infer<typeof authorColorSchema>;

/**
 * `owner`: someone with a Slider account (possibly no longer a member);
 * `deleted`: an account that was deleted – its comments stay, without name or avatar (BER-145);
 * `ai`: the AI, for comments it leaves where it noticed something on its own.
 */
export const authorTypeSchema = z.enum(['owner', 'deleted', 'ai']);

export const authorSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: authorTypeSchema,
  color: authorColorSchema,
});
export type Author = z.infer<typeof authorSchema>;

/** What the AI is called, everywhere – no workspace names it (the user, 2026-12-23). */
export const AI_NAME = 'KI';

/** The AI as the author of its own comments – grey like no person, never mentionable. */
export const AI_AUTHOR: Author = { id: 'ai', name: AI_NAME, type: 'ai', color: 'deleted' };

/** What comments and @mentions of a deleted account show instead of the name (BER-145). */
export const DELETED_ACCOUNT_NAME = 'Gelöschtes Konto';

/** An author with a Slider account: always in a colour they picked. */
export const accountAuthorSchema = authorSchema.extend({
  type: z.literal('owner'),
  color: accentColorSchema,
});
export type AccountAuthor = z.infer<typeof accountAuthorSchema>;

// ── Decks, revisions, slides ────────────────────────────────────────────────

/**
 * Where a deck came from. Only `url` still syncs; `onedrive`, `sharepoint`, `google` and
 * `nextcloud` are retired sources – their decks keep what they have and no longer pull.
 */
export const deckSourceSchema = z.enum([
  'onedrive',
  'sharepoint',
  'nextcloud',
  'google',
  'url',
  'upload',
]);
export type DeckSource = z.infer<typeof deckSourceSchema>;

/** Import pipeline steps, in order (BER-97). */
export const IMPORT_STEPS = ['received', 'parsing', 'rendering', 'comments'] as const;
export const importStepSchema = z.enum(IMPORT_STEPS);

export const importStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('queued') }),
  z.object({
    status: z.literal('running'),
    step: importStepSchema,
    progress: z.object({ done: z.number().int(), total: z.number().int() }).nullable(),
  }),
  z.object({ status: z.literal('ready') }),
  z.object({ status: z.literal('failed'), error: z.string() }),
]);
export type ImportState = z.infer<typeof importStateSchema>;

// ── Workspaces and rights (BER-129) ─────────────────────────────────────────

/**
 * Role in a workspace, strongest first. `viewer` only looks (people a deck was shared with);
 * `reviewer` views and comments; `member` also creates
 * decks, edits every deck it may open (also with the AI) and manages its own; `admin` may do everything: every deck, members, invites, renaming
 * and deleting the workspace.
 */
export const WORKSPACE_ROLES = ['admin', 'member', 'reviewer', 'viewer'] as const;
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

/** What the caller may do with a deck – worked out and checked on the server. */
export const deckPermissionsSchema = z.object({
  /** Rename, archive, delete, share (review links), new versions, sync, delete any comment. */
  canManage: z.boolean(),
  /**
   * Edit the slides – by hand in the editor and by asking the AI. Members and admins, on every
   * deck they may open; a template only who manages it.
   */
  canEdit: z.boolean(),
  /** Write comments and replies, resolve threads. */
  canComment: z.boolean(),
});
export type DeckPermissions = z.infer<typeof deckPermissionsSchema>;

/**
 * Who drew a slide's picture: Office's PDF (old rows), the SVG preview, the PDF it came as,
 * or the server Chrome (`eigen`: the file's own renderer, as Prüfen composes the slide).
 */
export const slideRendererSchema = z.enum(['office', 'svg', 'pdf', 'eigen']);
export type SlideRenderer = z.infer<typeof slideRendererSchema>;

/**
 * A PowerPoint drawing guide ("Führungslinie"): a horizontal line at `position` = y, or a
 * vertical one at `position` = x, normalised to the slide. From the presentation, its slide
 * master or the slide's layout.
 */
export const guideSchema = z.object({
  orientation: z.enum(['horizontal', 'vertical']),
  position: unit,
});
export type Guide = z.infer<typeof guideSchema>;

/** What a placeholder of a layout holds: a title, subtitle or text to type, or a picture. */
export const templatePlaceholderKindSchema = z.enum(['title', 'subtitle', 'outline', 'picture']);

/** Guides a template may have. */
export const TEMPLATE_MAX_GUIDES = 40;
/** Named layouts and marked placeholders a template may have (each a map by id). */
export const TEMPLATE_MAX_ENTRIES = 10_000;

/** A map by page or element id, bounded: it is stored with the deck and sent with it. */
const templateMap = <T extends z.ZodType>(value: T) =>
  z
    .record(z.string().max(200), value)
    .refine((map) => Object.keys(map).length <= TEMPLATE_MAX_ENTRIES, {
      message: `At most ${TEMPLATE_MAX_ENTRIES} entries`,
    });

/** Columns or rows a layout grid may have. */
export const LAYOUT_GRID_MAX_TRACKS = 24;

/**
 * One direction of a layout grid („Layout-Ansicht“, as in Figma): `count` columns (or rows) of
 * equal size, `gutter` between them and `margin` before the first and after the last – both in
 * cm. `count` 0: none that way.
 */
export const layoutGridAxisSchema = z.object({
  count: z.number().int().min(0).max(LAYOUT_GRID_MAX_TRACKS),
  gutter: z.number().min(0).max(100),
  margin: z.number().min(0).max(100),
});

/** A template's layout grid: its columns and its rows. */
export const layoutGridSchema = z.object({
  columns: layoutGridAxisSchema,
  rows: layoutGridAxisSchema,
});

/** Colours a template may set. */
export const PALETTE_MAX_COLORS = 24;

/** A colour as `#rrggbb` – what the colour pickers take. */
export const paletteHexSchema = z.string().regex(/^#[0-9a-f]{6}$/i, 'Farbe als #rrggbb.');

/** One of a template's colours: its value and, if given, what it is for („Primär“, „Text“). */
export const templateColorSchema = z.object({
  color: paletteHexSchema,
  name: z.string().max(60),
});
export type TemplateColor = z.infer<typeof templateColorSchema>;

export const templateColorsSchema = z.array(templateColorSchema).max(PALETTE_MAX_COLORS);

/**
 * A template being designed in the editor (`decks.template`): each slide is a layout. What the
 * file cannot say yet – the layouts’ names and guides (by page id), which elements are
 * placeholders (by element id) – until it is saved to the library as a template (`masterId`).
 */
export const deckTemplateSchema = z.object({
  layoutNames: templateMap(z.string().max(100)),
  placeholders: templateMap(templatePlaceholderKindSchema),
  /**
   * The guides of the layouts without their own in `layoutGuides`:
   * templates from before each layout had its own shared these; once one layout's guides change,
   * every layout has its own and this is empty.
   */
  guides: z.array(guideSchema).max(TEMPLATE_MAX_GUIDES),
  /** Each layout's own guides, by page id; missing in templates from before. */
  layoutGuides: templateMap(z.array(guideSchema).max(TEMPLATE_MAX_GUIDES)).optional(),
  /**
   * The layout grid of the layouts without their own in `layoutGrids`;
   * missing in templates begun before there was one.
   */
  grid: layoutGridSchema.optional(),
  /** Each layout's own grid, by page id – a slide made from it starts with it. */
  layoutGrids: templateMap(layoutGridSchema).optional(),
  /** Its colours – the only ones decks made from it offer; missing in templates from before. */
  colors: templateColorsSchema.optional(),
  /** The template in the library it was saved as; `null` = not yet. */
  masterId: z.string().nullable(),
  /** When it was last saved to the library. */
  savedAt: z.iso.datetime().nullable(),
});
export type DeckTemplate = z.infer<typeof deckTemplateSchema>;

/** A shape found in the deck's file, used to attach anchors to objects (BER-93, BER-98). */
export const shapeSchema = z.object({
  /** `p:cNvPr/@id` – stable within a slide. */
  id: z.string(),
  name: z.string(),
  /** Where it lies – before it is turned and tilted, around the box's centre. */
  bbox: rectSchema,
  text: z.string(),
  /** Turned clockwise by this many degrees as seen (ODP elements). */
  rotation: z.number().optional(),
  /** Tilted in depth, degrees: its top away (`x`), its right side away (`y`) (ODP elements). */
  tilt: z.object({ x: z.number(), y: z.number() }).optional(),
});
export type Shape = z.infer<typeof shapeSchema>;

/**
 * How a slide comes in when presenting – the few transitions Impress and PowerPoint play
 * alike, and `morph`: Slider's own (elements of the slide before glide to their place on this
 * one), in the file a crossfade, which is what Impress and PowerPoint play.
 */
export const slideTransitionSchema = z.enum([
  'none',
  'fade',
  'fadeBlack',
  'push',
  'cover',
  'wipe',
  'dissolve',
  'zoom',
  'morph',
]);
export type SlideTransition = z.infer<typeof slideTransitionSchema>;

// ── Comments ────────────────────────────────────────────────────────────────

/**
 * Ties an anchor to a PowerPoint shape so it follows the shape across revisions (BER-111).
 * `offset`: the point (a box's centre) relative to the shape's bounds. `size`: a box's size
 * relative to them, so it also grows and shrinks with the shape – boxes without it (older ones)
 * only move along. `name` and `bbox`: the shape as it was when bound, so a shape that merely
 * inherited the id (producers like Google Slides renumber them) is not mistaken for it; older
 * references without them trust the id alone.
 */
export const shapeRefSchema = z.object({
  shapeId: z.string(),
  offset: pointSchema,
  size: z.object({ w: z.number().positive(), h: z.number().positive() }).optional(),
  name: z.string().optional(),
  bbox: rectSchema.optional(),
});

/** A box a comment marks: an area, bound to a PowerPoint shape or free. */
export const anchorBoxSchema = z.object({
  rect: aroundRectSchema,
  shapeRef: shapeRefSchema.nullable(),
});

/** How many boxes one comment may mark at most (its own and `more`). */
export const MAX_ANCHOR_BOXES = 50;

export const anchorSchema = z.discriminatedUnion('type', [
  /** Comment about the slide as a whole. */
  z.object({ type: z.literal('slide') }),
  z.object({
    type: z.literal('point'),
    point: aroundPointSchema,
    shapeRef: shapeRefSchema.nullable(),
  }),
  z.object({
    type: z.literal('rect'),
    rect: aroundRectSchema,
    shapeRef: shapeRefSchema.nullable(),
    /**
     * Further boxes the same comment is about (several boxes picked with ⇧/⌘ in box mode): one
     * comment, n boxes. `rect`/`shapeRef` stay the first one – badge, line and composer go there.
     */
    more: z
      .array(anchorBoxSchema)
      .max(MAX_ANCHOR_BOXES - 1)
      .optional(),
  }),
  /** "A slide is missing here" – sits between two slides (BER-103). */
  z.object({
    type: z.literal('gap'),
    afterSlideId: z.string().nullable(),
    beforeSlideId: z.string().nullable(),
  }),
]);
export type Anchor = z.infer<typeof anchorSchema>;

/**
 * Drawn strokes: freehand, arrow and marker follow their points; `rect` and `ellipse` are shapes
 * spanned by their first and last point (two opposite corners of the bounding box).
 */
export const PATH_STROKE_TOOLS = ['pen', 'arrow', 'highlighter', 'rect', 'ellipse'] as const;
export const pathStrokeSchema = z.object({
  tool: z.enum(PATH_STROKE_TOOLS),
  color: accentColorSchema,
  points: z.array(aroundPointSchema).min(2).max(2000),
});

/** Relative font size of on-slide text: a fraction of the slide height. */
export const TEXT_FONT_SIZE = { min: 0.01, max: 0.2 } as const;
export const MAX_TEXT_ANNOTATION_LENGTH = 2000;
/**
 * Text written directly on the slide ("Text auf Folie") – or beside it. The box is normalised to
 * the slide (`x`/`y` top-left, `w`/`h` size); `fontSize` is relative to the slide height, so the text keeps
 * its proportions at every slide size. A sticker sent without a comment of its own carries the
 * same text as its body – so it counts, is listed and goes to the AI like any comment.
 */
export const textStrokeSchema = z.object({
  tool: z.literal('text'),
  color: accentColorSchema,
  x: around,
  y: around,
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
  text: z.string().trim().min(1).max(MAX_TEXT_ANNOTATION_LENGTH),
  fontSize: z.number().min(TEXT_FONT_SIZE.min).max(TEXT_FONT_SIZE.max),
});

/** Everything drawn or written on a slide as part of a comment (BER-99). */
export const strokeSchema = z.union([pathStrokeSchema, textStrokeSchema]);
export type Stroke = z.infer<typeof strokeSchema>;

export const commentStatusSchema = z.enum(['open', 'done']);
export type CommentStatus = z.infer<typeof commentStatusSchema>;

/**
 * `gslides`: imported from Google Slides through Drive's comment API (BER-157) – retired, only on
 * old comments: never imported again, never editable.
 */
export const commentSourceSchema = z.enum(['app', 'gslides']);
export type CommentSource = z.infer<typeof commentSourceSchema>;

// ── Voice and video (BER-116) ───────────────────────────────────────────────

export const MEDIA_KINDS = ['audio', 'video'] as const;
export const mediaKindSchema = z.enum(MEDIA_KINDS);
export type MediaKind = z.infer<typeof mediaKindSchema>;

/** Bars of the audio waveform stored with a recording (0–1, drawn as the player's scrubber). */
export const MAX_MEDIA_PEAKS = 64;

/**
 * A recording's transcript, made on the server after the upload (the workspace's key for speech
 * to text, else the server's own Whisper): `none` where neither was there.
 */
export const TRANSCRIPT_STATUSES = ['none', 'pending', 'done', 'failed'] as const;
export const transcriptStatusSchema = z.enum(TRANSCRIPT_STATUSES);
export type TranscriptStatus = z.infer<typeof transcriptStatusSchema>;

/**
 * How someone reacts to a comment: thumbs up, thumbs down or „egal“ (`neutral`). One reaction
 * per person and comment; reacting again changes it.
 */
export const COMMENT_REACTIONS = ['up', 'down', 'neutral'] as const;
export const commentReactionKindSchema = z.enum(COMMENT_REACTIONS);
export type CommentReactionKind = z.infer<typeof commentReactionKindSchema>;

/**
 * Who is making a request: always a signed-in account, there are no guests (BER-129 – `owner` is
 * historical).
 */
export const viewerSchema = z.object({ kind: z.literal('owner'), author: accountAuthorSchema });
export type Viewer = z.infer<typeof viewerSchema>;
