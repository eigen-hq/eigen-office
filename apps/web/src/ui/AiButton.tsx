import { aiInSentence, aiNameOf } from '@slider/shared';
import { AI_ICON } from './ai-icon';
import { IconButton, type IconButtonProps } from './IconButton';

export interface AiButtonProps extends Omit<IconButtonProps, 'icon' | 'label'> {
  /** The workspace's name for its AI (`aiName`); unset: „KI“. */
  name?: string | undefined;
  /** A call goes on in its side panel while it is closed: the button shows that instead of ✨. */
  calling?: boolean;
  /** Something of one's own is at work (an agent, an ask): a light runs round it (`ai-rim`). */
  working?: boolean;
  /** Something of one's own waits for one's answer: a dot at its corner. */
  waiting?: boolean;
}

/** The button that reaches the AI – the same look and words wherever it stands. */
export function AiButton({
  name,
  calling = false,
  working = false,
  waiting = false,
  title,
  ...props
}: AiButtonProps) {
  // Always in its frame: the button stays the same node (and keeps the focus) as these come and go.
  return (
    <span className="relative flex shrink-0 rounded-control">
      <IconButton
        icon={calling ? 'call' : AI_ICON}
        iconTone={calling ? 'success' : undefined}
        label={aiNameOf(name)}
        // In a call, its tooltip says so – over a place's own words, not over none (`false`).
        title={
          calling && title !== false
            ? 'Im Anruf – zeigt ihn in der Seitenleiste'
            : (title ?? `${aiInSentence(name, true)} fragen`)
        }
        {...props}
      />
      {working && (
        <>
          <span
            aria-hidden
            className="ai-rim pointer-events-none absolute inset-0 rounded-[inherit]"
          />
          <span className="sr-only">Arbeitet</span>
        </>
      )}
      {waiting && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute top-1.5 right-1.5 size-2 rounded-full bg-logo"
          />
          <span className="sr-only">Wartet auf dich</span>
        </>
      )}
    </span>
  );
}
