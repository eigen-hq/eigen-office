/**
 * The room of a field of lines that is no <textarea> (the rich editor, the voice memo in its
 * place) in shadcn's input group: upstream's `Textarea` with `InputGroupTextarea`'s classes, copied
 * (aria-nova's textarea.tsx and input-group.tsx) – only those a <div> takes. Kept out of
 * `RichField.tsx`: the lazy field's stand-in uses it without loading Lexical.
 */
export const TEXTAREA_CONTROL =
  'min-h-16 w-full flex-1 bg-transparent px-2.5 py-2 text-base outline-none md:text-sm';

/**
 * Over it: with one line in it as high as a row (its frame's two pixels off), as every other field
 * and what stands beside it at the page's foot (the user, 2026-12-24) – it grows line by line.
 */
export const ONE_ROW = 'min-h-0 py-[calc((var(--row-height)-2px-1lh)/2)]';

/** The most of its words shown at once: as many lines as four rows of the page hold. */
export const FOUR_ROWS = '6lh';
