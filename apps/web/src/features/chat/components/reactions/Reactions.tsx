import type { ReactNode } from 'react';
import type { ReactionState } from './reaction-state';
import { EmojiMark } from '@/components/own-emoji';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

/**
 * A message's reactions, a row of their own in its box under the words (the user, 2026-12-26): each
 * emoji with how many chose it, a press adds one's own. Between two people the message's `time` ends
 * that row, there without a reaction too (the user, 2026-12-27).
 */
export function ReactionChips({ state, time }: { state?: ReactionState; time?: ReactNode }) {
  const chips = state && state.groups.length > 0 && <Chips state={state} />;
  if (!time) return chips ? <div className="pt-1.5">{chips}</div> : null;
  return (
    <div
      className={cn(
        'flex items-center gap-2 text-xs text-muted-foreground',
        chips ? 'pt-1.5' : 'pt-0.5',
      )}
    >
      {chips}
      {time}
    </div>
  );
}

function Chips({ state }: { state: ReactionState }) {
  const { mine, canReact, toggle, groups } = state;
  return (
    <div role="group" aria-label={t('Reaktionen')} className="flex min-w-0 flex-wrap gap-1">
      {groups.map(({ emoji, authors }) => {
        const title = `${emoji} ${authors.map((author) => author.name).join(', ')}`;
        const ariaLabel = `${emoji} (${authors.length})`;
        const content = (
          <>
            <span aria-hidden>
              <EmojiMark emoji={emoji} />
            </span>
            <span className="tabular-nums">{authors.length}</span>
          </>
        );
        // One who can't react sees who did: a badge, its title naming them.
        if (!canReact)
          return (
            <Badge key={emoji} variant="outline" role="img" aria-label={ariaLabel} title={title}>
              {content}
            </Badge>
          );
        const picked = mine.has(emoji);
        return (
          <Button
            key={emoji}
            size="xs"
            // The bubble's ground is `secondary`'s: the picked one would not be seen on it.
            variant={picked ? 'default' : 'outline'}
            aria-pressed={picked}
            aria-label={ariaLabel}
            title={title}
            onPress={() => toggle(emoji)}
          >
            {content}
          </Button>
        );
      })}
    </div>
  );
}
