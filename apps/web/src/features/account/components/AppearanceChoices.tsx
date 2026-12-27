import type { AccentColor } from '@slider/shared';
import { useId, useState, type ReactNode } from 'react';
import { SIDEBAR_KEY, SIDEBAR_STATES, useStoredChoice } from '@/features/cloud';
import { MOTION_MS, storeMotionMs, useMotionMs, type MotionMs } from '@/lib/preferences/motion-ms';
import { useTileSize, type TileSize } from '@/lib/preferences/tile-size';
import { writeString } from '@/lib/storage';
import { useThemePreference, type ThemePreference } from '@/lib/theme';
import { PAGE_ROW_INSET, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { readViewDefault, VIEW_DEFAULT_KEY, type ViewDefault } from '@/lib/view-choice';
import { MotionSample } from '@/components/motion';
import { SettingRow, useSettingHit } from '@/components/settings';
import { Field, FieldTitle } from '@/components/ui/field';
import { PictureGroup, PictureGroupItem } from '@/components/ui/picture-group';
import { ValueChoice } from '@/components/value-choice';
import { AppPicture } from './AppPicture';

/** „Einstellungen“ › „Darstellung“: how the app looks, picked by pictures of it (`AppPicture`). */

/** One look: its name, beside it its pictures (a phone's: under it) – all looks in sight at once. */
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
  options: readonly { value: T; label: string; picture: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  if (!useSettingHit([label, words, ...options.map((option) => option.label)].join(' ')))
    return null;
  return (
    // As a `SettingRow`, but its name level with a row, not in the middle of the two.
    <Field
      data-setting-row=""
      orientation="horizontal"
      className={cn('items-start gap-x-4 gap-y-1 max-sm:flex-col', PAGE_ROW_INSET)}
    >
      <FieldTitle id={id} className={cn('flex-1 font-normal max-sm:flex-none', rowHeightClass)}>
        {label}
      </FieldTitle>
      <PictureGroup
        aria-labelledby={id}
        value={value}
        onChange={(next) => onChange(next as T)}
        className="max-sm:w-full"
      >
        {options.map((option) => (
          <PictureGroupItem
            key={option.value}
            size="sm"
            value={option.value}
            picture={option.picture}
          >
            {option.label}
          </PictureGroupItem>
        ))}
      </PictureGroup>
    </Field>
  );
}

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
    <LookRow
      label="Hell oder dunkel"
      words="Design Theme Modus"
      options={[option('light', 'Hell'), option('system', 'System'), option('dark', 'Dunkel')]}
      value={preference}
      onChange={setPreference}
    />
  );
}

/** The side bar with names or as icons alone, as its own button sets it. */
export function SidebarChoice({ color }: { color: AccentColor }) {
  const [sidebar, setSidebar] = useSidebar();
  const option = (value: (typeof SIDEBAR_STATES)[number], label: string) => ({
    value,
    label,
    picture: <AppPicture sidebar={value} color={color} />,
  });
  return (
    <LookRow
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
    <LookRow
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

/** How large tiles are on every page, in this browser – the page beside follows at once. */
export function TileSizeChoice({ color }: { color: AccentColor }) {
  const [size, setSize] = useTileSize();
  const option = (value: TileSize, label: string) => ({
    value,
    label,
    picture: <AppPicture view="tiles" tileSize={value} color={color} />,
  });
  return (
    <LookRow
      label="Kachelgröße"
      words="Kacheln Höhe Breite Ordner Vorschau"
      options={[option('small', 'Klein'), option('normal', 'Normal'), option('large', 'Groß')]}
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
