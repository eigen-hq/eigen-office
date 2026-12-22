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
import { APP_NAMES } from '@/lib/apps';
import { ValueChoice } from '@/components/value-choice';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { ColorSwatches } from '@/components/color-swatches';
import { type ShowToast } from '@/lib/toast';

/** Of „Einstellungen“: your colour, and where apps open. */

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
            words={label}
            label={
              <>
                <AppMark app={app} width={16} />
                {label}
              </>
            }
          >
            {placed.installed ? (
              <ValueChoice<AppWhere>
                label={label}
                segments={[
                  { value: 'tab', label: `In ${APP_NAMES.cloud}` },
                  { value: 'own', label: 'Als eigene App' },
                ]}
                value={placed.where}
                onChange={(where) => pick(app, where)}
              />
            ) : (
              <SettingValue>In {APP_NAMES.cloud}, die App ist nicht installiert</SettingValue>
            )}
          </SettingRow>,
        ];
      })}
    </SettingGroup>
  );
}
