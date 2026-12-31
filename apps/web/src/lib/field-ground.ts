/**
 * A field is a soft ground, no line round it (the user, 2026-12-27: „die haben alle noch so einen
 * Rahmen“) – a step stronger under the pointer, another one while it is typed in: with no ring and no
 * border that is what shows the focus. In every field of `components/ui` (input, textarea, input-group,
 * date-field, select), shadcn's `input` colour in its own steps. The border stays, unseen: an invalid
 * field's is red.
 */
export const FIELD_GROUND =
  'border-transparent bg-input/50 hover:bg-input/70 dark:bg-input/30 dark:hover:bg-input/40';
/** While it is typed in: the field itself … */
export const FIELD_FOCUSED = 'focus:bg-input dark:focus:bg-input/60';
/** … or what stands round it. */
export const FIELD_FOCUSED_WITHIN = 'focus-within:bg-input dark:focus-within:bg-input/60';

/**
 * A picture's ring in the ground of the `InputGroup` it stands in, so that pictures over each other
 * part: the steps above, opaque (dark, `input` is 15% white: 30, 40 and 60% of it).
 */
export const FIELD_GROUND_RING =
  'ring-2 ring-[color-mix(in_srgb,var(--input)_50%,var(--background))] group-hover/input-group:ring-[color-mix(in_srgb,var(--input)_70%,var(--background))] group-focus-within/input-group:ring-input dark:ring-[color-mix(in_srgb,white_4.5%,var(--background))] dark:group-hover/input-group:ring-[color-mix(in_srgb,white_6%,var(--background))] dark:group-focus-within/input-group:ring-[color-mix(in_srgb,white_9%,var(--background))]';

/**
 * In a side panel a value is typed where it stands: no ground till the pointer or the caret is there,
 * its words level with the words of the rows round it (4px in, `PAGE_ROW_INSET`), a row high. Not an
 * `InputGroup` (a search, a chat's field): that one is there to be found.
 */
export const FIELD_IN_PANEL =
  'in-data-side-panel:px-1 in-data-side-panel:not-[:hover,:focus-within]:bg-transparent dark:in-data-side-panel:not-[:hover,:focus-within]:bg-transparent';

/** A field of several lines there: a row high, higher with its words. */
export const TEXTAREA_IN_PANEL =
  'in-data-side-panel:min-h-(--row-height) in-data-side-panel:resize-none in-data-side-panel:py-[calc((var(--row-height)-1lh)/2-1px)]';

/** A field in a frame or on a line of its own (a mail's lines, a title in a row): no ground at all. */
export const FIELD_BARE =
  'border-0 bg-transparent hover:bg-transparent focus:bg-transparent focus-within:bg-transparent dark:bg-transparent dark:hover:bg-transparent dark:focus:bg-transparent dark:focus-within:bg-transparent';
