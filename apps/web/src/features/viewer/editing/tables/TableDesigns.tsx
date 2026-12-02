import {
  tableLookAt,
  tableOptionsOf,
  tablePlaceOf,
  type EditableElement,
  type SlideOperation,
  type TableDesign,
  type TableOptions,
  type TablePaint,
} from '@slider/shared';
import { cn, Toggle, usePopover } from '@/ui';
import { FloatingPanel } from '../colors/ColorPalette';
import { useDeckColors } from '../colors/useDeckColors';
import { accentOf, designOfLook, tableDesigns, tableTextColor } from './table-look';

/*
 * A table's design and options („Formatvorlage“): one button in the table tab showing the table
 * as it looks, opening the options („Kopfzeile“ … „Gebänderte Spalten“) and the designs of the
 * deck's colours, each a small picture of a table in it under the options set.
 */

const OPTIONS: { key: keyof TableOptions; label: string }[] = [
  { key: 'header', label: 'Kopfzeile' },
  { key: 'firstColumn', label: 'Erste Spalte' },
  { key: 'lastRow', label: 'Ergebniszeile' },
  { key: 'lastColumn', label: 'Letzte Spalte' },
  { key: 'bandRows', label: 'Gebänderte Zeilen' },
  { key: 'bandColumns', label: 'Gebänderte Spalten' },
];

/** A small table of 5 × 4 cells in a design under `options`: its areas, lines, bold places. */
function DesignPicture({
  design,
  options,
  className,
}: {
  design: TableDesign;
  options: TableOptions;
  className?: string;
}) {
  const rows = 4;
  const cols = 5;
  const w = 10;
  const h = 7;
  const cells = [];
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      const look = tableLookAt(design, tablePlaceOf(r, c, rows - 1, cols - 1, options));
      cells.push(
        <g key={`${r}-${c}`}>
          <rect
            x={c * w}
            y={r * h}
            width={w}
            height={h}
            fill={look.fill ?? '#ffffff'}
            stroke={design.line?.color ?? 'none'}
            strokeWidth={design.line ? 0.5 : 0}
          />
          <rect
            x={c * w + 2}
            y={r * h + 3}
            width={look.bold ? 6 : 5}
            height={look.bold ? 1.4 : 0.8}
            fill={look.color}
          />
        </g>,
      );
    }
  return (
    <svg
      viewBox={`-0.5 -0.5 ${cols * w + 1} ${rows * h + 1}`}
      className={cn('block', className)}
      aria-hidden
    >
      {cells}
    </svg>
  );
}

export function TableDesigns({
  element,
  table,
  apply,
}: {
  element: EditableElement;
  table: TablePaint;
  apply: (operations: SlideOperation[]) => void;
}) {
  const { colors, fromTemplate } = useDeckColors();
  const { open, triggerProps, triggerRef, wrapperRef, panelRef, panelId } = usePopover({
    hasPopup: 'dialog',
  });
  const options = tableOptionsOf(table);
  const accent = accentOf(colors, fromTemplate);
  const choices = tableDesigns(colors, fromTemplate, tableTextColor(table));
  // The table's own design, else its look as one (what switching an option keeps).
  const current = table.design ?? designOfLook(table, accent);
  const setOption = (key: keyof TableOptions, on: boolean) => {
    const next = { ...options, [key]: on };
    apply([
      table.design
        ? { type: 'setTableStyle', elementId: element.id, options: next }
        : {
            type: 'setTableStyle',
            elementId: element.id,
            options: next,
            design: current,
            changedOnly: true,
          },
    ]);
  };
  const pick = (design: TableDesign) =>
    apply([{ type: 'setTableStyle', elementId: element.id, options, design }]);
  const label = 'Formatvorlage und Optionen';
  return (
    <span ref={wrapperRef} className="flex shrink-0">
      <button
        type="button"
        {...triggerProps}
        aria-label={label}
        title={label}
        className={cn(
          'cursor-pointer overflow-hidden rounded-sm ring-1 ring-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus',
          open && 'ring-2 ring-fg ring-offset-2 ring-offset-glass-solid',
        )}
      >
        <DesignPicture design={current} options={options} className="h-6 w-9" />
      </button>
      {open && (
        <FloatingPanel
          anchorRef={triggerRef}
          panelRef={panelRef}
          panelId={panelId}
          label={label}
          className="w-72"
        >
          <div className="flex flex-col gap-3" data-table-designs>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {OPTIONS.map(({ key, label: name }) => (
                <Toggle
                  key={key}
                  size="sm"
                  label={name}
                  checked={options[key]}
                  onChange={(on) => setOption(key, on)}
                />
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-fg">Formatvorlagen</span>
              <div className="grid grid-cols-4 gap-1.5">
                {choices.map(({ label: name, design }) => (
                  <button
                    key={design.name}
                    type="button"
                    title={name}
                    aria-label={name}
                    aria-pressed={design.name === table.design?.name}
                    onClick={() => pick(design)}
                    className={cn(
                      'cursor-pointer overflow-hidden rounded-sm ring-1 ring-border hover:ring-fg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus',
                      design.name === table.design?.name &&
                        'ring-2 ring-fg ring-offset-1 ring-offset-glass-solid',
                    )}
                  >
                    <DesignPicture design={design} options={options} className="w-full" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </FloatingPanel>
      )}
    </span>
  );
}
