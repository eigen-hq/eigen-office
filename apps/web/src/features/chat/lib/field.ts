/**
 * The room of a field of lines that is no <textarea> (the rich editor, the voice memo in its
 * place) in shadcn's input group: upstream's `Textarea` with `InputGroupTextarea`'s classes, copied
 * (aria-nova's textarea.tsx and input-group.tsx) – only those a <div> takes. Kept out of
 * `RichField.tsx`: the lazy field's stand-in uses it without loading Lexical.
 */
export const TEXTAREA_CONTROL =
  'min-h-16 w-full flex-1 bg-transparent px-2.5 py-2 text-base outline-none md:text-sm';
