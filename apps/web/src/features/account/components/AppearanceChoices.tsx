import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { SegmentedControl, type Segment } from '@/components/segmented-control';
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field';
import { IconDeviceDesktop, IconMoon, IconSun } from '@tabler/icons-react';

/**
 * „Einstellungen › Darstellung“: light or dark – the same choice as in the account menu, in this
 * browser.
 */

const MODES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: IconSun },
  { value: 'system', label: 'System', icon: IconDeviceDesktop },
  { value: 'dark', label: 'Dunkel', icon: IconMoon },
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
