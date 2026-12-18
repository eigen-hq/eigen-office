import { aiInSentence, aiNameOf } from '@slider/shared';
import { useId } from 'react';
import { AI_ICON, Icon } from '@/components/icon';
import { Button, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface AiButtonProps extends Omit<
  ButtonProps,
  'children' | 'variant' | 'size' | 'title'
> {
  /** The workspace's name for its AI (`aiName`); unset: „KI“. */
  name?: string | undefined;
  /** `icon` (32px) beside a document's pill buttons; 40px otherwise. */
  size?: 'icon' | 'icon-xl' | undefined;
  /** Its tooltip, when it should say more than „KI fragen“; `false` for none. */
  title?: string | false | undefined;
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
  size = 'icon-xl',
  calling = false,
  working = false,
  waiting = false,
  title,
  className,
  'aria-describedby': describedBy,
  ...props
}: AiButtonProps) {
  // What it shows besides ✨ is said with the button, not beside it.
  const stateId = useId();
  const state =
    [working && 'Arbeitet', waiting && 'Wartet auf dich'].filter(Boolean).join(', ') || null;
  // Always in its frame: the button stays the same node (and keeps the focus) as these come and go.
  return (
    <span className="relative flex shrink-0 rounded-control">
      <Button
        variant="ghost"
        size={size}
        aria-label={aiNameOf(name)}
        // In a call, its tooltip says so – over a place's own words, not over none (`false`).
        title={
          calling && title !== false
            ? 'Im Anruf – zeigt ihn in der Seitenleiste'
            : title === false
              ? undefined
              : (title ?? `${aiInSentence(name, true)} fragen`)
        }
        aria-describedby={[describedBy, state && stateId].filter(Boolean).join(' ') || undefined}
        className={cn(calling && 'text-success', className)}
        {...props}
      >
        <Icon name={calling ? 'call' : AI_ICON} />
      </Button>
      {working && (
        <span
          aria-hidden
          className="ai-rim pointer-events-none absolute inset-0 rounded-[inherit]"
        />
      )}
      {waiting && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute size-2 rounded-full bg-logo',
            // As far out from the stars at every size: by the button's padding.
            size === 'icon' ? 'top-1 right-1' : 'top-1.5 right-1.5',
          )}
        />
      )}
      {state && (
        <span id={stateId} hidden>
          {state}
        </span>
      )}
    </span>
  );
}
