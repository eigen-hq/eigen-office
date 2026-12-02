import { useState } from 'react';
import { MAX_NEW_TABLE_LINES } from '@slider/shared';
import { Button, IconButton, NumberField, usePopover } from '@/ui';
import { FloatingPanel } from '../colors/ColorPalette';
import { Line } from '../StyleControls';

/*
 * „Zelle teilen“: the picked cell into rows × columns – 1 × 2 to start, as PowerPoint asks. A
 * merged cell splits along its own lines first; past them the table gets new lines.
 */

export function TableSplit({
  disabled,
  canSplit,
  onSplit,
}: {
  disabled: boolean;
  canSplit: (rows: number, cols: number) => boolean;
  onSplit: (rows: number, cols: number) => void;
}) {
  const { open, close, triggerProps, triggerRef, wrapperRef, panelRef, panelId } = usePopover({
    hasPopup: 'dialog',
  });
  const [rows, setRows] = useState(1);
  const [cols, setCols] = useState(2);
  const ok = rows * cols >= 2 && canSplit(rows, cols);
  const label = 'Zelle teilen';
  return (
    <span ref={wrapperRef} className="flex shrink-0">
      <IconButton
        {...triggerProps}
        icon="cellSplit"
        label={label}
        title={disabled ? 'Erst eine Zelle wählen' : undefined}
        size="compact"
        disabled={disabled}
        expanded={open}
      />
      {open && !disabled && (
        <FloatingPanel
          anchorRef={triggerRef}
          panelRef={panelRef}
          panelId={panelId}
          label={label}
          className="w-56"
        >
          <form
            className="flex flex-col gap-2"
            data-table-split
            onSubmit={(event) => {
              event.preventDefault();
              if (!ok) return;
              onSplit(rows, cols);
              close();
            }}
          >
            <Line label="Zeilen">
              <NumberField
                label="Zeilen"
                value={rows}
                onChange={(value) => setRows(Math.round(value))}
                min={1}
                max={MAX_NEW_TABLE_LINES}
                step={1}
              />
            </Line>
            <Line label="Spalten">
              <NumberField
                label="Spalten"
                value={cols}
                onChange={(value) => setCols(Math.round(value))}
                min={1}
                max={MAX_NEW_TABLE_LINES}
                step={1}
              />
            </Line>
            <Button type="submit" size="sm" disabled={!ok}>
              Teilen
            </Button>
          </form>
        </FloatingPanel>
      )}
    </span>
  );
}
