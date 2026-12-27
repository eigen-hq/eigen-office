import type { AccentColor } from '@slider/shared';
import { BRAND_COLORS } from '@slider/shared';
import { useState, type ReactNode } from 'react';
import { SIDEBAR_KEY, SIDEBAR_STATES, useStoredChoice } from '@/features/cloud';
import { ACCENT_COLOR_NAMES, accentColor } from '@/lib/accent';
import { useUpdateMe } from '@/lib/api';
import { MOTION_MS, storeMotionMs, useMotionMs, type MotionMs } from '@/lib/preferences/motion-ms';
import { useTileSize, type TileSize } from '@/lib/preferences/tile-size';
import { writeString } from '@/lib/storage';
import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { showToast } from '@/lib/toast';
import { readViewDefault, VIEW_DEFAULT_KEY, type ViewDefault } from '@/lib/view-choice';
import { MotionSample } from '@/components/motion';
import { SettingRow } from '@/components/settings';
import { ValueChoice } from '@/components/value-choice';
import {
  ClockCounterClockwiseIcon,
  DesktopIcon,
  GridFourIcon,
  GridNineIcon,
  ListBulletsIcon,
  MoonIcon,
  SidebarIcon,
  SidebarSimpleIcon,
  SquareIcon,
  SquaresFourIcon,
  SunIcon,
} from '@phosphor-icons/react';

/** „Einstellungen“ › „Darstellung“: how the app looks, each choice an icon and its name. */

/** One look: its name, beside it its choices (a phone's: under it). */
function LookRow<T extends string>({
  label,
  words,
  options,
  value,
  onChange,
}: {
  label: string;
  /** What else it is searched by. */
  words: string;
  options: readonly { value: T; label: string; icon: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <SettingRow
      label={label}
      words={[label, words, ...options.map((option) => option.label)].join(' ')}
      wrap
    >
      <ValueChoice label={label} segments={options} value={value} onChange={onChange} />
    </SettingRow>
  );
}

const COLORS = BRAND_COLORS.map((color) => ({
  value: color as AccentColor,
  label: ACCENT_COLOR_NAMES[color],
  icon: <span className="size-3.5 rounded-xs" style={{ background: accentColor(color) }} />,
}));

/**
 * „Deine Farbe“: the ring of your avatar, your own calendar, your caret in pages. Saved to the
 * account.
 */
export function ColorChoice({ color }: { color: AccentColor }) {
  const updateMe = useUpdateMe();
  return (
    <LookRow
      label="Deine Farbe"
      words=""
      options={COLORS}
      value={updateMe.isPending ? (updateMe.variables.color ?? color) : color}
      onChange={(next) =>
        updateMe.mutate(
          { color: next },
          { onError: () => showToast('Farbe konnte nicht gespeichert werden.', 'danger') },
        )
      }
    />
  );
}

const THEMES: readonly { value: ThemePreference; label: string; icon: ReactNode }[] = [
  { value: 'light', label: 'Hell', icon: <SunIcon /> },
  { value: 'system', label: 'System', icon: <DesktopIcon /> },
  { value: 'dark', label: 'Dunkel', icon: <MoonIcon /> },
];

/** Hell | System | Dunkel, in this browser. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  return (
    <LookRow
      label="Hell oder dunkel"
      words="Design Theme Modus"
      options={THEMES}
      value={preference}
      onChange={setPreference}
    />
  );
}

const SIDEBARS: readonly {
  value: (typeof SIDEBAR_STATES)[number];
  label: string;
  icon: ReactNode;
}[] = [
  { value: 'open', label: 'Ausgeklappt', icon: <SidebarIcon /> },
  { value: 'icons', label: 'Eingeklappt', icon: <SidebarSimpleIcon /> },
];

/** The side bar with names or as icons alone, as its own button sets it. */
export function SidebarChoice() {
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');
  return (
    <LookRow
      label="Seitenleiste"
      words="Navigation Menü"
      options={SIDEBARS}
      value={sidebar}
      onChange={setSidebar}
    />
  );
}

const VIEW_DEFAULTS: readonly { value: ViewDefault; label: string; icon: ReactNode }[] = [
  { value: 'auto', label: 'Wie zuletzt', icon: <ClockCounterClockwiseIcon /> },
  { value: 'list', label: 'Liste', icon: <ListBulletsIcon /> },
  { value: 'tiles', label: 'Kacheln', icon: <SquaresFourIcon /> },
];

/**
 * How every page with „Liste“ / „Kacheln“ opens, in this browser (`useViewChoice`): as one had it
 * there last, or always as rows or tiles – switched on a page, it stays so until one leaves it.
 */
export function ViewDefaultChoice() {
  const [choice, setChoice] = useState(readViewDefault);
  return (
    <LookRow
      label="Seiten öffnen als"
      words="Ansicht Automatisch"
      options={VIEW_DEFAULTS}
      value={choice}
      onChange={(next) => {
        setChoice(next);
        writeString(VIEW_DEFAULT_KEY, next);
      }}
    />
  );
}

const TILE_SIZES: readonly { value: TileSize; label: string; icon: ReactNode }[] = [
  { value: 'small', label: 'Klein', icon: <GridNineIcon /> },
  { value: 'normal', label: 'Normal', icon: <GridFourIcon /> },
  { value: 'large', label: 'Groß', icon: <SquareIcon /> },
];

/** How large tiles are on every page, in this browser – the page beside follows at once. */
export function TileSizeChoice() {
  const [size, setSize] = useTileSize();
  return (
    <LookRow
      label="Kachelgröße"
      words="Kacheln Höhe Breite Ordner Vorschau"
      options={TILE_SIZES}
      value={size}
      onChange={setSize}
    />
  );
}

/** By their numbers: five words were wider than a phone (the user's fifth, 2026-12-24). */
const MOTION_SEGMENTS = MOTION_MS.map((ms) => ({ value: `${ms}` as const, label: `${ms}` }));

/** How long the app's own movements take (`useMotionMs`), in this browser – shown as it is picked. */
export function MotionChoice({ color }: { color: AccentColor }) {
  const ms = useMotionMs();
  return (
    <SettingRow
      label={
        <>
          Animation in ms
          {/* With the name: a phone's row is full with the choices. */}
          <span className="ml-auto">
            <MotionSample color={color} />
          </span>
        </>
      }
      words="Animation in ms Animationsdauer Millisekunden Animationen Bewegung Tempo schnell kurz lang"
      wrap
    >
      <ValueChoice
        label="Animation in ms"
        segments={MOTION_SEGMENTS}
        value={`${ms}`}
        onChange={(next) => storeMotionMs(Number(next) as MotionMs)}
      />
    </SettingRow>
  );
}
