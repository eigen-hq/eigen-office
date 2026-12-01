import { z } from 'zod';

/*
 * Embedded objects of a slide (`draw:object`, `draw:object-ole`, `dr3d:scene` – the plan's E6) as
 * the browser draws them (`ElementPaint.object`): a chart from its own data and styles, the file's
 * replacement picture of it, a formula as MathML, else a neutral placeholder. The object itself
 * stays in the file as it is; this is only what is drawn.
 */

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/);

/** A chart's text: its size in pt, colour, family (a file's font name) and weight. */
export const chartTextStyleSchema = z.object({
  size: z.number().positive().max(400),
  color: colorSchema,
  family: z.string().max(100).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
});
export type ChartTextStyle = z.infer<typeof chartTextStyleSchema>;

/** An area and its line: `null` for none; widths in pt, opacities 0–1 (1 when left out). */
export const chartLookSchema = z.object({
  fill: colorSchema.nullable(),
  stroke: colorSchema.nullable(),
  strokeWidth: z.number().nonnegative().max(100),
  fillOpacity: z.number().min(0).max(1).optional(),
  strokeOpacity: z.number().min(0).max(1).optional(),
});
export type ChartLook = z.infer<typeof chartLookSchema>;

/** A box in the chart's own points, from its top left (`svg:x`, `-y`, `-width`, `-height`). */
const chartRectSchema = z.object({
  x: z.number().min(-1e5).max(1e5),
  y: z.number().min(-1e5).max(1e5),
  w: z.number().nonnegative().max(1e5),
  h: z.number().nonnegative().max(1e5),
});
export type ChartRect = z.infer<typeof chartRectSchema>;

const chartPointSchema = z.object({
  x: z.number().min(-1e5).max(1e5),
  y: z.number().min(-1e5).max(1e5),
});

/** A title, subtitle or axis title: its text, look and – where the file placed it – its top left. */
export const chartTitleSchema = z.object({
  text: z.string().max(500),
  style: chartTextStyleSchema,
  at: chartPointSchema.optional(),
});
export type ChartTitle = z.infer<typeof chartTitleSchema>;

/** What a data label shows (`chart:data-label-number`, `chart:data-label-text`). */
export const chartLabelSchema = z.object({
  value: z.boolean(),
  percent: z.boolean(),
  category: z.boolean(),
});
export type ChartLabel = z.infer<typeof chartLabelSchema>;

export const chartMarkerSchema = z.object({
  shape: z.enum(['square', 'diamond', 'circle', 'triangle-up', 'triangle-down', 'star', 'x']),
  size: z.number().positive().max(100),
});
export type ChartMarker = z.infer<typeof chartMarkerSchema>;

const MAX_POINTS = 1000;
const valuesSchema = z.array(z.number().finite().nullable()).max(MAX_POINTS);

export const chartSeriesSchema = z.object({
  name: z.string().max(200),
  /** Its own kind (a bar series in a line chart and so on); the chart's when the same. */
  kind: z.enum(['bar', 'line', 'area', 'scatter']).optional(),
  values: valuesSchema,
  /** A scatter series' x values (`chart:domain`); left out: 1, 2, 3, … */
  x: valuesSchema.optional(),
  look: chartLookSchema,
  marker: chartMarkerSchema.optional(),
  label: chartLabelSchema.optional(),
  labelStyle: chartTextStyleSchema.optional(),
  /** On the secondary y axis. */
  secondary: z.boolean().optional(),
  /** Points of their own look or label (`chart:data-point`), by index; `null`: the series'. */
  points: z
    .array(
      z.object({ look: chartLookSchema.optional(), label: chartLabelSchema.optional() }).nullable(),
    )
    .max(MAX_POINTS)
    .optional(),
});
export type ChartSeries = z.infer<typeof chartSeriesSchema>;

export const chartAxisSchema = z.object({
  /** Its labels shown (`chart:display-label`). */
  labels: z.boolean(),
  style: chartTextStyleSchema,
  /** Its line (`null`: none). */
  line: z.object({ color: colorSchema, width: z.number().nonnegative().max(20) }).nullable(),
  grid: z
    .object({
      color: colorSchema,
      width: z.number().nonnegative().max(20),
      opacity: z.number().min(0).max(1).optional(),
    })
    .optional(),
  minorGrid: z
    .object({
      color: colorSchema,
      width: z.number().nonnegative().max(20),
      opacity: z.number().min(0).max(1).optional(),
    })
    .optional(),
  title: chartTitleSchema.optional(),
  /** Its scale where the file sets it; else worked out from the values. */
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  step: z.number().positive().finite().optional(),
  /** Minor intervals per major one (`chart:interval-minor-divisor`). */
  minorDivisor: z.number().int().min(1).max(100).optional(),
  logarithmic: z.boolean().optional(),
  reverse: z.boolean().optional(),
});
export type ChartAxis = z.infer<typeof chartAxisSchema>;

/** A chart (`chart:chart` in its object's `content.xml`) with the data of its own table. */
export const chartSchema = z.object({
  kind: z.enum(['bar', 'line', 'area', 'pie', 'scatter']),
  /** Its own size in pt, stretched over the frame as Impress does. */
  width: z.number().positive().max(1e5),
  height: z.number().positive().max(1e5),
  /** Bars along the x direction (`chart:vertical`). */
  horizontal: z.boolean().optional(),
  grouping: z.enum(['standard', 'stacked', 'percent']),
  /** A ring (`chart:ring`): its hole's share of the radius. */
  hole: z.number().min(0).max(0.95).optional(),
  /** Lines and areas through their points as curves (`chart:interpolation`). */
  smooth: z.boolean().optional(),
  /** Bars' gap as a share of their width (`chart:gap-width`), overlap of a group's bars. */
  gap: z.number().min(0).max(6).optional(),
  overlap: z.number().min(-1).max(1).optional(),
  background: chartLookSchema.optional(),
  wall: chartLookSchema.optional(),
  /** Where the axes lie (`chart:coordinate-region`, else the plot area): the file's layout. */
  plot: chartRectSchema.optional(),
  /** The plot area with its axis labels (`chart:plot-area`), when no coordinate region is given. */
  plotArea: chartRectSchema.optional(),
  title: chartTitleSchema.optional(),
  subtitle: chartTitleSchema.optional(),
  legend: z
    .object({
      position: z.enum([
        'top',
        'bottom',
        'start',
        'end',
        'top-start',
        'top-end',
        'bottom-start',
        'bottom-end',
      ]),
      at: chartPointSchema.optional(),
      style: chartTextStyleSchema,
      look: chartLookSchema.optional(),
    })
    .optional(),
  categories: z.array(z.string().max(200)).max(MAX_POINTS),
  series: z.array(chartSeriesSchema).min(1).max(64),
  x: chartAxisSchema.optional(),
  y: chartAxisSchema.optional(),
  secondaryY: chartAxisSchema.optional(),
  /** How numbers are written (`fo:language`-`fo:country` of the chart's text), e.g. `de-DE`. */
  locale: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/)
    .optional(),
});
export type Chart = z.infer<typeof chartSchema>;

/** The MathML Core elements a formula is drawn with; anything else is left out. */
export const MATH_ELEMENTS = [
  'math',
  'mrow',
  'mi',
  'mn',
  'mo',
  'ms',
  'mtext',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'mstyle',
  'merror',
  'mpadded',
  'mphantom',
  'msub',
  'msup',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mmultiscripts',
  'mprescripts',
  'none',
  'mtable',
  'mtr',
  'mtd',
] as const;

/** The attributes kept on them – presentation only, never a link or an event. */
export const MATH_ATTRIBUTES = [
  'mathvariant',
  'mathsize',
  'mathcolor',
  'mathbackground',
  'displaystyle',
  'scriptlevel',
  'fence',
  'separator',
  'stretchy',
  'symmetric',
  'largeop',
  'movablelimits',
  'accent',
  'accentunder',
  'lspace',
  'rspace',
  'minsize',
  'maxsize',
  'linethickness',
  'width',
  'height',
  'depth',
  'voffset',
  'columnspan',
  'rowspan',
  'columnalign',
  'rowalign',
] as const;

export type MathNode = {
  tag: (typeof MATH_ELEMENTS)[number];
  attributes?: Partial<Record<(typeof MATH_ATTRIBUTES)[number], string>>;
  /** Its text (a token element's) or its child elements. */
  children: (MathNode | string)[];
};

export const mathNodeSchema: z.ZodType<MathNode> = z.lazy(() =>
  z.object({
    tag: z.enum(MATH_ELEMENTS),
    attributes: z.partialRecord(z.enum(MATH_ATTRIBUTES), z.string().max(100)).optional(),
    children: z.array(z.union([mathNodeSchema, z.string().max(2000)])).max(500),
  }),
);

/**
 * What a placeholder stands for: the browser draws no picture of it (`picture`: a metafile alone
 * in its frame, `picturePaintOf`).
 */
export const embeddedObjectKindSchema = z.enum([
  'chart',
  'formula',
  'ole',
  'scene',
  'object',
  'picture',
]);
export type EmbeddedObjectKind = z.infer<typeof embeddedObjectKindSchema>;

export const embeddedObjectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chart'), chart: chartSchema }),
  /** The file's picture of it (`ObjectReplacements/…`), stretched over the frame. */
  z.object({ type: z.literal('picture'), src: z.string().max(300) }),
  /** A formula (`math:math`), drawn by the browser, in pt at `size`. */
  z.object({
    type: z.literal('formula'),
    math: mathNodeSchema,
    size: z.number().positive().max(400),
  }),
  z.object({ type: z.literal('placeholder'), kind: embeddedObjectKindSchema }),
]);
export type EmbeddedObject = z.infer<typeof embeddedObjectSchema>;
