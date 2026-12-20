import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field';
import { DesktopIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';

/**
 * „Einstellungen › Darstellung“: light or dark – the same choice as in the account menu, in this
 * browser.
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
    <Field orientation="responsive">
      <FieldContent>
        <FieldTitle>Hell oder dunkel</FieldTitle>
        <FieldDescription>System folgt der Einstellung deines Geräts</FieldDescription>
      </FieldContent>
      <SegmentedControl
        label="Hell oder dunkel"
        segments={MODES}
        value={preference}
        onChange={setPreference}
      />
    </Field>
  );
}
