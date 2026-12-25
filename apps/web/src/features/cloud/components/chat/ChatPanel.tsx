import { markdownToRich, type ChatAnswerState } from '@slider/shared';
import { useMemo, type ReactNode } from 'react';
import { AiWords } from '@/lib/links';
import { RichText } from './rich-text';

/*
 * An AI's answer as an agent's chat shows it: its words, stopped, why it failed.
 */

interface ChatEntry {
  text: string;
  state?: ChatAnswerState;
  error?: string | null;
}

/**
 * An answer's words (markdown) and how it ended – stopped, why it failed – an agent's answer in the list every conversation has.
 */
export function AnswerBody({
  entry,
  renderText,
}: {
  entry: Pick<ChatEntry, 'text' | 'state' | 'error'>;
  renderText?: (run: string) => ReactNode;
}) {
  const { text } = entry;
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
      {entry.state === 'stopped' && <p className="text-xs text-muted-foreground">Gestoppt</p>}
      {entry.error && <p className="text-xs text-destructive">{entry.error}</p>}
    </>
  );
}
