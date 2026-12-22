import { useState } from 'react';
import { aiNameOf, DELETED_ACCOUNT_NAME, type SenderMessage } from '@slider/shared';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { pluralize } from '@/lib/format';
import { CaretDownIcon, CaretUpIcon, PushPinIcon, XIcon } from '@phosphor-icons/react';
import { markupPlain } from '../lib/markup';

/**
 * „Anpinnen“: a conversation's pinned messages, a line each above it as the answered one stands
 * above the field – the latest, the others folded under it. A click goes to the message; „Lösen“
 * for who may write.
 */
export function PinnedLines({
  pins,
  aiName,
  onShow,
  onUnpin,
}: {
  pins: readonly SenderMessage[];
  aiName?: string | null;
  onShow: (message: SenderMessage) => void;
  onUnpin?: (message: SenderMessage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [latest, ...others] = pins;
  if (!latest) return null;
  const line = (message: SenderMessage, toggle = false) => {
    const name = message.ai
      ? aiNameOf(aiName)
      : (message.agent?.title ?? message.author?.name ?? DELETED_ACCOUNT_NAME);
    const what =
      markupPlain(message.text).replace(/\s+/g, ' ') ||
      (message.attachments ?? []).map((file) => file.name).join(', ');
    return (
      <li key={message.id} className="flex min-h-6 min-w-0 items-center gap-2 px-1">
        <PushPinIcon className="size-4 shrink-0 text-muted-foreground" />
        <InlineButton
          title="Nachricht zeigen"
          onPress={() => onShow(message)}
          className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground"
        >
          <span className="font-medium">{name}</span>
          {' | '}
          {what}
        </InlineButton>
        {toggle && (
          <Button
            variant="ghost"
            size="xs"
            aria-expanded={open}
            onPress={() => setOpen(!open)}
            className="shrink-0"
          >
            {pluralize(others.length, 'weitere', 'weitere')}
            {open ? (
              <CaretUpIcon data-icon="inline-end" />
            ) : (
              <CaretDownIcon data-icon="inline-end" />
            )}
          </Button>
        )}
        {onUnpin && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Lösen"
            title="Lösen"
            onPress={() => onUnpin(message)}
          >
            <XIcon />
          </Button>
        )}
      </li>
    );
  };
  return (
    <section aria-label="Angepinnte Nachrichten" className="shrink-0">
      <ul>{line(latest, others.length > 0)}</ul>
      <Fold open={open && others.length > 0}>
        <ul>{others.map((each) => line(each))}</ul>
      </Fold>
    </section>
  );
}
