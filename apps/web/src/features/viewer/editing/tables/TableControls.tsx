import {
  MAX_SLIDE_TABLE_COLUMNS,
  tableHasMerged,
  type EditableElement,
  type SlideOperation,
  type TableLine,
  type TablePaint,
  type VerticalAlign,
} from '@slider/shared';
import { IconButton, NumberField, SegmentedControl, Toggle, type IconName } from '@/ui';
import { useDeckColors } from '../colors/useDeckColors';
import { ColorField } from '../colors/ColorPalette';
import { useEditing } from '../editing-context';
import { newEditId } from '../new-id';
import { Line, TextControls } from '../StyleControls';
import { TextAlignGrid, type Across } from '../TextAlignGrid';
import { headerSwitched } from './table-look';
import { cellLines, placedCellOf, placedCells } from './table-cells';

type Lines = 'all' | 'outer' | 'none';

const LINES: { value: Lines; label: string; icon: IconName; iconOnly: true }[] = [
  { value: 'all', label: 'Alle Linien', icon: 'tableChart', iconOnly: true },
  { value: 'outer', label: 'Nur außen', icon: 'borderOuter', iconOnly: true },
  { value: 'none', label: 'Keine Linien', icon: 'borderClear', iconOnly: true },
];

/** A line of a table drawn when there is none yet to take its look from (1 pt, black). */
const NEW_LINE: TableLine = { color: '#000000', width: 1 };

/**
 * The table tab („Tabelle“): its rows and columns, its header row, and of the cells picked (typed
 * in, ⇧-clicked; else all of them) their area, lines and alignment. Typed in a cell, that cell's
 * text has the text's controls on top.
 */
export function TableControls({ element, table }: { element: EditableElement; table: TablePaint }) {
  const editing = useEditing();
  const { colors, fromTemplate } = useDeckColors();
  const pick = editing.cell?.elementId === element.id ? editing.cell : null;
  const typing = pick !== null && editing.textEditing === element.id;
  const every = placedCells(table).flatMap(({ cell }) => (cell.id ? [cell.id] : []));
  const cellIds = pick && pick.cellIds.length > 0 ? pick.cellIds : every;
  const cells = cellIds.flatMap((id) => {
    const placed = placedCellOf(table, id);
    return placed ? [placed] : [];
  });
  const first = cells[0]?.cell;
  const typed = typing && first?.typable ? first : null;
  const merged = tableHasMerged(table);
  const apply = (operations: SlideOperation[], coalesce?: string) =>
    void editing.apply(operations, coalesce ? { coalesce: `${coalesce}:${element.id}` } : {});
  const set = (
    change: Omit<
      Extract<SlideOperation, { type: 'setTableCells' }>,
      'type' | 'elementId' | 'cellIds'
    >,
    coalesce?: string,
  ) => apply([{ type: 'setTableCells', elementId: element.id, cellIds, ...change }], coalesce);

  // Rows and columns: next to the cell picked, else after the last (before the first).
  const rowCount = table.rows.length;
  const colCount = table.columns.length;
  const anchor = pick?.cellIds[0];
  const insert = (axis: 'row' | 'column', side: 'before' | 'after') => {
    const edge = side === 'after' ? table.rows.at(-1)?.cells.at(-1) : table.rows[0]?.cells[0];
    const cellId = anchor ?? edge?.id;
    if (!cellId) return;
    const count = axis === 'row' ? colCount : rowCount;
    apply([
      {
        type: 'insertTableLine',
        elementId: element.id,
        axis,
        cellId,
        side,
        cellIds: Array.from({ length: count }, () => newEditId()),
      },
    ]);
  };
  const remove = (axis: 'row' | 'column') => {
    if (!anchor) return;
    // Its text goes with it: typing in it ends.
    editing.pickCell(null);
    apply([{ type: 'deleteTableLine', elementId: element.id, axis, cellId: anchor }]);
  };
  // (As many rows as columns at most: a column's new cells are one operation's.)
  const canAdd = () =>
    !merged && rowCount < MAX_SLIDE_TABLE_COLUMNS && colCount < MAX_SLIDE_TABLE_COLUMNS;
  const canRemove = (axis: 'row' | 'column') =>
    !merged && !!anchor && (axis === 'row' ? rowCount : colCount) > 1;
  const lineTitle = merged ? 'Nicht bei verbundenen Zellen' : undefined;

  // The picked cells' lines: none at all, only round them, or between them too.
  const { lines, first: drawn } = cellLines(table, cells);
  const line: TableLine = drawn ? { color: drawn.color, width: drawn.width } : NEW_LINE;
  const setLines = (which: Lines, look: TableLine, coalesce?: string) =>
    which === 'outer'
      ? apply(
          [
            {
              type: 'setTableCells',
              elementId: element.id,
              cellIds,
              lines: { which: 'none', line: look },
            },
            {
              type: 'setTableCells',
              elementId: element.id,
              cellIds,
              lines: { which: 'outer', line: look },
            },
          ],
          coalesce,
        )
      : set({ lines: { which, line: look } }, coalesce);

  const aligns = new Set(first?.live.paragraphs.map((paragraph) => paragraph.align));
  const across = aligns.size === 1 ? [...aligns][0]! : null;
  const fill = first?.live.fill ?? null;
  const scope = pick
    ? cellIds.length === 1
      ? 'Diese Zelle'
      : `${cellIds.length} Zellen`
    : 'Alle Zellen';

  return (
    <div className="flex flex-col gap-3">
      {typed && <TextControls element={element} live={typed.live} cellId={typed.id} />}
      <div className="flex flex-col gap-1.5">
        <Line label="Zeile">
          <IconButton
            icon="arrowUpward"
            label="Zeile darüber einfügen"
            size="compact"
            disabled={!canAdd()}
            title={lineTitle}
            onClick={() => insert('row', 'before')}
          />
          <IconButton
            icon="arrowDownward"
            label="Zeile darunter einfügen"
            size="compact"
            disabled={!canAdd()}
            title={lineTitle}
            onClick={() => insert('row', 'after')}
          />
          <IconButton
            icon="delete"
            label="Zeile löschen"
            size="compact"
            disabled={!canRemove('row')}
            title={anchor ? lineTitle : 'Erst in eine Zelle klicken'}
            onClick={() => remove('row')}
          />
        </Line>
        <Line label="Spalte">
          <IconButton
            icon="arrowBack"
            label="Spalte links einfügen"
            size="compact"
            disabled={!canAdd()}
            title={lineTitle}
            onClick={() => insert('column', 'before')}
          />
          <IconButton
            icon="arrowForward"
            label="Spalte rechts einfügen"
            size="compact"
            disabled={!canAdd()}
            title={lineTitle}
            onClick={() => insert('column', 'after')}
          />
          <IconButton
            icon="delete"
            label="Spalte löschen"
            size="compact"
            disabled={!canRemove('column')}
            title={anchor ? lineTitle : 'Erst in eine Zelle klicken'}
            onClick={() => remove('column')}
          />
        </Line>
        <Toggle
          size="sm"
          label="Kopfzeile"
          checked={!!table.header}
          onChange={(on) => apply([headerSwitched(element, table, on, colors, fromTemplate)])}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-fg">{scope}</span>
        <Line label="Füllung">
          <IconButton
            icon="formatColorReset"
            label="Keine Füllung"
            size="compact"
            active={fill === null}
            onClick={() => fill !== null && set({ fill: null })}
          />
          <ColorField
            label="Füllfarbe"
            value={fill ?? '#ffffff'}
            onChange={(color) => set({ fill: color }, 'cell-fill')}
          />
        </Line>
        <Line label="Linien">
          <SegmentedControl<Lines>
            segments={LINES}
            value={lines}
            onChange={(which) => setLines(which, line)}
            label="Linien der Zellen"
            size="sm"
          />
        </Line>
        {lines !== 'none' && (
          <Line label="Stärke und Farbe">
            <NumberField
              label="Linienstärke"
              title="Linienstärke in pt"
              unit="pt"
              value={Math.round(line.width * 20) / 20}
              onChange={(width) =>
                setLines(
                  lines,
                  { ...line, width: Math.min(12, Math.max(0.25, width)) },
                  'cell-line',
                )
              }
              min={0.25}
              max={12}
              step={0.25}
              decimals={2}
            />
            <ColorField
              label="Linienfarbe"
              value={line.color}
              onChange={(color) => setLines(lines, { ...line, color }, 'cell-line')}
            />
          </Line>
        )}
        {!typed && (
          <Line label="Ausrichtung">
            <TextAlignGrid
              across={across}
              down={first?.live.verticalAlign ?? 'top'}
              onPick={(next: Across, down: VerticalAlign) =>
                set({
                  ...(next !== across && { align: next }),
                  ...(down !== first?.live.verticalAlign && { verticalAlign: down }),
                })
              }
            />
          </Line>
        )}
      </div>
    </div>
  );
}
