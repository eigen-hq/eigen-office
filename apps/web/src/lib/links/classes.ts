import { linkClass } from '@/components/ui/link';

/**
 * The chip's look (`LinkChip`): the page's own named-file chip (`page-link-chip`) for the web; a
 * long title (a repository's, a shop's) cut at a short line's width.
 */
export const CHIP_CLASS =
  'web-chip inline-flex max-w-[min(100%,26em)] items-baseline gap-1 rounded-sm px-0.5 align-baseline text-inherit underline decoration-muted-foreground underline-offset-[3px] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';

/**
 * A link in written words: `Link`'s look (shadcn's button `variant="link"`) on a plain `<a>`.
 * Ours: underlined always – in a message's text its colour alone does not tell it from the words.
 */
export const TEXT_LINK_CLASS = `${linkClass} underline`;
