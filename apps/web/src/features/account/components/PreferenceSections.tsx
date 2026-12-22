import { useEffect, useId, useState } from 'react';
import type { AccentColor } from '@slider/shared';
import { useUpdateMe } from '@/lib/api';
import {
  AppMark,
  cloudBridge,
  SIDEBAR_KEY,
  SIDEBAR_STATES,
  useStoredChoice,
  type AppName,
  type AppWhere,
  type CloudApps,
  type PlacedApp,
} from '@/features/cloud';
import { APP_NAMES } from '@/lib/apps';
import { storeKeyHints, useKeyHints } from '@/lib/preferences/key-hints';
import { storeMotionMs, useMotionMs, type MotionMs } from '@/lib/preferences/motion-ms';
import { readPageAlign, storePageAlign, type PageAlign } from '@/lib/preferences/page-align';
import { writeString } from '@/lib/storage';
import { readViewDefault, VIEW_DEFAULT_KEY, type ViewDefault } from '@/lib/view-choice';
import { SegmentedControl } from '@/components/segmented-control';
import { Switch } from '@/components/ui/switch';
import { SettingGroup, SettingRow } from '@/components/setting-rows';
import { ColorSwatches } from '@/components/color-swatches';
import { type ShowToast } from '@/lib/toast';

/** Sections of `/einstellungen`: your colour, how lists and pages show, where apps open. */

// ── Colour ──────────────────────────────────────────────────────────────────

/**
 * "Deine Farbe": pins, lines and drawings of your comments. Saved to the account (also the
 * comments you already wrote), the same as the picker on your avatar in the viewer.
 */
export function ColorPicker({ color, onNotify }: { color: AccentColor; onNotify: ShowToast }) {
  const updateMe = useUpdateMe();
  const labelId = useId();
  const shown = updateMe.isPending ? (updateMe.variables.color ?? color) : color;
  const pick = (next: AccentColor) => {
    if (next === shown) return;
    updateMe.mutate(
      { color: next },
      { onError: () => onNotify('Farbe konnte nicht gespeichert werden.', 'danger') },
    );
  };

  return (
    <SettingRow label="Deine Farbe" labelId={labelId}>
      <ColorSwatches
        value={shown}
        onChange={pick}
        labelledBy={labelId}
        disabled={updateMe.isPending}
      />
    </SettingRow>
  );
}

const VIEW_DEFAULT_SEGMENTS = [
  { value: 'auto', label: 'Automatisch' },
  { value: 'list', label: 'Liste' },
  { value: 'tiles', label: 'Kacheln' },
] as const satisfies readonly { value: ViewDefault; label: string }[];

/**
 * How every page with „Liste“ / „Kacheln“ opens, in this browser (`useViewChoice`): as one had it
 * there last, or always as rows or tiles – switched on a page, it stays so until one leaves it.
 */
export function ViewDefaultChoice() {
  const [choice, setChoice] = useState(readViewDefault);
  const pick = (next: ViewDefault) => {
    setChoice(next);
    writeString(VIEW_DEFAULT_KEY, next);
  };
  return (
    <SettingRow label="Liste oder Kacheln">
      <SegmentedControl
        label="Liste oder Kacheln"
        segments={VIEW_DEFAULT_SEGMENTS}
        value={choice}
        onChange={pick}
      />
    </SettingRow>
  );
}

const PAGE_ALIGN_SEGMENTS = [
  { value: 'screen', label: 'Fenstermitte' },
  { value: 'center', label: 'Flächenmitte' },
  { value: 'left', label: 'Linksbündig' },
] as const satisfies readonly { value: PageAlign; label: string }[];

/**
 * Where a page stands in a window wider than it (`usePageScale`), in this browser: in the middle of
 * the window (the text stays put as the side bar folds), in the middle of the room beside the side
 * bar, or left under its title. Never larger than its own size either way.
 */
export function PageAlignChoice() {
  const [choice, setChoice] = useState(readPageAlign);
  const pick = (next: PageAlign) => {
    setChoice(next);
    storePageAlign(next);
  };
  return (
    <SettingRow label="Seiten ausrichten">
      <SegmentedControl
        label="Seiten ausrichten"
        segments={PAGE_ALIGN_SEGMENTS}
        value={choice}
        onChange={pick}
      />
    </SettingRow>
  );
}

/** „⇧⌘F“ and the like in a field or a button while hovered (`Kbd`): shown unless turned off here. */
export function KeyHintsChoice() {
  const switchId = useId();
  const on = useKeyHints();
  return (
    <SettingRow label="Tastaturkürzel anzeigen" controlId={switchId}>
      <Switch id={switchId} isSelected={on} onChange={storeKeyHints} />
    </SettingRow>
  );
}

const MOTION_SEGMENTS = [
  { value: '150', label: '150 ms' },
  { value: '300', label: '300 ms' },
  { value: '500', label: '500 ms' },
  { value: '750', label: '750 ms' },
] as const satisfies readonly { value: `${MotionMs}`; label: string }[];

/** How long the app's own movements take (`useMotionMs`), in this browser. */
export function MotionChoice() {
  const ms = useMotionMs();
  return (
    <SettingRow label="Animationsdauer">
      <SegmentedControl
        label="Animationsdauer"
        segments={MOTION_SEGMENTS}
        value={`${ms}`}
        onChange={(next) => storeMotionMs(Number(next) as MotionMs)}
      />
    </SettingRow>
  );
}

const SIDEBAR_SEGMENTS = [
  { value: 'open', label: 'Ausgeklappt' },
  { value: 'icons', label: 'Eingeklappt' },
] as const satisfies readonly { value: (typeof SIDEBAR_STATES)[number]; label: string }[];

/** The side bar with names or as icons alone – one for both apps, as its own button sets it. */
export function SidebarChoice() {
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');
  return (
    <SettingRow label="Seitenleiste">
      <SegmentedControl
        label="Seitenleiste"
        segments={SIDEBAR_SEGMENTS}
        value={sidebar}
        onChange={setSidebar}
      />
    </SettingRow>
  );
}

// ── Apps ────────────────────────────────────────────────────────────────────

const PLACED_APPS: readonly (PlacedApp & AppName)[] = ['sender'];

/**
 * Workspace's desktop app only: where Sender's pages open – a tab of that window with the whole
 * app in it, or its own app, where that is installed (desktop/cloud/main.mjs keeps it, per
 * computer). Without the app there is nothing to pick: its pages open in Workspace.
 */
export function AppsSection() {
  const [apps, setApps] = useState<CloudApps | null>(null);
  useEffect(() => {
    let live = true;
    void cloudBridge()
      ?.apps?.()
      .then((said) => {
        if (live && said) setApps(said);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!apps) return null;
  const pick = (app: PlacedApp, where: AppWhere) => {
    const now = apps[app];
    if (now) setApps({ ...apps, [app]: { ...now, where } });
    void cloudBridge()
      ?.setApp?.(app, where)
      .then((said) => {
        if (said) setApps(said);
      })
      .catch(() => undefined);
  };
  return (
    <SettingGroup id="apps" title="Apps">
      {PLACED_APPS.flatMap((app) => {
        const placed = apps[app];
        // An older desktop app does not place this one yet: nothing to pick.
        if (!placed) return [];
        const name = APP_NAMES[app];
        const label = `${name} öffnen`;
        return [
          <SettingRow
            key={app}
            label={
              <>
                <AppMark app={app} width={16} />
                {label}
              </>
            }
          >
            {placed.installed ? (
              <SegmentedControl<AppWhere>
                label={label}
                segments={[
                  { value: 'tab', label: `In ${APP_NAMES.cloud}` },
                  { value: 'own', label: 'Als eigene App' },
                ]}
                value={placed.where}
                onChange={(where) => pick(app, where)}
              />
            ) : (
              <span className="text-sm text-muted-foreground">
                In {APP_NAMES.cloud}, die App ist nicht installiert
              </span>
            )}
          </SettingRow>,
        ];
      })}
    </SettingGroup>
  );
}
