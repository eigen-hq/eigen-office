import { UnderHead } from '@/lib/head-row';
import { useState } from 'react';
import { AI_NAME, type ChatMessage } from '@slider/shared';
import { Fold } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import {
  CaretDownIcon,
  CaretUpIcon,
  ChatsIcon,
  PushPinIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { PAGE_ROW_INSET, pageRowsClass, rowHeightClass, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { markupPlain } from '../lib/markup';
import { t } from '@/lib/i18n';
import { DELETED_ACCOUNT_NAME } from '@/lib/labels';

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
  messages: readonly ChatMessage[];
  /** What stands before its words. */
  lead: (message: ChatMessage) => string;
  hint: string;
  onShow: (message: ChatMessage) => void;
  drop?: { label: string; run: (message: ChatMessage) => void };
}) {
  const [open, setOpen] = useState(false);
  const [first, ...others] = messages;
  // The last of the others gone, they fold away as they were – and the next ones begin folded.
  const [kept, setKept] = useState(messages);
  if (others.length > 0 && kept !== messages) setKept(messages);
  if (others.length === 0 && open) setOpen(false);
  if (!first) return null;
  const line = (message: ChatMessage, toggle = false) => {
    const what = message.deleted
      ? t('Nachricht gelöscht')
      : markupPlain(message.text).replace(/\s+/g, ' ') ||
        (message.attachments ?? []).map((file) => file.name).join(', ');
    return (
      <li
        key={message.id}
        className={cn('flex min-w-0 items-center gap-3', rowHeightClass, PAGE_ROW_INSET)}
      >
        <span className={rowMarkClass}>
          <Icon className="size-4 text-muted-foreground" />
        </span>
        <InlineButton
          title={hint}
          onPress={() => onShow(message)}
          className="min-w-0 flex-1 truncate text-left text-sm text-muted-foreground"
        >
          <span className="font-medium">{lead(message)}</span>
          {' | '}
          {what}
        </InlineButton>
        {toggle && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            onPress={() => setOpen(!open)}
            className="shrink-0"
          >
            {others.length} {t('weitere')}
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
            size="icon-sm"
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
    <UnderHead>
      <section aria-label={label}>
        <ul>{line(first, others.length > 0)}</ul>
        <Fold open={open && others.length > 0}>
          <ul className={cn(pageRowsClass, 'pt-1')}>
            {(others.length > 0 ? others : kept.slice(1)).map((each) => line(each))}
          </ul>
        </Fold>
      </section>
    </UnderHead>
  );
}

/** „Anpinnen“: a conversation's pinned messages, the latest first; „Lösen“ for who may write. */
export function PinnedLines({
  pins,
  onShow,
  onUnpin,
}: {
  pins: readonly ChatMessage[];
  onShow: (message: ChatMessage) => void;
  onUnpin?: (message: ChatMessage) => void;
}) {
  return (
    <MessageLines
      label={t('Angepinnte Nachrichten')}
      icon={PushPinIcon}
      messages={pins}
      lead={(message) =>
        message.ai
          ? AI_NAME
          : (message.agent?.title ?? message.author?.name ?? DELETED_ACCOUNT_NAME)
      }
      hint={t('Nachricht zeigen')}
      onShow={onShow}
      drop={onUnpin && { label: t('Lösen'), run: onUnpin }}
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
  threads: readonly ChatMessage[];
  onShow: (message: ChatMessage) => void;
  onSeen: (message: ChatMessage) => void;
}) {
  return (
    <MessageLines
      label={t('Neue Antworten')}
      icon={ChatsIcon}
      messages={threads}
      lead={() => t('Neu im Thread')}
      hint={t('Thread öffnen')}
      onShow={onShow}
      drop={{ label: t('Ausblenden'), run: onSeen }}
    />
  );
}
