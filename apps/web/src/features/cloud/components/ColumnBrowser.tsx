import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readString, writeString } from '@/lib/storage';
import { BarHandle } from '@/shell/BarHandle';
import type { CloudNode } from '@slider/shared';
import { cn, highlightedRowClass, Icon, selectedRowClass } from '@/ui';
import { Marks, NameLink, RowIcon, TILES_HEAD_ROOM, useItem, type CloudItems } from './FileBrowser';

/** One column: what lies in a place; `null` while it loads, a message when it could not. */
export interface BrowserColumn {
  /** The folder it shows; the first one is the page's place. */
  id: string;
  nodes: readonly CloudNode[] | null;
  error?: string | undefined;
}

function ColumnRow({
  node,
  nodes,
  open,
  selection,
  onPick,
}: {
  node: CloudNode;
  nodes: readonly CloudNode[];
  /** Its content stands in the next column. */
  open: boolean;
  selection: CloudItems;
  onPick: (node: CloudNode) => void;
}) {
  const { selected, alone, over, props, menu } = useItem(node, selection, nodes);
  return (
    <li
      {...props}
      className={cn(
        'group relative flex h-9 shrink-0 items-center gap-2.5 rounded-control-sm pr-1.5 pl-2 transition-colors hover:bg-surface-1 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus',
        open && 'bg-surface-2',
        selected && (alone ? highlightedRowClass : selectedRowClass),
        over && 'bg-selected ring-1 ring-focus',
      )}
    >
      <RowIcon node={node} size={20} />
      <NameLink
        node={node}
        className="min-w-0 flex-1 text-body text-fg"
        onPick={onPick}
        pick={selection.pickOne}
      />
      <Marks node={node} />
      {node.kind === 'folder' && (
        <Icon
          name="chevronRight"
          size={16}
          className={cn('shrink-0', open ? 'text-fg-muted' : 'text-fg-faint')}
        />
      )}
      {menu}
    </li>
  );
}

/**
 * A place as columns side by side: a click on a folder shows what lies in it in the next
 * column, a double click goes there; a file opens as in every list. Rows pick, drag and drop
 * like the rows of a list.
 */
export function ColumnBrowser({
  columns,
  trail,
  selection,
  onPick,
  headRoom = true,
}: {
  columns: readonly BrowserColumn[];
  /** The folders opened, one per column after the first. */
  trail: readonly string[];
  selection: CloudItems;
  /** A row of column `depth` was clicked. */
  onPick: (depth: number, node: CloudNode) => void;
  /** The first row left free, as over tiles (`TILES_HEAD_ROOM`) – not if something stands above. */
  headRoom?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [widths, setWidth] = useColumnWidths();
  // A column more: it is the one to see.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTo({ left: element.scrollWidth, behavior: 'smooth' });
  }, [columns.length]);
  // Picking goes over every column at once.
  const all = columns.flatMap((column) => column.nodes ?? []);
  return (
    // On the page itself, no panel of its own, as high as the page leaves (the user, 2026-12-16):
    // only the lines between the columns – each one the handle that widens the column before it.
    // `-mb-6`: down through the page's bottom room (`CloudPage`'s pb-6), so the lines reach its
    // foot, as the side bar does.
    <div
      ref={scroller}
      className={cn('-mb-6 flex min-h-[360px] flex-1 overflow-x-auto', headRoom && TILES_HEAD_ROOM)}
    >
      {columns.map((column, depth) => (
        <Column
          key={column.id}
          depth={depth}
          width={widths[depth] ?? WIDTH}
          onWidth={(width) => setWidth(depth, width)}
        >
          {column.nodes === null ? (
            column.error ? (
              <li className="px-2 py-2 text-xs text-danger">{column.error}</li>
            ) : (
              Array.from({ length: 4 }, (_, index) => (
                <li key={index} aria-hidden className="flex h-9 items-center gap-2.5 px-2">
                  <span className="skeleton size-5 rounded-mark" />
                  <span
                    className="skeleton h-3.5 rounded-mark"
                    style={{ width: `${40 + ((index * 23) % 40)}%` }}
                  />
                </li>
              ))
            )
          ) : column.nodes.length === 0 ? (
            <li className="px-2 py-2 text-xs text-fg-subtle">Nichts hier</li>
          ) : (
            column.nodes.map((node) => (
              <ColumnRow
                key={node.id}
                node={node}
                nodes={all}
                open={trail[depth] === node.id}
                selection={selection}
                onPick={(picked) => onPick(depth, picked)}
              />
            ))
          )}
        </Column>
      ))}
    </div>
  );
}

/** A column's width before it is dragged, and how narrow and wide a drag takes it. */
const WIDTH = 264;
const MIN_WIDTH = 160;
const MAX_WIDTH = 640;
const WIDTHS_KEY = 'slider.cloud.columnWidths';

/** One width per column (by its place from the left), remembered in this browser. */
function useColumnWidths() {
  const [widths, setWidths] = useState<readonly (number | null)[]>(() => {
    try {
      const stored: unknown = JSON.parse(readString(WIDTHS_KEY) ?? '[]');
      return Array.isArray(stored)
        ? stored.map((width) => (typeof width === 'number' ? width : null))
        : [];
    } catch {
      return [];
    }
  });
  const setWidth = (depth: number, width: number) => {
    const next = [...widths];
    next[depth] = width;
    setWidths(next);
    writeString(WIDTHS_KEY, JSON.stringify(next));
  };
  return [widths, setWidth] as const;
}

function Column({
  depth,
  width,
  onWidth,
  children,
}: {
  depth: number;
  width: number;
  onWidth: (width: number) => void;
  children: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  return (
    <>
      <ul
        ref={list}
        aria-label={depth === 0 ? 'Dateien' : 'Inhalt des Ordners'}
        // ↑/↓ step within a column (`CloudPage`).
        data-pick-group
        style={{ width }}
        className="flex shrink-0 flex-col gap-px overflow-y-auto p-1.5"
      >
        {children}
      </ul>
      <BarHandle
        label="Spaltenbreite"
        axis="x"
        before
        line
        target={list}
        min={MIN_WIDTH}
        max={() => MAX_WIDTH}
        onSize={onWidth}
        onReset={() => onWidth(WIDTH)}
      />
    </>
  );
}
