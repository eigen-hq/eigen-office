import { useEffect, useId, useState } from 'react';
import type { AccentColor } from '@slider/shared';
import { useUpdateMe } from '@/lib/api';
import {
  AppMark,
  cloudBridge,
  type AppName,
  type AppWhere,
  type CloudApps,
  type PlacedApp,
} from '@/features/cloud';
import { storeKeyHints, useKeyHints } from '@/lib/preferences/key-hints';
import { storeMotionMs, useMotionMs, type MotionMs } from '@/lib/preferences/motion-ms';
import { readPageAlign, storePageAlign, type PageAlign } from '@/lib/preferences/page-align';
import { writeString } from '@/lib/storage';
import { readViewDefault, VIEW_DEFAULT_KEY, type ViewDefault } from '@/lib/view-choice';
import { SegmentedControl } from '@/components/segmented-control';
import { Switch } from '@/components/ui/switch';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '@/components/ui/field';
import { ColorSwatches } from '@/components/color-swatches';
import { type ShowToast } from '@/lib/toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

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
    <Field>
      <FieldContent>
        <FieldTitle id={labelId}>Deine Farbe</FieldTitle>
        <FieldDescription>
          Für deine Markierungen, Linien und Zeichnungen – alle sehen sie so.
        </FieldDescription>
      </FieldContent>
      <ColorSwatches
        value={shown}
        onChange={pick}
        labelledBy={labelId}
        disabled={updateMe.isPending}
        className="flex-wrap"
      />
    </Field>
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
    <Field orientation="responsive">
      <FieldContent>
        <FieldTitle>Liste oder Kacheln</FieldTitle>
        <FieldDescription>
          Wie sich jede Seite öffnet, in diesem Browser – automatisch so, wie du sie dort zuletzt
          hattest
        </FieldDescription>
      </FieldContent>
      <SegmentedControl
        label="Liste oder Kacheln"
        segments={VIEW_DEFAULT_SEGMENTS}
        value={choice}
        onChange={pick}
      />
    </Field>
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
    <Field orientation="responsive">
      <FieldContent>
        <FieldTitle>Seiten im breiten Fenster</FieldTitle>
        <FieldDescription>
          In der Mitte des Fensters, sodass der Text beim Ein- und Ausklappen der Seitenleiste
          stehen bleibt, in der Mitte der Fläche daneben oder links – in diesem Browser
        </FieldDescription>
      </FieldContent>
      <SegmentedControl
        label="Seiten im breiten Fenster"
        segments={PAGE_ALIGN_SEGMENTS}
        value={choice}
        onChange={pick}
      />
    </Field>
  );
}

/** „⇧⌘F“ and the like in a field or a button while hovered (`Kbd`): shown unless turned off here. */
export function KeyHintsChoice() {
  const switchId = useId();
  const on = useKeyHints();
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={switchId}>Tastaturkürzel anzeigen</FieldLabel>
        <FieldDescription id={`${switchId}-description`}>
          Hinweise wie ⌘F oder ⇧⌘F, wenn man über Felder und Knöpfe fährt – in diesem Browser
        </FieldDescription>
      </FieldContent>
      <Switch
        id={switchId}
        isSelected={on}
        onChange={storeKeyHints}
        aria-describedby={`${switchId}-description`}
      />
    </Field>
  );
}

const MOTION_SEGMENTS = [
  { value: '0', label: 'Aus' },
  { value: '200', label: 'Schnell' },
  { value: '400', label: 'Normal' },
  { value: '700', label: 'Langsam' },
] as const satisfies readonly { value: `${MotionMs}`; label: string }[];

/** How long the app's own movements take (`useMotionMs`), in this browser. */
export function MotionChoice() {
  const ms = useMotionMs();
  return (
    <Field orientation="responsive">
      <FieldContent>
        <FieldTitle>Animationsdauer</FieldTitle>
        <FieldDescription>
          Wie lange Zeilen ein- und ausfahren und Listen gleiten: schnell 200 ms, normal 400 ms,
          langsam 700 ms – in diesem Browser
        </FieldDescription>
      </FieldContent>
      <SegmentedControl
        label="Animationsdauer"
        segments={MOTION_SEGMENTS}
        value={`${ms}`}
        onChange={(next) => storeMotionMs(Number(next) as MotionMs)}
      />
    </Field>
  );
}

// ── Apps ────────────────────────────────────────────────────────────────────

const APP_ROWS: { app: PlacedApp & AppName; name: string; what: string }[] = [
  { app: 'sender', name: 'Sender', what: 'Nachrichten' },
];

/**
 * Cloud's app only: where each app's pages open – in Cloud, a tab of that window with the whole
 * app in it, or in the app of its own, where that is installed (desktop/cloud/main.mjs keeps
 * it, per computer). Without the app there is nothing to pick: its pages open in Cloud.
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
    <Card id="apps" role="region" aria-label="Apps" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Apps
        </CardTitle>
        <CardDescription>
          Wo sich Nachrichten öffnen. In Cloud heißt in einem Tab dieses Fensters, mit allem, was
          die App kann. Gilt für diesen Computer.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <FieldGroup>
          {APP_ROWS.flatMap(({ app, name, what }) => {
            const placed = apps[app];
            // An older Cloud app does not place this one yet: nothing to pick.
            if (!placed) return [];
            return [
              <Field key={app} orientation="responsive">
                <FieldContent>
                  <FieldTitle>
                    <AppMark app={app} width={18} />
                    {what}
                  </FieldTitle>
                  <FieldDescription>
                    {placed.installed
                      ? `In Cloud oder in ${name}`
                      : `Öffnen sich in Cloud, ${name} ist nicht installiert`}
                  </FieldDescription>
                </FieldContent>
                {placed.installed && (
                  <SegmentedControl<AppWhere>
                    label={`${what} öffnen`}
                    segments={[
                      { value: 'tab', label: 'In Cloud' },
                      { value: 'own', label: `In ${name}` },
                    ]}
                    value={placed.where}
                    onChange={(where) => pick(app, where)}
                  />
                )}
              </Field>,
            ];
          })}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
