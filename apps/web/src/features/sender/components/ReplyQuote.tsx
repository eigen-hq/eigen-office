import type { SenderReplyQuote } from '@slider/shared';
import { DELETED_ACCOUNT_NAME } from '@slider/shared';
import { cn } from '@/lib/utils';
import { markupPlain } from '../lib/markup';
import { InlineButton } from '@/components/ui/link';

/**
 * „Antworten“: the message one answers, quoted – above the answer in the list (a click shows it,
 * if it is loaded) and above the field while one writes it.
 */
export function ReplyQuote({
  quote,
  onShow,
  className,
}: {
  quote: SenderReplyQuote;
  onShow?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <span className="block truncate font-medium text-muted-foreground">
        {quote.name ?? DELETED_ACCOUNT_NAME}
      </span>
      <span className={cn('line-clamp-2 break-words', quote.deleted && 'italic')}>
        {quote.deleted ? 'Nachricht gelöscht' : markupPlain(quote.text) || 'Dateien'}
      </span>
    </>
  );
  const look = cn(
    'block min-w-0 border-l-2 border-border pl-2 text-left text-xs text-muted-foreground',
    className,
  );
  return onShow ? (
    <InlineButton
      title="Nachricht zeigen"
      onPress={onShow}
      // Not the click of the message around it.
      onClick={(event) => event.stopPropagation()}
      className={look}
    >
      {body}
    </InlineButton>
  ) : (
    <div className={look}>{body}</div>
  );
}
