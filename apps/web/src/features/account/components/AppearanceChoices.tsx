import type { AccentColor } from '@slider/shared';
import { useState } from 'react';
import { SIDEBAR_KEY, SIDEBAR_STATES, useStoredChoice } from '@/features/cloud';
import { storeMotionMs, useMotionMs, type MotionMs } from '@/lib/preferences/motion-ms';
import { writeString } from '@/lib/storage';
import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { readViewDefault, VIEW_DEFAULT_KEY, type ViewDefault } from '@/lib/view-choice';
import { MotionSample } from '@/components/motion';
import { PictureRow } from '@/components/picture-row';
import { SettingRow } from '@/components/settings';
import { ValueChoice } from '@/components/value-choice';
import { AppPicture } from './AppPicture';

/** „Einstellungen“ › „Darstellung“: how the app looks, picked by pictures of it (`AppPicture`). */

const useSidebar = () => useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');

/** Hell | System | Dunkel, in this browser. */
export function ThemeChoice({ color }: { color: AccentColor }) {
  const [preference, setPreference] = useThemePreference();
  const [sidebar] = useSidebar();
  const option = (value: ThemePreference, label: string) => ({
    value,
    label,
    picture: <AppPicture look={value} sidebar={sidebar} color={color} />,
  });
  return (
    <PictureRow
      label="Hell oder dunkel"
      words="Design Theme Modus"
      options={[option('light', 'Hell'), option('system', 'System'), option('dark', 'Dunkel')]}
      value={preference}
      onChange={setPreference}
    />
  );
}

/** The side bar with names or as icons alone – one for both apps, as its own button sets it. */
export function SidebarChoice({ color }: { color: AccentColor }) {
  const [sidebar, setSidebar] = useSidebar();
  const option = (value: (typeof SIDEBAR_STATES)[number], label: string) => ({
    value,
    label,
    picture: <AppPicture sidebar={value} color={color} />,
  });
  return (
    <PictureRow
      label="Seitenleiste"
      words="Navigation Menü"
      options={[option('open', 'Ausgeklappt'), option('icons', 'Eingeklappt')]}
      value={sidebar}
      onChange={setSidebar}
    />
  );
}

/**
 * How every page with „Liste“ / „Kacheln“ opens, in this browser (`useViewChoice`): as one had it
 * there last, or always as rows or tiles – switched on a page, it stays so until one leaves it.
 */
export function ViewDefaultChoice({ color }: { color: AccentColor }) {
  const [choice, setChoice] = useState(readViewDefault);
  const option = (value: ViewDefault, label: string) => ({
    value,
    label,
    picture: <AppPicture view={value} color={color} />,
  });
  return (
    <PictureRow
      label="Seiten öffnen als"
      words="Liste oder Kacheln Ansicht Automatisch"
      options={[option('auto', 'Wie zuletzt'), option('list', 'Liste'), option('tiles', 'Kacheln')]}
      value={choice}
      onChange={(next) => {
        setChoice(next);
        writeString(VIEW_DEFAULT_KEY, next);
      }}
    />
  );
}

/** By their numbers: five words were wider than a phone (the user's fifth, 2026-12-24). */
const MOTION_SEGMENTS = [
  { value: '150', label: '150' },
  { value: '300', label: '300' },
  { value: '500', label: '500' },
  { value: '750', label: '750' },
  { value: '1000', label: '1000' },
] as const satisfies readonly { value: `${MotionMs}`; label: string }[];

/** How long the app's own movements take (`useMotionMs`), in this browser – shown as it is picked. */
export function MotionChoice({ color }: { color: AccentColor }) {
  const ms = useMotionMs();
  return (
    <SettingRow
      label="Animationsdauer in ms"
      words="Animationsdauer in ms Millisekunden Animationen Bewegung Tempo schnell kurz lang"
      wrap
    >
      <MotionSample color={color} />
      <ValueChoice
        label="Animationsdauer in ms"
        segments={MOTION_SEGMENTS}
        value={`${ms}`}
        onChange={(next) => storeMotionMs(Number(next) as MotionMs)}
      />
    </SettingRow>
  );
}
