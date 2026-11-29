import { useRef, useState, type ReactNode } from 'react';
import { THEME_CANVAS } from '@/lib/palette';
import {
  backdropFromFile,
  NOT_A_PICTURE,
  PALETTES,
  TRANSPARENCY,
  useBackdrop,
  useThemePalettes,
  useThemePreference,
  type ThemeMode,
  type ThemePreference,
} from '@/lib/theme';
import { Button, ConfirmDialog, SegmentedControl, type Segment, type ShowToast } from '@/ui';

/**
 * „Einstellungen › Darstellung“: light or dark (the same choice as in the account menu), the theme
 * within each, and a background picture lying blurred behind everything – all in this browser.
 */

const MODES: readonly Segment<ThemePreference>[] = [
  { value: 'light', label: 'Hell', icon: 'lightMode' },
  { value: 'system', label: 'System', icon: 'desktopWindows' },
  { value: 'dark', label: 'Dunkel', icon: 'darkMode' },
];

/** A theme's canvas as a dot before its name. */
function Swatch({ mode, palette }: { mode: ThemeMode; palette: string }) {
  const color = (THEME_CANVAS[mode] as Record<string, string>)[palette];
  return (
    <span
      aria-hidden
      className="size-3.5 shrink-0 rounded-full ring-hairline-strong"
      style={{ backgroundColor: color }}
    />
  );
}

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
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

/** Hell | System | Dunkel, then the theme within light and within dark. */
export function ThemeChoice() {
  const [preference, setPreference] = useThemePreference();
  const [palettes, setPalette] = useThemePalettes();
  const darkSegments = PALETTES.dark.map((each) => ({
    ...each,
    lead: <Swatch mode="dark" palette={each.value} />,
  }));
  const lightSegments = PALETTES.light.map((each) => ({
    ...each,
    lead: <Swatch mode="light" palette={each.value} />,
  }));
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
      <Row title="Theme hell" hint="Die Farbe der Flächen, wenn es hell ist – in diesem Browser">
        <SegmentedControl
          label="Theme hell"
          segments={lightSegments}
          value={palettes.light}
          onChange={(next) => setPalette('light', next)}
        />
      </Row>
      <Row title="Theme dunkel" hint="Die Farbe der Flächen, wenn es dunkel ist – in diesem Browser">
        <SegmentedControl
          label="Theme dunkel"
          segments={darkSegments}
          value={palettes.dark}
          onChange={(next) => setPalette('dark', next)}
        />
      </Row>
    </>
  );
}

/** „Hintergrundbild“: pick, swap or delete it, and how much of it shows („Transparenz“). */
export function BackdropChoice({ onNotify }: { onNotify: ShowToast }) {
  const { image, transparency, setImage, setTransparency } = useBackdrop();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const picked = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const picture = await backdropFromFile(file);
      if (!setImage(picture))
        onNotify(
          'Das Bild passt nicht in den Speicher dieses Browsers – es bleibt nur, bis du die Seite verlässt.',
          'danger',
        );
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
