import {
  MAX_SLIDE_TABLE_COLUMNS,
  tableWithMerge,
  tableWithSplit,
  type EditableElement,
  type MergeTableCellsOperation,
  type SlideOperation,
  type TableLine,
  type TableLinesWhich,
  type TablePaint,
  type VerticalAlign,
} from '@slider/shared';
import { IconButton } from '@/ui';
import { ColorField } from '../colors/ColorPalette';
import { useEditing } from '../editing-context';
import { newEditId } from '../new-id';
import { Line, TextControls } from '../StyleControls';
import { TextAlignGrid, type Across } from '../TextAlignGrid';
import { TableBorders } from './TableBorders';
import { TableDesigns } from './TableDesigns';
import { TableSplit } from './TableSplit';
import { cellLines, cellOver, placedCellOf, placedCells, type PlacedCell } from './table-cells';

/** A line of a table drawn when there is none yet to take its look from (1 pt, black). */
const NEW_LINE: TableLine = { color: '#000000', width: 1 };

/**
 * The merge of the picked cells (two or more): their rectangle's first cell, how many rows and
 * columns it spans – `null` when one cell or none is picked.
 */
function mergeOf(
  table: TablePaint,
  cells: readonly PlacedCell[],
): Omit<MergeTableCellsOperation, 'elementId'> | null {
  if (cells.length < 2) return null;
  const top = Math.min(...cells.map(({ row }) => row));
  const left = Math.min(...cells.map(({ cell }) => cell.col));
  const bottom = Math.max(...cells.map(({ row, cell }) => row + cell.rows));
  const right = Math.max(...cells.map(({ cell }) => cell.col + cell.cols));
  const first = cellOver(table, top, left)?.cell.id;
  return first
    ? { type: 'mergeTableCells', cellId: first, rows: bottom - top, cols: right - left }
    : null;
}

/**
 * The table tab („Tabelle“): its design and options, its rows and columns, and of the cells picked
 * (typed in, ⇧-clicked; else all of them) their area, lines, merging and alignment. Typed in a
 * cell, that cell's text has the text's controls on top.
 */
export function TableControls({ element, table }: { element: EditableElement; table: TablePaint }) {
  const editing = useEditing();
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
  const canAdd = () => rowCount < MAX_SLIDE_TABLE_COLUMNS && colCount < MAX_SLIDE_TABLE_COLUMNS;
  const canRemove = (axis: 'row' | 'column') =>
    !!anchor && (axis === 'row' ? rowCount : colCount) > 1;
  const needsCell = anchor ? undefined : 'Erst in eine Zelle klicken';

  // The picked cells' lines: none at all, only round them, or between them too. Shown only
  // round them stays so when the look changes (all others off first).
  const { lines, first: drawn } = cellLines(table, cells);
  const line: TableLine = drawn
    ? {
        color: drawn.color,
        width: Math.min(12, Math.max(0.25, drawn.width)),
        ...((drawn.dash === 'dash' || drawn.dash === 'dot') && { dash: drawn.dash }),
      }
    : NEW_LINE;
  const setLines = (which: TableLinesWhich, look: TableLine, coalesce?: string) =>
    which === 'outer' && lines === 'outer' && coalesce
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

  // Merging: the picked cells' rectangle into its first cell (two or more picked).
  const merge = mergeOf(table, cells);
  const canMerge = merge !== null && tableWithMerge(table, { ...merge, elementId: element.id });
  const one = cells.length === 1 ? cells[0]!.cell : null;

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
        <Line label="Formatvorlage">
          <TableDesigns element={element} table={table} apply={(operations) => apply(operations)} />
        </Line>
        <Line label="Zeile">
          <IconButton
            icon="arrowUpward"
            label="Zeile darüber einfügen"
            size="compact"
            disabled={!canAdd()}
            onClick={() => insert('row', 'before')}
          />
          <IconButton
            icon="arrowDownward"
            label="Zeile darunter einfügen"
            size="compact"
            disabled={!canAdd()}
            onClick={() => insert('row', 'after')}
          />
          <IconButton
            icon="delete"
            label="Zeile löschen"
            size="compact"
            disabled={!canRemove('row')}
            title={needsCell}
            onClick={() => remove('row')}
          />
        </Line>
        <Line label="Spalte">
          <IconButton
            icon="arrowBack"
            label="Spalte links einfügen"
            size="compact"
            disabled={!canAdd()}
            onClick={() => insert('column', 'before')}
          />
          <IconButton
            icon="arrowForward"
            label="Spalte rechts einfügen"
            size="compact"
            disabled={!canAdd()}
            onClick={() => insert('column', 'after')}
          />
          <IconButton
            icon="delete"
            label="Spalte löschen"
            size="compact"
            disabled={!canRemove('column')}
            title={needsCell}
            onClick={() => remove('column')}
          />
        </Line>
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
        <Line label="Rahmenlinien">
          <TableBorders drawn={line} shown={lines} onLines={setLines} />
        </Line>
        <Line label="Zellen">
          <IconButton
            icon="cellMerge"
            label="Zellen verbinden"
            title={canMerge ? undefined : 'Erst mehrere Zellen mit ⇧ wählen'}
            size="compact"
            disabled={!canMerge}
            onClick={() => {
              if (!merge) return;
              editing.pickCell({ elementId: element.id, cellIds: [merge.cellId] });
              apply([{ ...merge, elementId: element.id }]);
            }}
          />
          <TableSplit
            disabled={!one?.id}
            canSplit={(rows, cols) =>
              !!one?.id &&
              tableWithSplit(table, {
                type: 'splitTableCell',
                elementId: element.id,
                cellId: one.id,
                rows,
                cols,
                cellIds: Array.from({ length: rows * cols - 1 }, (_, n) => `sl-check-${n}`),
              }) !== null
            }
            onSplit={(rows, cols) =>
              one?.id &&
              apply([
                {
                  type: 'splitTableCell',
                  elementId: element.id,
                  cellId: one.id,
                  rows,
                  cols,
                  cellIds: Array.from({ length: rows * cols - 1 }, () => newEditId()),
                },
              ])
            }
          />
        </Line>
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
