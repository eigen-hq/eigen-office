import type { Ref } from 'react';
import { cn } from '@/lib/utils';
import { CheckIcon } from '@phosphor-icons/react';

/**
 * Tick in the corner of a selected item's picture – folders, files, agents alike. `compact` for
 * the small pictures of the list rows.
 */
export function SelectedMark({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cn(
        'absolute z-10 flex items-center justify-center rounded-full bg-(--selection) text-(--on-selection) shadow-md',
        compact ? 'top-1 left-1 size-4' : 'top-2 left-2 size-6',
      )}
    >
      <CheckIcon aria-label="Ausgewählt" role="img" className={compact ? 'size-3' : 'size-4'} />
    </span>
  );
}

/**
 * The box dragged over empty space to select what it touches (`useMarqueeSelect` writes its
 * position). In the viewer's selection colour – `selectionStyle` on an ancestor. Over panels on
 * a page; `raised` only above the cards inside a panel.
 */
export function SelectionBox({
  ref,
  raised = false,
}: {
  ref: Ref<HTMLDivElement>;
  raised?: boolean;
}) {
  return (
    <div
      ref={ref}
      data-selection-box
      aria-hidden
      className={cn(
        'pointer-events-none absolute rounded-sm border border-(--selection) bg-(--selection)/15',
        raised ? 'z-10' : 'z-40',
      )}
    />
  );
}
