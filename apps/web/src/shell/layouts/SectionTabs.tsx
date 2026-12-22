import { useEffect, useRef, type ReactNode } from 'react';
import { useOpenSettings } from '@/lib/settings-panel';
import { SegmentedControl } from '@/components/segmented-control';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { useActiveSection } from './useActiveSection';
import { useShownSections } from './useShownSections';

/**
 * A side panel's groups with a table of contents over them (the user, 2026-12-22): the tabs stay in a row over the groups, which scroll
 * under them. The one being read is picked as one scrolls, a pick scrolls to its group. Every
 * tab shows its name (the user, 2026-12-22); with no room for all of them the row scrolls sideways.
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
  const shown = useShownSections(sections, box);
  const { active, go } = useActiveSection(
    shown.map((section) => section.id),
    box,
  );
  // Asked for at one of its groups (`openSettings`): there, also as groups before it come.
  const asked = useOpenSettings();
  const ids = shown.map((section) => section.id).join(' ');
  useEffect(() => {
    if (asked?.section && ids.split(' ').includes(asked.section)) go(asked.section);
  }, [asked, ids, go]);
  // Its group gone: the first.
  const current = shown.find((section) => section.id === active) ?? shown[0];

  return (
    <>
      {current && (
        <div className="flex px-2">
          <SegmentedControl
            label="Abschnitte"
            segments={shown.map(({ id, title, icon }) => ({
              value: id,
              label: title,
              icon,
            }))}
            value={current.id}
            onChange={go}
          />
        </div>
      )}
      {/* One row free under the tabs (the user, 2026-12-22), also over a group gone to (with its
          `scroll-mt-4`). `relative`: the choices' hidden inputs stay in the scrolling part, not the panel's height. */}
      <div
        ref={box}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-5 px-2 pt-9 pb-2"
      >
        {children}
      </div>
    </>
  );
}
