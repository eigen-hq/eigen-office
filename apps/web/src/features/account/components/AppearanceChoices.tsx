import { useThemePreference, type ThemePreference } from '@/lib/theme';
import type { Segment } from '@/components/segmented-control';
import { ValueChoice } from '@/components/value-choice';
import { SettingRow } from '@/components/setting-rows';
import { DesktopIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';

/**
 * „Einstellungen › Darstellung“: light or dark, in this browser – only here.
 */

const MODES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: SunIcon },
  { value: 'system', label: 'System', icon: DesktopIcon },
  { value: 'dark', label: 'Dunkel', icon: MoonIcon },
];

/** Hell | System | Dunkel. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  return (
    <SettingRow label="Hell oder dunkel">
      <ValueChoice
        label="Hell oder dunkel"
        segments={MODES}
        value={preference}
        onChange={setPreference}
      />
    </SettingRow>
  );
}
