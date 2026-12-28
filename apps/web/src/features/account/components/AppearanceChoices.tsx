import type { AccentColor } from '@slider/shared';
import { BRAND_COLORS } from '@slider/shared';
import type { ReactNode } from 'react';
import { SIDEBAR_DEFAULT, SIDEBAR_KEY, SIDEBAR_STATES, useStoredChoice } from '@/features/cloud';
import { ACCENT_COLOR_NAMES, accentColor } from '@/lib/accent';
import { useUpdateMe } from '@/lib/api';
import {
  ARCHIVE_DAYS,
  ARCHIVE_DAYS_DEFAULT,
  useArchiveDays,
  type ArchiveDays,
} from '@/lib/preferences/archive-days';
import {
  MOTION_MS,
  MOTION_MS_DEFAULT,
  storeMotionMs,
  useMotionMs,
  type MotionMs,
} from '@/lib/preferences/motion-ms';
import { TILE_SIZE_DEFAULT, useTileSize, type TileSize } from '@/lib/preferences/tile-size';
import { THEME_DEFAULT, useThemePreference, type ThemePreference } from '@/lib/theme';
import { showToast } from '@/lib/toast';
import {
  VIEW_DEFAULT_KEY,
  VIEW_DEFAULT_UNSET,
  VIEW_DEFAULTS,
  type ViewDefault,
} from '@/lib/view-choice';
import { MotionSample } from '@/components/motion';
import { SettingAction, SettingRow } from '@/components/settings';
import { ValueChoice } from '@/components/value-choice';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  DesktopIcon,
  GridFourIcon,
  GridNineIcon,
  ListBulletsIcon,
  MoonIcon,
  PaintBucketIcon,
  SidebarIcon,
  SidebarSimpleIcon,
  SquareIcon,
  SquaresFourIcon,
  SunIcon,
  TranslateIcon,
} from '@phosphor-icons/react';
import { chooseLanguage } from '@/lib/choose-language';
import { language, LANGUAGE_NAMES, t, type Language } from '@/lib/i18n';

/** „Einstellungen“ › „Darstellung“: how the app looks, each choice an icon and its name. */

/** One look: its name, beside it its choices (a phone's: under it). */
function LookRow<T extends string>({
  label,
  words,
  options,
  value,
  standard,
  onChange,
}: {
  label: string;
  /** What else it is searched by. */
  words: string;
  options: readonly { value: T; label: string; icon: ReactNode }[];
  value: T;
  /** As it comes (`AppearanceReset`). */
  standard?: T;
  onChange: (value: T) => void;
}) {
  return (
    <SettingRow
      label={label}
      words={[label, words, ...options.map((option) => option.label)].join(' ')}
      wrap
    >
      <ValueChoice
        label={label}
        segments={options}
        value={value}
        standard={standard}
        onChange={onChange}
      />
    </SettingRow>
  );
}

const COLORS = BRAND_COLORS.map((color) => ({
  value: color as AccentColor,
  label: ACCENT_COLOR_NAMES[color],
  icon: <PaintBucketIcon style={{ color: accentColor(color) }} />,
}));

/**
 * „Deine Farbe“: the ring of your avatar, your own calendar, your caret in pages. Saved to the
 * account, drawn by lot as that was made (`randomColor`): no default among them.
 */
export function ColorChoice({ color }: { color: AccentColor }) {
  const updateMe = useUpdateMe();
  return (
    <LookRow
      label={t('Deine Farbe')}
      words=""
      options={COLORS}
      value={updateMe.isPending ? (updateMe.variables.color ?? color) : color}
      onChange={(next) =>
        updateMe.mutate(
          { color: next },
          { onError: () => showToast(t('Farbe konnte nicht gespeichert werden.'), 'danger') },
        )
      }
    />
  );
}

const LANGUAGES = Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({
  value: value as Language,
  label,
  icon: <TranslateIcon />,
}));

/** Deutsch | English, in this browser – the app loads anew in the other (`LanguageButton`). */
export function LanguageChoice() {
  return (
    <LookRow
      label={t('Sprache')}
      words="Language Übersetzen Translate"
      options={LANGUAGES}
      value={language}
      onChange={chooseLanguage}
    />
  );
}

const THEMES: readonly { value: ThemePreference; label: string; icon: ReactNode }[] = [
  { value: 'light', label: t('Hell'), icon: <SunIcon /> },
  { value: 'system', label: t('System'), icon: <DesktopIcon /> },
  { value: 'dark', label: t('Dunkel'), icon: <MoonIcon /> },
];

/** Hell | System | Dunkel, in this browser. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  return (
    <LookRow
      label={t('Hell oder dunkel')}
      words={t('Design Theme Modus')}
      options={THEMES}
      value={preference}
      standard={THEME_DEFAULT}
      onChange={setPreference}
    />
  );
}

const SIDEBARS: readonly {
  value: (typeof SIDEBAR_STATES)[number];
  label: string;
  icon: ReactNode;
}[] = [
  { value: 'icons', label: t('Eingeklappt'), icon: <SidebarSimpleIcon /> },
  { value: 'open', label: t('Ausgeklappt'), icon: <SidebarIcon /> },
];

/** The side bar with names or as icons alone, as its own button sets it. */
export function SidebarChoice() {
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, SIDEBAR_DEFAULT);
  return (
    <LookRow
      label={t('Seitenleiste')}
      words={t('Navigation Menü')}
      options={SIDEBARS}
      value={sidebar}
      standard={SIDEBAR_DEFAULT}
      onChange={setSidebar}
    />
  );
}

const VIEW_OPTIONS: readonly { value: ViewDefault; label: string; icon: ReactNode }[] = [
  { value: 'auto', label: t('Wie zuletzt'), icon: <ClockCounterClockwiseIcon /> },
  { value: 'list', label: t('Liste'), icon: <ListBulletsIcon /> },
  { value: 'tiles', label: t('Kacheln'), icon: <SquaresFourIcon /> },
];

/**
 * How every page with „Liste“ / „Kacheln“ opens, in this browser (`useViewChoice`): as one had it
 * there last, or always as rows or tiles – switched on a page, it stays so until one leaves it.
 */
export function ViewDefaultChoice() {
  const [choice, setChoice] = useStoredChoice(VIEW_DEFAULT_KEY, VIEW_DEFAULTS, VIEW_DEFAULT_UNSET);
  return (
    <LookRow
      label={t('Seiten öffnen als')}
      words={t('Ansicht Automatisch')}
      options={VIEW_OPTIONS}
      value={choice}
      standard={VIEW_DEFAULT_UNSET}
      onChange={setChoice}
    />
  );
}

const TILE_SIZES: readonly { value: TileSize; label: string; icon: ReactNode }[] = [
  { value: 'small', label: t('Klein'), icon: <GridNineIcon /> },
  { value: 'normal', label: t('Normal'), icon: <GridFourIcon /> },
  { value: 'large', label: t('Groß'), icon: <SquareIcon /> },
];

/** How large tiles are on every page, in this browser – the page beside follows at once. */
export function TileSizeChoice() {
  const [size, setSize] = useTileSize();
  return (
    <LookRow
      label={t('Kachelgröße')}
      words={t('Kacheln Höhe Breite Ordner Vorschau')}
      options={TILE_SIZES}
      value={size}
      standard={TILE_SIZE_DEFAULT}
      onChange={setSize}
    />
  );
}

const ARCHIVE_SEGMENTS = ARCHIVE_DAYS.map((days) => ({
  value: `${days}` as const,
  label: t('{{days}} Tage', { days }),
  icon: <ArchiveIcon />,
}));

/** After how many days a finished to-do goes into the „Archiv“ of „Aufgaben“, in this browser. */
export function ArchiveChoice() {
  const [days, setDays] = useArchiveDays();
  return (
    <LookRow
      label={t('Erledigte Aufgaben ins Archiv nach')}
      words={t('Archivieren Verworfen Aufräumen')}
      options={ARCHIVE_SEGMENTS}
      value={`${days}`}
      standard={`${ARCHIVE_DAYS_DEFAULT}`}
      onChange={(next) => setDays(Number(next) as ArchiveDays)}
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
      label={t('Animation in ms')}
      words={t(
        'Animation in ms Animationsdauer Millisekunden Animationen Bewegung Tempo schnell kurz lang',
      )}
      wrap
      sample={<MotionSample color={color} />}
    >
      <ValueChoice
        label={t('Animation in ms')}
        segments={MOTION_SEGMENTS}
        value={`${ms}`}
        standard={`${MOTION_MS_DEFAULT}`}
        onChange={(next) => storeMotionMs(Number(next) as MotionMs)}
      />
    </SettingRow>
  );
}

/** All of them as they come (each one's `standard`), but one's colour: that one has no default. */
export function AppearanceReset() {
  const [theme, setTheme] = useThemePreference();
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, SIDEBAR_DEFAULT);
  const [view, setView] = useStoredChoice(VIEW_DEFAULT_KEY, VIEW_DEFAULTS, VIEW_DEFAULT_UNSET);
  const [size, setSize] = useTileSize();
  const [archiveDays, setArchiveDays] = useArchiveDays();
  const ms = useMotionMs();
  return (
    <SettingAction
      words={t('Auf Standard zurücksetzen Default Werkseinstellung')}
      end={<ArrowCounterClockwiseIcon />}
      isDisabled={
        theme === THEME_DEFAULT &&
        sidebar === SIDEBAR_DEFAULT &&
        view === VIEW_DEFAULT_UNSET &&
        size === TILE_SIZE_DEFAULT &&
        archiveDays === ARCHIVE_DAYS_DEFAULT &&
        ms === MOTION_MS_DEFAULT
      }
      onPress={() => {
        setTheme(THEME_DEFAULT);
        setSidebar(SIDEBAR_DEFAULT);
        setView(VIEW_DEFAULT_UNSET);
        setSize(TILE_SIZE_DEFAULT);
        setArchiveDays(ARCHIVE_DAYS_DEFAULT);
        storeMotionMs(MOTION_MS_DEFAULT);
      }}
    >
      {t('Auf Standard zurücksetzen')}
    </SettingAction>
  );
}
