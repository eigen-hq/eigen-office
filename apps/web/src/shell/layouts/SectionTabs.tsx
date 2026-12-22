import { useEffect, useRef, type ReactNode } from 'react';
import { useOpenSettings } from '@/lib/settings-panel';
import { SegmentedControl } from '@/components/segmented-control';
import { useSettingSearch } from '@/components/setting-rows';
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
  const search = useSettingSearch();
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
      {/* No row free under the tabs (the user, 2026-12-22): the first group in the next row, one gone
          to there too. `relative`: the choices' hidden inputs stay in the scrolling part, not the
          panel's height. */}
      <div
        ref={box}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2"
      >
        {search !== '' && shown.length === 0 && (
          <p className="flex h-8 items-center px-2 text-sm text-muted-foreground">Keine Treffer</p>
        )}
        {children}
      </div>
    </>
  );
}
