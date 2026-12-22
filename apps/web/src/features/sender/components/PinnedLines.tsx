import { useState } from 'react';
import { aiNameOf, DELETED_ACCOUNT_NAME, type SenderMessage } from '@slider/shared';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { pluralize } from '@/lib/format';
import {
  CaretDownIcon,
  CaretUpIcon,
  ChatsIcon,
  PushPinIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { markupPlain } from '../lib/markup';

/**
 * Messages of a conversation named above it, a line each as the answered one stands above the
 * field – the first, the others folded under it. A click goes there; the ✕ takes the line away.
 */
function MessageLines({
  label,
  icon: Icon,
  messages,
  lead,
  hint,
  onShow,
  drop,
}: {
  label: string;
  icon: PhosphorIcon;
  messages: readonly SenderMessage[];
  /** What stands before its words. */
  lead: (message: SenderMessage) => string;
  hint: string;
  onShow: (message: SenderMessage) => void;
  drop?: { label: string; run: (message: SenderMessage) => void };
}) {
  const [open, setOpen] = useState(false);
  const [first, ...others] = messages;
  if (!first) return null;
  const line = (message: SenderMessage, toggle = false) => {
    const what = message.deleted
      ? 'Nachricht gelöscht'
      : markupPlain(message.text).replace(/\s+/g, ' ') ||
        (message.attachments ?? []).map((file) => file.name).join(', ');
    return (
      <li key={message.id} className="flex min-h-6 min-w-0 items-center gap-2 px-1">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <InlineButton
          title={hint}
          onPress={() => onShow(message)}
          className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground"
        >
          <span className="font-medium">{lead(message)}</span>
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
        {drop && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={drop.label}
            title={drop.label}
            onPress={() => drop.run(message)}
          >
            <XIcon />
          </Button>
        )}
      </li>
    );
  };
  return (
    <section aria-label={label} className="shrink-0">
      <ul>{line(first, others.length > 0)}</ul>
      <Fold open={open && others.length > 0}>
        <ul>{others.map((each) => line(each))}</ul>
      </Fold>
    </section>
  );
}

/** „Anpinnen“: a conversation's pinned messages, the latest first; „Lösen“ for who may write. */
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
  return (
    <MessageLines
      label="Angepinnte Nachrichten"
      icon={PushPinIcon}
      messages={pins}
      lead={(message) =>
        message.ai
          ? aiNameOf(aiName)
          : (message.agent?.title ?? message.author?.name ?? DELETED_ACCOUNT_NAME)
      }
      hint="Nachricht zeigen"
      onShow={onShow}
      drop={onUnpin && { label: 'Lösen', run: onUnpin }}
    />
  );
}

/**
 * Answers one has not seen in threads of the conversation – the message they stand under may be
 * far up: a click opens its thread beside the page.
 */
export function NewThreadLines({
  threads,
  onShow,
  onSeen,
}: {
  threads: readonly SenderMessage[];
  onShow: (message: SenderMessage) => void;
  onSeen: (message: SenderMessage) => void;
}) {
  return (
    <MessageLines
      label="Neue Antworten"
      icon={ChatsIcon}
      messages={threads}
      lead={() => 'Neu im Thread'}
      hint="Thread öffnen"
      onShow={onShow}
      drop={{ label: 'Ausblenden', run: onSeen }}
    />
  );
}
