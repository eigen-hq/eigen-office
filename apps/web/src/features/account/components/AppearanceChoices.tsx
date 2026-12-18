import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { SegmentedControl, type Segment } from '@/components/segmented-control';

/**
 * „Einstellungen › Darstellung“: light or dark – the same choice as in the account menu, in this
 * browser.
 */

const MODES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: 'lightMode' },
  { value: 'system', label: 'System', icon: 'desktopWindows' },
  { value: 'dark', label: 'Dunkel', icon: 'darkMode' },
];

/** Hell | System | Dunkel. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-sm text-fg">
        Hell oder dunkel
        <span className="block text-xs text-fg-subtle">
          System folgt der Einstellung deines Geräts
        </span>
      </span>
      <SegmentedControl
        label="Hell oder dunkel"
        segments={MODES}
        value={preference}
        onChange={setPreference}
      />
    </div>
  );
}
