/*
 * The formatting a Sender message is written in: its reading lives in `@slider/shared` (the
 * server writes a mail's HTML part from it too); here how it looks.
 */
export {
  markupLines,
  markupRuns,
  markText,
  markupTrim,
  markupPlain,
  type MarkupRun,
} from '@slider/shared';

/** How the formatting looks – the same in a message and in the field it is typed in. */
export const MARKUP_LOOK = {
  code: 'rounded-sm bg-muted px-1 font-mono',
  codeBlock: 'my-1 overflow-x-auto rounded-lg bg-muted px-2.5 py-2 font-mono whitespace-pre',
  h1: 'text-lg font-semibold',
  h2: 'text-base font-semibold',
  quote: 'border-l-2 border-border pl-2 text-muted-foreground',
  ul: 'my-0.5 list-disc pl-5',
  ol: 'my-0.5 list-decimal pl-5',
  link: 'text-foreground underline underline-offset-2',
};
