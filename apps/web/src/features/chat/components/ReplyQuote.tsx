import type { ChatMessage, ChatReplyQuote } from '@slider/shared';
import { DELETED_ACCOUNT_NAME } from '@slider/shared';
import { cn } from '@/lib/utils';
import { markupPlain } from '../lib/markup';
import { quoteOf } from '../lib/quote';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { ArrowUUpLeftIcon, XIcon } from '@phosphor-icons/react';

/**
 * „Antworten“: the message one answers, quoted – above the answer in the list (a click shows it,
 * if it is loaded) and above the field while one writes it.
 */
export function ReplyQuote({
  quote,
  onShow,
  className,
}: {
  quote: ChatReplyQuote;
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

/** Above the field while one answers: the message quoted, and „Nicht antworten“. */
export function ReplyBar({ message, onCancel }: { message: ChatMessage; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-background px-1">
      <ArrowUUpLeftIcon className="size-4 shrink-0 text-muted-foreground" />
      <ReplyQuote quote={quoteOf(message)} className="flex-1" />
      <Button
        aria-label="Nicht antworten"
        size="icon-xs"
        variant="ghost"
        onPress={onCancel}
        title="Nicht antworten"
      >
        <XIcon />
      </Button>
    </div>
  );
}
