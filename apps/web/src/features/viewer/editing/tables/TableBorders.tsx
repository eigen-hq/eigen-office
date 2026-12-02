import { useState } from 'react';
import type { TableLine, TableLinesWhich } from '@slider/shared';
import { IconButton, NumberField, SegmentedControl, usePopover, type IconName } from '@/ui';
import { ColorField, FloatingPanel } from '../colors/ColorPalette';
import { Line } from '../StyleControls';

/*
 * The picked cells' lines („Rahmenlinien“): one button in the table tab opening how a line
 * looks – solid, dashed or dotted, its width and colour – and which lines take it: all, round
 * the cells, between them, one side, or none. A look changed sets the lines the cells show anew.
 */

type Dash = 'solid' | 'dash' | 'dot';

const DASHES: { value: Dash; label: string; icon: IconName; iconOnly: true }[] = [
  { value: 'solid', label: 'Durchgezogen', icon: 'lineSolid', iconOnly: true },
  { value: 'dash', label: 'Gestrichelt', icon: 'lineDashed', iconOnly: true },
  { value: 'dot', label: 'Gepunktet', icon: 'lineDotted', iconOnly: true },
];

const SIDES: { which: TableLinesWhich; label: string; icon: IconName }[] = [
  { which: 'all', label: 'Alle Rahmenlinien', icon: 'borderAll' },
  { which: 'outer', label: 'Rahmenlinien außen', icon: 'borderOuter' },
  { which: 'inner', label: 'Rahmenlinien innen', icon: 'borderInner' },
  { which: 'innerH', label: 'Innen waagrecht', icon: 'borderHorizontal' },
  { which: 'innerV', label: 'Innen senkrecht', icon: 'borderVertical' },
  { which: 'top', label: 'Rahmenlinie oben', icon: 'borderTop' },
  { which: 'bottom', label: 'Rahmenlinie unten', icon: 'borderBottom' },
  { which: 'left', label: 'Rahmenlinie links', icon: 'borderLeft' },
  { which: 'right', label: 'Rahmenlinie rechts', icon: 'borderRight' },
  { which: 'none', label: 'Keine Rahmenlinien', icon: 'borderClear' },
];

export function TableBorders({
  drawn,
  shown,
  onLines,
}: {
  /** The look of the first line the picked cells show (none: 1 pt black). */
  drawn: TableLine;
  /** Which of their lines they show: all, only round them, none. */
  shown: 'all' | 'outer' | 'none';
  onLines: (which: TableLinesWhich, line: TableLine, coalesce?: string) => void;
}) {
  const { open, triggerProps, triggerRef, wrapperRef, panelRef, panelId } = usePopover({
    hasPopup: 'dialog',
  });
  // The look picked before a side takes it (the cells showing none yet).
  const [own, setOwn] = useState<TableLine | null>(null);
  const line = shown === 'none' ? (own ?? drawn) : drawn;
  const change = (next: TableLine) => {
    setOwn(next);
    if (shown !== 'none') onLines(shown, next, 'cell-line');
  };
  const label = 'Rahmenlinien';
  return (
    <span ref={wrapperRef} className="flex shrink-0">
      <IconButton
        {...triggerProps}
        icon={shown === 'none' ? 'borderClear' : shown === 'all' ? 'borderAll' : 'borderOuter'}
        label={label}
        size="compact"
        expanded={open}
      />
      {open && (
        <FloatingPanel
          anchorRef={triggerRef}
          panelRef={panelRef}
          panelId={panelId}
          label={label}
          className="w-64"
        >
          <div className="flex flex-col gap-2" data-table-borders>
            <Line label="Linie">
              <SegmentedControl<Dash>
                segments={DASHES}
                value={line.dash ?? 'solid'}
                onChange={(dash) => {
                  const { dash: _dash, ...rest } = line;
                  change(dash === 'solid' ? rest : { ...rest, dash });
                }}
                label="Linienart"
                size="sm"
              />
            </Line>
            <Line label="Stärke und Farbe">
              <NumberField
                label="Linienstärke"
                title="Linienstärke in pt"
                unit="pt"
                value={Math.round(line.width * 20) / 20}
                onChange={(width) =>
                  change({ ...line, width: Math.min(12, Math.max(0.25, width)) })
                }
                min={0.25}
                max={12}
                step={0.25}
                decimals={2}
              />
              <ColorField
                label="Linienfarbe"
                value={line.color}
                onChange={(color) => change({ ...line, color })}
              />
            </Line>
            <div className="grid grid-cols-5 gap-1">
              {SIDES.map(({ which, label: name, icon }) => (
                <IconButton
                  key={which}
                  icon={icon}
                  label={name}
                  size="compact"
                  onClick={() => onLines(which, line)}
                />
              ))}
            </div>
          </div>
        </FloatingPanel>
      )}
    </span>
  );
}
