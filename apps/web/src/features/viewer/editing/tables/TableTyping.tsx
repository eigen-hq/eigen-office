import { tableHasMerged, type EditableElement, type Point, type TablePaint } from '@slider/shared';
import { LiveElementView } from '@slider/render';
import type { MouseEvent } from 'react';
import { useEditing } from '../editing-context';
import { InlineTextEditor } from '../live/InlineTextEditor';
import { newEditId } from '../new-id';
import {
  cellAt,
  cellBox,
  cellsBetween,
  cellToward,
  placedCellOf,
  type CellWay,
} from './table-cells';

/** The most rows ⇥ in the last cell adds a row up to (as `MAX_NEW_TABLE_LINES` adds at once). */
const MOST_ROWS = 64;

const boxStyle = (box: { x: number; y: number; w: number; h: number }) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});

/**
 * Typing in a table's cell (`Editing.cell`, the table typed in): the cell's text typable over its
 * drawing (laid out there unseen), the other cells a click away – ⇧-click picks the cells
 * between. ⇥ / ⇧⇥ and the arrows off a text's edge go on in the next cell; ⇥ in the last one
 * adds a row.
 */
export function TableTyping({
  element,
  table,
  pointOf,
}: {
  element: EditableElement;
  table: TablePaint;
  /** A click's point on the slide (fractions of the page). */
  pointOf: (event: { clientX: number; clientY: number }) => Point | null;
}) {
  const editing = useEditing();
  const pick = editing.cell;
  const cellId = pick?.elementId === element.id ? pick.cellIds[0] : undefined;
  const placed = cellId === undefined ? null : placedCellOf(table, cellId);

  const leave = (way: CellWay) => {
    if (cellId === undefined) return;
    const next = cellToward(table, cellId, way);
    const fromStart = way === 'right' || way === 'down';
    if (next?.cell.id) {
      editing.pickCell(
        { elementId: element.id, cellIds: [next.cell.id], ...(fromStart && { at: 'start' }) },
        true,
      );
      return;
    }
    // ⇥ in the last cell: a row more, typed on in its first cell.
    const last = table.rows.at(-1)?.cells[0]?.id;
    if (way !== 'next' || !last || tableHasMerged(table) || table.rows.length >= MOST_ROWS) return;
    const cellIds = table.columns.map(() => newEditId());
    void editing.apply([
      {
        type: 'insertTableLine',
        elementId: element.id,
        axis: 'row',
        cellId: last,
        side: 'after',
        cellIds,
      },
    ]);
    editing.pickCell({ elementId: element.id, cellIds: [cellIds[0]!] }, true);
  };

  /** A click on the table while typing in it: typed on in the cell clicked, ⇧ picks a range. */
  const onCellClick = (event: MouseEvent) => {
    event.stopPropagation();
    const point = pointOf(event);
    const under = point && cellAt(element.bbox, table, point);
    if (!under?.cell.id || !under.cell.typable) return;
    if (event.shiftKey && cellId !== undefined) {
      editing.pickCell({
        elementId: element.id,
        cellIds: cellsBetween(table, cellId, under.cell.id),
      });
      return;
    }
    editing.pickCell(
      { elementId: element.id, cellIds: [under.cell.id] },
      { x: event.clientX, y: event.clientY },
    );
  };

  return (
    <>
      <div
        aria-hidden
        className="absolute"
        style={{ ...boxStyle(element.bbox), zIndex: 'var(--z-typing)', pointerEvents: 'auto' }}
        onClick={onCellClick}
        onDoubleClick={(event) => event.stopPropagation()}
      />
      {placed?.cell.typable && cellId !== undefined && (
        <LiveElementView
          key={cellId}
          element={{
            ...element,
            kind: 'text',
            bbox: cellBox(element.bbox, table, placed),
            rotation: 0,
            tilt: null,
            paint: undefined,
            live: placed.cell.live,
          }}
          live={placed.cell.live}
          textOnly
          style={{ zIndex: 'var(--z-typing)', pointerEvents: 'auto', willChange: 'transform' }}
        >
          <InlineTextEditor
            key={cellId}
            elementId={element.id}
            cellId={cellId}
            live={placed.cell.live}
            fromStart={pick?.at === 'start'}
            onLeave={leave}
          />
        </LiveElementView>
      )}
    </>
  );
}

/** Cells picked together (⇧-click), not typed in: tinted, what the panel formats. */
export function PickedCells({ element, table }: { element: EditableElement; table: TablePaint }) {
  const editing = useEditing();
  const pick = editing.cell;
  if (pick?.elementId !== element.id || editing.textEditing === element.id) return null;
  return (
    <>
      {pick.cellIds.map((id) => {
        const placed = placedCellOf(table, id);
        if (!placed) return null;
        return (
          <span
            key={id}
            aria-hidden
            className="pointer-events-none absolute bg-(--edit-tint)"
            style={boxStyle(cellBox(element.bbox, table, placed))}
          />
        );
      })}
    </>
  );
}
