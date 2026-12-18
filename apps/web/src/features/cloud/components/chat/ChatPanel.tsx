import { aiInSentence, MAX_CHAT_MESSAGE, markdownToRich, type Attachment } from '@slider/shared';
import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';
import { SentAttachments, useAttachments, FileDropHint, useFileDrop } from '@/features/attachments';
import { Composer } from '@/features/sender';
import { useMe } from '@/lib/api';
import { CurrentCallBoxes, OwnAgentCallButton } from '@/features/calls';
import { cn } from '@/lib/utils';
import { AI_ICON, Icon } from '@/components/icon';
import { LogoMark } from '@/components/logo';
import { useFocusLoop } from '@/hooks/use-focus-loop';
import { SidePanel, SidePanelHeader } from '@/components/side-panel';
import { useRestoreFocus } from './useRestoreFocus';
import { RichText } from './rich-text';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/user-avatar';

/*
 * A chat with the AI in a side panel, as with Claude or ChatGPT: the talk, what the AI does
 * while it writes, the field below. One look and one set of keys wherever the AI is asked –
 * beside the files in Cloud, on Slider's start page.
 */

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** The person's: the files put on it. */
  attachments?: Attachment[];
  /** The AI's: `answering` while it is written. */
  state?: 'answering' | 'done' | 'failed' | 'stopped';
  /** What it does right now („Sucht im Web …“). */
  reading?: string | null;
  /** It does that in Slider: Slider's mark stands before it. */
  readingIn?: 'slider' | null;
  error?: string | null;
}

/** The open chat and what can be done with it. */
export interface Chat {
  entries: readonly ChatEntry[];
  busy: boolean;
  /** `false`: refused at once – the text and the files go back into the field. */
  send: (text: string, attachments?: Attachment[]) => Promise<boolean>;
  stop: () => void;
  clear: () => void;
}

interface ChatPanelProps {
  title: string;
  chat: Chat;
  /** Shown while the chat is empty, above the ways in. */
  intro: ReactNode;
  /** Ways in while the chat is empty – each sent as it reads. */
  starters: readonly string[];
  /** Above the intro while the chat is empty: one's earlier chats. */
  earlier?: ReactNode;
  /** Over the chat, always: what of one's own the AI does (`AiSessions`, ✨ in the header). */
  sessions?: ReactNode;
  /** A run of an answer's text, drawn (sources as chips). */
  renderText?: (run: string) => ReactNode;
  /** An answer as it is copied. */
  copyText?: (text: string) => string;
  toast: (message: string, tone?: 'danger') => void;
  onClose: () => void;
  /** Hooks of the place (`data-*`) on the panel. */
  panel?: Record<`data-${string}`, string | boolean>;
  /** Where files put on a message go up – with it, the clip and pasting files are there. */
  workspaceId?: string;
  /** Kept by this key while the panel is closed (the chat's place). */
  keep?: string;
}

export function ChatPanel({
  title,
  chat,
  intro,
  starters,
  earlier,
  sessions,
  renderText,
  copyText,
  toast,
  onClose,
  panel,
  workspaceId,
  keep,
}: ChatPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const titleId = useId();
  const fieldKey = useId();
  const me = useMe().data?.viewer.author;
  const attach = useAttachments({
    workspaceId,
    keep: keep && `chat:${keep}`,
    onError: (text) => toast(text, 'danger'),
  });
  // The field is Sender's (`Composer`), as every field one writes to an agent in: its words.
  const toField = () =>
    panelRef.current
      ?.querySelector<HTMLElement>('form [aria-label="Nachricht"]')
      ?.focus({ preventScroll: true });
  // Files dropped anywhere on the chat: from the computer up and on the message, from Cloud
  // pointed to – the caret back in the field.
  const drop = useFileDrop(attach, toField);
  useRestoreFocus();
  useFocusLoop(panelRef);

  // Follows the answer while it is written, unless one scrolled up to read.
  const last = chat.entries.at(-1);
  const pinned = useRef(true);
  const empty = chat.entries.length === 0;
  useEffect(() => {
    // A chat begun or opened starts at its end.
    if (empty) pinned.current = true;
    const list = listRef.current;
    if (list && pinned.current) list.scrollTop = list.scrollHeight;
  }, [last?.text, last?.reading, chat.entries.length, empty]);

  // The buttons a click just took away (a starter, „Neuer Chat“, „Stoppen“) would leave the
  // focus on the page: it goes back to the field (`toField`), so typing and Esc go on working.

  /** A starter, as it reads. */
  const start = (text: string) => {
    if (chat.busy) return;
    pinned.current = true;
    toField();
    void chat.send(text, []);
  };
  /** The field's words and files – refused, the field takes them back. */
  const send = (text: string, files: Attachment[]) => {
    pinned.current = true;
    return chat.send(text, files);
  };

  return (
    <SidePanel
      ref={panelRef}
      // The call's corner dock steps aside for it (`CallProvider`).
      data-ai-panel
      {...panel}
      aria-labelledby={titleId}
      {...drop.props}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing)
          return;
        // Not from a video being recorded (it floats outside the panel) or a voice memo: the take
        // would be lost with the chat.
        const target = event.target as Element;
        if (!panelRef.current?.contains(target) || target.closest('[aria-label^="Sprachmemo"]'))
          return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <SidePanelHeader>
        <div className="flex items-center gap-2">
          <Icon name={AI_ICON} size={18} className="shrink-0 text-fg-muted" />
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-semibold text-fg">
            {title}
          </h2>
          {!empty && (
            <Button
              aria-label="Neuer Chat"
              size="icon"
              onPress={() => {
                chat.clear();
                toField();
              }}
              variant="ghost"
              title="Neuer Chat"
            >
              <Icon name="add" />
            </Button>
          )}
          {workspaceId && (
            // Disabled while it calls, gone once in the call: the focus goes to the field.
            <span className="contents" onClick={toField}>
              <OwnAgentCallButton workspaceId={workspaceId} />
            </span>
          )}
          <Button
            aria-label={`${title} schließen (Esc)`}
            size="icon"
            onPress={onClose}
            variant="ghost"
            title={`${title} schließen (Esc)`}
          >
            <Icon name="close" />
          </Button>
        </div>
      </SidePanelHeader>
      {/* A call one is in goes on here, over the chat – in every app. Its card taken away by a
          click („Schweben lassen“, „Auflegen“): the focus goes back to the field, as above. */}
      <div
        className="contents"
        onClick={(event) => {
          // A button's only: a click in its text keeps what it picked there.
          if (!(event.target as Element).closest('button')) return;
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) toField();
          });
        }}
      >
        <CurrentCallBoxes className="flex shrink-0 flex-col gap-2 px-3 pt-3" />
      </div>
      {sessions}

      {empty ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          {earlier}
          <p className="mt-auto text-body text-fg-muted">{intro}</p>
          <div className="flex flex-col items-start gap-1.5">
            {starters.map((starter) => (
              <Button
                key={starter}
                variant="secondary"
                size="xs"
                onPress={() => start(starter)}
                // A starter may run over two lines in the narrow panel.
                className="font-normal h-auto min-h-6 justify-start py-1 text-left whitespace-normal"
              >
                {starter}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <ol
          ref={listRef}
          aria-label="Chat"
          onScroll={(event) => {
            const list = event.currentTarget;
            pinned.current = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
          }}
          className="roll-away-list flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4 select-text"
        >
          {chat.entries.map((entry) => (
            <li key={entry.id} className="flex flex-col">
              {entry.role === 'user' ? (
                <ChatMessage
                  text={entry.text}
                  attachments={entry.attachments}
                  above={me && <UserAvatar author={me} size={20} nativeTitle={false} />}
                  onCopied={(ok) =>
                    toast(ok ? 'Nachricht kopiert' : 'Nicht kopiert', ok ? undefined : 'danger')
                  }
                />
              ) : (
                <ChatAnswer
                  entry={entry}
                  above={
                    <>
                      <Icon name="autoAwesome" size={16} className="shrink-0" />
                      <span className="truncate">{title}</span>
                    </>
                  }
                  renderText={renderText}
                  copyText={copyText}
                  onCopied={(ok) =>
                    toast(ok ? 'Antwort kopiert' : 'Nicht kopiert', ok ? undefined : 'danger')
                  }
                />
              )}
            </li>
          ))}
        </ol>
      )}

      <div className="shrink-0 border-t border-hairline p-3">
        <Composer
          conversationId={keep ? `chat:${keep}` : fieldKey}
          keepDraft={false}
          label={`Nachricht an ${aiInSentence(title)}`}
          placeholder={`Frag ${aiInSentence(title)} …`}
          people={[]}
          attach={attach}
          maxLength={MAX_CHAT_MESSAGE}
          maxHeight={160}
          typeInto={false}
          busy={chat.busy}
          working={chat.busy}
          onStop={() => {
            chat.stop();
            toField();
          }}
          // Esc closes the chat from its field too (the page's keys never see it here).
          onEscape={onClose}
          onSend={send}
        />
      </div>
      {drop.over && <FileDropHint />}
    </SidePanel>
  );
}

/**
 * The copy button of a message or an answer: small, in its head line beside who wrote it, and
 * shown only while one is over the message or on the button (always where nothing hovers).
 */
function CopyButton({
  label,
  text,
  onCopied,
}: {
  label: string;
  text: () => string;
  onCopied: (ok: boolean) => void;
}) {
  return (
    <Button
      aria-label={label}
      size="icon-xs"
      onPress={() => {
        navigator.clipboard
          .writeText(text())
          .then(() => onCopied(true))
          .catch(() => onCopied(false));
      }}
      variant="ghost"
      title={label}
      className="opacity-0 transition-opacity group-hover/message:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
    >
      <Icon name="contentCopy" />
    </Button>
  );
}

/**
 * A person's message in the chat: above its bubble who wrote it (`above`: their picture) and
 * the same copy button an answer has – to send it again, or elsewhere.
 */
export function ChatMessage({
  text,
  attachments,
  above,
  onCopied,
}: {
  text: string;
  /** The files put on it, under its words. */
  attachments?: readonly Attachment[];
  above?: ReactNode;
  onCopied: (ok: boolean) => void;
}) {
  return (
    <div className="group/message ml-8 flex flex-col items-end gap-1 self-end [--roll-from:100%_0] *:roll-away">
      <div className="flex min-h-6 items-center gap-1.5 text-xs text-fg-subtle">
        {text && <CopyButton label="Nachricht kopieren" text={() => text} onCopied={onCopied} />}
        {above}
      </div>
      {(text || !attachments?.length) && (
        <div className="rounded-panel bg-surface-2 px-3 py-2">
          <RichText
            rich={markdownToRich(text)}
            className="flex flex-col gap-2 text-body leading-[1.45] break-words text-fg [&_li+li]:mt-1"
          />
        </div>
      )}
      <SentAttachments attachments={attachments} className="items-end" />
    </div>
  );
}

/** The AI's answer in the chat: who answers (`above`), its text, what it does while it writes. */
export function ChatAnswer({
  entry,
  above,
  renderText,
  copyText,
  onCopied,
}: {
  entry: ChatEntry;
  above?: ReactNode;
  renderText?: (run: string) => ReactNode;
  copyText?: (text: string) => string;
  onCopied: (ok: boolean) => void;
}) {
  const writing = entry.state === 'answering';
  return (
    <article aria-label="Antwort der KI" className="group/message flex flex-col gap-2">
      <div className="roll-away -mb-1 flex min-h-6 min-w-0 items-center gap-1.5 text-xs text-fg-subtle">
        {above}
        {!writing && entry.text.trim() && (
          <CopyButton
            label="Antwort kopieren"
            text={() => (copyText ? copyText(entry.text) : entry.text)}
            onCopied={onCopied}
          />
        )}
      </div>
      <AnswerBody entry={entry} renderText={renderText} />
    </article>
  );
}

/**
 * An answer's words (markdown) and how it stands – what it does while it writes, stopped, why it
 * failed: in the AI's chat, and an agent's answer in the list every conversation has.
 */
export function AnswerBody({
  entry,
  renderText,
  rollAway = true,
}: {
  entry: Pick<ChatEntry, 'text' | 'state' | 'reading' | 'readingIn' | 'error'>;
  renderText?: (run: string) => ReactNode;
  /** Its parts shrink away at the top of the AI's chat (`roll-away`); in a conversation, none. */
  rollAway?: boolean;
}) {
  const roll = rollAway ? 'roll-away' : undefined;
  const writing = entry.state === 'answering';
  // While it is written, a source half come is left out until it is whole.
  const text = writing ? entry.text.replace(/\[\[[^\]]*\]?$/, '') : entry.text;
  const rich = useMemo(() => (text.trim() ? markdownToRich(text) : null), [text]);
  return (
    <>
      {rich && (
        <RichText
          rich={rich}
          className={cn(
            'flex flex-col gap-2 text-body leading-[1.45] break-words text-fg [&_li+li]:mt-1',
            rollAway && '*:roll-away',
          )}
          {...(renderText ? { renderText } : {})}
        />
      )}
      {writing && (
        <div className={cn(roll, 'flex items-center gap-2')}>
          <p
            className="flex min-w-0 flex-1 items-center gap-2 text-caption text-fg-subtle"
            aria-live="polite"
          >
            {entry.reading && entry.readingIn === 'slider' ? (
              <LogoMark width={14} className="shrink-0 animate-pulse" />
            ) : (
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-fg-subtle" />
            )}
            <span className="truncate">
              {entry.reading ?? (rich ? 'Schreibt …' : 'Denkt nach …')}
            </span>
          </p>
        </div>
      )}
      {entry.state === 'stopped' && (
        <p className={cn(roll, 'text-caption text-fg-subtle')}>Gestoppt</p>
      )}
      {entry.error && <p className={cn(roll, 'text-caption text-danger')}>{entry.error}</p>}
    </>
  );
}
