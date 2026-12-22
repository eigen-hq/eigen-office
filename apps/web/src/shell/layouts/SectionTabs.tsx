import { useRef, type ReactNode } from 'react';
import { SegmentedControl } from '@/components/segmented-control';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { useActiveSection } from './useActiveSection';
import { useShownSections } from './useShownSections';

/**
 * A side panel's groups with a table of contents over them (the user, 2026-12-22), as `SectionNav`
 * at a page's side: the tabs stay in the panel's second row, right under its title, the groups
 * scroll under them. The one being read is picked as one scrolls, a pick scrolls to its group. Only
 * the picked one shows its name – all of them have no room in a panel; the others are the icons at
 * their groups' names.
 */
export function SectionTabs({
  sections,
  children,
}: {
  sections: readonly { id: string; title: string; icon: PhosphorIcon }[];
  /** The groups, each in an element with its section's `id`. */
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useShownSections(sections);
  const { active, go } = useActiveSection(
    shown.map((section) => section.id),
    box,
  );
  // Its group gone: the first.
  const current = shown.find((section) => section.id === active) ?? shown[0];

  return (
    <>
      <div className="flex px-2">
        {current && (
          <SegmentedControl
            label="Abschnitte"
            segments={shown.map(({ id, title, icon }) => ({
              value: id,
              label: title,
              icon,
              iconOnly: id !== current.id,
            }))}
            value={current.id}
            onChange={go}
          />
        )}
      </div>
      {/* `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height. */}
      <div
        ref={box}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2"
      >
        {children}
      </div>
    </>
  );
}
