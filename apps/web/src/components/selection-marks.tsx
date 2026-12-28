import type { Ref } from 'react';
import { CheckIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** Tick in the corner of a selected item's picture – folders, files, agents alike. */
export function SelectedMark() {
  return (
    <span className="absolute top-2 left-2 z-10 flex size-6 items-center justify-center rounded-full bg-(--selection) text-(--on-selection) shadow-md">
      <CheckIcon aria-label={t('Ausgewählt')} role="img" className="size-4" />
    </span>
  );
}

/**
 * The box dragged over empty space to select what it touches (`useMarqueeSelect` writes its
 * position). In the viewer's selection colour – `selectionStyle` on an ancestor. Over panels on
 * a page.
 */
export function SelectionBox({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      data-selection-box
      aria-hidden
      className="pointer-events-none absolute z-40 rounded-sm border border-(--selection) bg-(--selection)/15"
    />
  );
}
