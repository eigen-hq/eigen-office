import { markdownToRich } from '@slider/shared';
import { useMemo, type ReactNode } from 'react';
import { LogoMark } from '@/components/logo';
import { AiWords } from '@/lib/links';
import { RichText } from './rich-text';

/*
 * An AI's answer as an agent's chat shows it: its words, what it does while it writes, stopped,
 * why it failed.
 */

interface ChatEntry {
  text: string;
  /** The AI's: `answering` while it is written. */
  state?: 'answering' | 'done' | 'failed' | 'stopped';
  /** What it does right now („Sucht im Web …“). */
  reading?: string | null;
  /** It does that in Slider: Slider's mark stands before it. */
  readingIn?: 'slider' | null;
  error?: string | null;
}

/**
 * An answer's words (markdown) and how it stands – what it does while it writes, stopped, why it
 * failed – an agent's answer in the list every conversation has.
 */
export function AnswerBody({
  entry,
  renderText,
}: {
  entry: Pick<ChatEntry, 'text' | 'state' | 'reading' | 'readingIn' | 'error'>;
  renderText?: (run: string) => ReactNode;
}) {
  const writing = entry.state === 'answering';
  // While it is written, a source half come is left out until it is whole.
  const text = writing ? entry.text.replace(/\[\[[^\]]*\]?$/, '') : entry.text;
  const rich = useMemo(() => (text.trim() ? markdownToRich(text) : null), [text]);
  return (
    <>
      {rich && (
        <AiWords>
          <RichText
            rich={rich}
            className="flex flex-col gap-2 text-sm break-words text-foreground [&_li+li]:mt-1"
            {...(renderText ? { renderText } : {})}
          />
        </AiWords>
      )}
      {writing && (
        <div className="flex items-center gap-2">
          <p
            className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground"
            aria-live="polite"
          >
            {entry.reading && entry.readingIn === 'slider' ? (
              <LogoMark width={14} className="shrink-0 animate-pulse" />
            ) : (
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-muted-foreground" />
            )}
            <span className="truncate">
              {entry.reading ?? (rich ? 'Schreibt …' : 'Denkt nach …')}
            </span>
          </p>
        </div>
      )}
      {entry.state === 'stopped' && <p className="text-xs text-muted-foreground">Gestoppt</p>}
      {entry.error && <p className="text-xs text-destructive">{entry.error}</p>}
    </>
  );
}
