import type { ReactionState } from './reaction-state';
import { EmojiMark } from '@/components/own-emoji';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/** A message's reactions under it: each emoji with how many chose it, a press adds one's own. */
export function ReactionChips({ state }: { state: ReactionState }) {
  const { mine, canReact, toggle, groups } = state;
  if (groups.length === 0) return null;
  return (
    <div role="group" aria-label="Reaktionen" className="flex flex-wrap gap-1">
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
        const picked = mine === emoji;
        return (
          <Button
            key={emoji}
            size="xs"
            variant={picked ? 'secondary' : 'outline'}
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
