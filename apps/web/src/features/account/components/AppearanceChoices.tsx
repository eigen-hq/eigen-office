import type { ImageCredit, StockPhoto } from '@slider/shared';
import { lazy, Suspense, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { pickBackdropPhoto, useBackdropSource } from '@/lib/api';
import { THEMES, type ThemeSwatch } from '@/lib/palette';
import {
  backdropFromFile,
  NOT_A_PICTURE,
  TRANSPARENCY,
  useBackdrop,
  useThemePalettes,
  useThemePreference,
  type ThemePreference,
} from '@/lib/theme';
import { Button, cn, ConfirmDialog, SegmentedControl, type Segment, type ShowToast } from '@/ui';

/**
 * „Einstellungen › Darstellung“: light or dark (the same choice as in the account menu), the theme
 * within each, and a background picture lying blurred behind everything – all in this browser.
 */

const MODES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: 'lightMode' },
  { value: 'system', label: 'System', icon: 'desktopWindows' },
  { value: 'dark', label: 'Dunkel', icon: 'darkMode' },
];

const STEP_KEYS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];

/**
 * The themes of one mode as small pictures of themselves – ground, a panel on it, two lines of its
 * text – named below. A radio group like `ColorSwatches`: one Tab stop, the arrow keys, Home and
 * End pick and move.
 */
function ThemeTiles<P extends string>({
  label,
  themes,
  value,
  onChange,
}: {
  label: string;
  themes: Record<P, ThemeSwatch>;
  value: P;
  onChange: (next: P) => void;
}) {
  const keys = Object.keys(themes) as P[];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!STEP_KEYS.includes(event.key)) return;
    // Handled: page shortcuts skip prevented keys.
    event.preventDefault();
    const index = Math.max(0, keys.indexOf(value));
    const to =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? keys.length - 1
          : index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1);
    const next = keys[(to + keys.length) % keys.length]!;
    onChange(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-theme-tile="${next}"]`)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-x-2 gap-y-3"
    >
      {keys.map((key) => {
        const theme = themes[key];
        const selected = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            data-theme-tile={key}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(key)}
            className="group flex min-w-0 flex-col gap-1.5 rounded-control text-left"
          >
            <span
              aria-hidden
              className={cn(
                'relative block h-14 w-full overflow-hidden rounded-control transition-transform duration-150 group-hover:scale-[1.03]',
                selected ? 'outline-2 outline-offset-2 outline-fg' : 'ring-hairline-strong',
              )}
              style={{ backgroundColor: theme.canvas }}
            >
              <span
                className="absolute inset-y-2 right-2 left-5 flex flex-col justify-center gap-1.5 rounded-chip px-2"
                style={{ backgroundColor: theme.panel }}
              >
                <span
                  className="block h-1 w-3/4 rounded-full opacity-80"
                  style={{ backgroundColor: theme.text }}
                />
                <span
                  className="block h-1 w-1/2 rounded-full opacity-40"
                  style={{ backgroundColor: theme.text }}
                />
              </span>
            </span>
            <span className={cn('truncate text-xs', selected ? 'text-fg' : 'text-fg-muted')}>
              {theme.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-sm text-fg">
        {title}
        <span className="block text-xs text-fg-subtle">{hint}</span>
      </span>
      {children}
    </div>
  );
}

/** A heading with its tiles under it, the row's full width. */
function TileRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-3">
      <span className="text-sm text-fg">
        {title}
        <span className="block text-xs text-fg-subtle">{hint}</span>
      </span>
      {children}
    </div>
  );
}

/** Hell | System | Dunkel, then the theme within light and within dark. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  const [palettes, setPalette] = useThemePalettes();
  return (
    <>
      <Row title="Hell oder dunkel" hint="System folgt der Einstellung deines Geräts">
        <SegmentedControl
          label="Hell oder dunkel"
          segments={MODES}
          value={preference}
          onChange={setPreference}
        />
      </Row>
      <TileRow
        title="Theme hell"
        hint="Wenn es hell ist – eigene und nach beliebten Editor-Themes, in diesem Browser"
      >
        <ThemeTiles
          label="Theme hell"
          themes={THEMES.light}
          value={palettes.light}
          onChange={(next) => setPalette('light', next)}
        />
      </TileRow>
      <TileRow
        title="Theme dunkel"
        hint="Wenn es dunkel ist – eigene und nach beliebten Editor-Themes, in diesem Browser"
      >
        <ThemeTiles
          label="Theme dunkel"
          themes={THEMES.dark}
          value={palettes.dark}
          onChange={(next) => setPalette('dark', next)}
        />
      </TileRow>
    </>
  );
}

// The photo search brings the viewer's photo grid along: loaded only when wanted.
const BackdropPhotos = lazy(() =>
  import('./BackdropPhotos').then((module) => ({ default: module.BackdropPhotos })),
);
const PhotoCredit = lazy(() =>
  import('./BackdropPhotos').then((module) => ({ default: module.PhotoCredit })),
);

/**
 * „Hintergrundbild“: pick one of one's own or search the photo service of one's workspaces
 * (Unsplash, Pexels – its photographer named under it then), swap or delete it, and how much of it
 * shows („Transparenz“).
 */
export function BackdropChoice({ onNotify }: { onNotify: ShowToast }) {
  const { image, credit, transparency, setImage, setTransparency } = useBackdrop();
  const photoSource = useBackdropSource().data?.source ?? null;
  const input = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [reading, setReading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [searching, setSearching] = useState(false);

  const keep = (picture: string, photo: ImageCredit | null = null) => {
    if (!setImage(picture, photo))
      onNotify(
        'Das Bild passt nicht in den Speicher dieses Browsers – es bleibt nur, bis du die Seite verlässt.',
        'danger',
      );
  };

  // A photo taken: kept small as an own picture is, with its credit; the search closes.
  const take = async (photo: StockPhoto) => {
    keep(await backdropFromFile(await pickBackdropPhoto(photo.id)), photo.credit);
    setSearching(false);
  };

  const picked = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      keep(await backdropFromFile(file));
    } catch (error) {
      onNotify(error instanceof Error ? error.message : NOT_A_PICTURE, 'danger');
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-fg">
          Hintergrundbild
          <span className="block text-xs text-fg-subtle">
            Liegt unscharf hinter allem – in diesem Browser
          </span>
          {image && credit && (
            <Suspense fallback={null}>
              <PhotoCredit credit={credit} className="text-xs" />
            </Suspense>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {image && (
            <img
              src={image}
              alt="Dein Hintergrundbild"
              className="h-9 w-16 rounded-chip object-cover ring-hairline-strong"
            />
          )}
          <Button
            variant="secondary"
            size="sm"
            icon="upload"
            loading={reading}
            onClick={() => input.current?.click()}
          >
            {image ? 'Anderes Bild' : 'Bild wählen'}
          </Button>
          {photoSource && (
            <Button
              ref={searchButton}
              variant="secondary"
              size="sm"
              icon="search"
              aria-expanded={searching}
              onClick={() => setSearching(!searching)}
            >
              Foto suchen
            </Button>
          )}
          {image && (
            <Button variant="ghost" size="sm" icon="delete" onClick={() => setDeleting(true)}>
              Löschen
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void picked(file);
          }}
        />
      </div>
      {searching && photoSource && (
        <Suspense fallback={null}>
          <BackdropPhotos
            source={photoSource}
            take={take}
            onClose={() => {
              setSearching(false);
              searchButton.current?.focus();
            }}
            onError={(message) => onNotify(message, 'danger')}
          />
        </Suspense>
      )}
      {image && (
        <label className="flex items-center gap-3 text-sm text-fg">
          Transparenz
          <input
            type="range"
            min={TRANSPARENCY.min}
            max={TRANSPARENCY.max}
            step={TRANSPARENCY.step}
            value={transparency}
            onChange={(event) => setTransparency(Number(event.target.value))}
            className="min-w-0 flex-1 accent-fg"
          />
          <span className="w-10 text-right text-fg-muted tabular-nums">
            {Math.round(transparency * 100)} %
          </span>
        </label>
      )}
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(false)}
          title="Hintergrundbild löschen?"
          description="Hinter allem liegt dann wieder die Farbe des Themes."
          confirmLabel="Löschen"
          confirmIcon="delete"
          onConfirm={() => {
            setImage(null);
            setDeleting(false);
          }}
        />
      )}
    </div>
  );
}
