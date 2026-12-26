import { isPlainClick } from '@/lib/dom';
import { LinkCard, LinkChip } from '@/lib/links';
import { cn } from '@/lib/utils';
import { useBlockPick } from './useBlockPick';

/**
 * A web address in a sentence on the page: its chip (`LinkChip`). Read only, a click opens it; on
 * a page one may change a click picks it – the bar over it switches between link, chip and card
 * (`WebLinkBar`), ⌫ takes it out –, ⌘-click opens it.
 */
export function WebChipView({ url }: { url: string }) {
  const { editable, picked, pick } = useBlockPick();
  return (
    <LinkChip
      url={url}
      editable={editable}
      className={cn(picked && 'page-picked')}
      onClick={(event) => {
        if (!editable || !isPlainClick(event)) return;
        event.preventDefault();
        pick();
      }}
    />
  );
}

/**
 * A web address alone on its line: its card (`LinkCard`), Notion's bookmark – a chip where the
 * page has none (no title, not reached). Picked and opened as the chip is.
 */
export function WebCardView({ url }: { url: string }) {
  const { editable, picked, pick } = useBlockPick();
  return (
    <div
      className={cn('page-web-card', picked && 'page-picked')}
      onClickCapture={(event) => {
        if (!editable || !isPlainClick(event)) return;
        event.preventDefault();
        event.stopPropagation();
        pick();
      }}
    >
      <LinkCard url={url} fallback={<LinkChip url={url} editable={editable} />} />
    </div>
  );
}
