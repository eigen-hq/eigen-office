import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readString, writeString } from '@/lib/storage';
import { BarHandle } from '@/shell/BarHandle';
import type { CloudArea, CloudNode } from '@slider/shared';
import { cn } from '@/lib/utils';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { highlightedRowClass, selectedRowClass } from '@/lib/selection-classes';
import { pageRowClass, pageRowsClass, rowHeightClass } from '@/lib/page-row';
import type { CloudTarget } from '../hooks/useCloud';
import { AreaMark } from './AreaMark';
import {
  AREA_KEY,
  Marks,
  NodeName,
  RowIcon,
  useFileList,
  useItem,
  type CloudItems,
} from './FileBrowser';
import { Skeleton } from '@/components/ui/skeleton';
import { CaretRightIcon } from '@phosphor-icons/react';

/** One column: what lies in a place; `null` while it loads, a message when it could not. */
export interface BrowserColumn {
  /** The folder it shows; the first one is the page's place. */
  id: string;
  nodes: readonly CloudNode[] | null;
  /** The areas in it, first as folders. */
  areas: readonly CloudArea[];
  /** What is dropped between its rows goes there. */
  into: CloudTarget | null;
  error?: string | undefined;
}

function ColumnRow({
  node,
  open,
  selection,
}: {
  node: CloudNode;
  /** Its content stands in the next column. */
  open: boolean;
  selection: CloudItems;
}) {
  const { selected, alone, props, menu, pick } = useItem(node, selection);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        'flex shrink-0 gap-2',
        open && 'bg-muted!',
        selected && (alone ? highlightedRowClass : selectedRowClass),
        'data-drop-target:bg-accent data-drop-target:ring-1 data-drop-target:ring-ring/50',
      )}
    >
      <RowIcon node={node} size={20} />
      <span className="flex min-w-0 flex-1">
        <NodeName node={node} className="text-sm text-foreground" onNamed={pick} />
      </span>
      <Marks node={node} />
      {node.kind === 'folder' && (
        <CaretRightIcon
          className={cn(
            'size-4 shrink-0',
            'shrink-0',
            open ? 'text-muted-foreground' : 'text-muted-foreground',
          )}
        />
      )}
      {menu}
    </GridListItem>
  );
}

/** An area among a column's rows, as a folder: a click shows what lies in it beside, a double click goes there. */
function AreaRow({
  area,
  open,
  onPick,
  onOpen,
}: {
  area: CloudArea;
  open: boolean;
  onPick: () => void;
  onOpen: () => void;
}) {
  return (
    <GridListItem
      id={`${AREA_KEY}${area.id}`}
      textValue={area.name}
      onAction={onPick}
      onDoubleClick={onOpen}
      className={cn(
        pageRowClass,
        'flex shrink-0 gap-2',
        open && 'bg-muted!',
        'data-drop-target:bg-accent data-drop-target:ring-1 data-drop-target:ring-ring/50',
      )}
    >
      <AreaMark area={area} />
      <span title={area.name} className="min-w-0 flex-1 truncate text-sm text-foreground">
        {area.name}
      </span>
      <CaretRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </GridListItem>
  );
}

/** One column's files: picked, dragged and dropped onto as every list's (`useFileList`). */
function ColumnFiles({
  nodes,
  areas,
  depth,
  into,
  open,
  selection,
  onPick,
  onOpenArea,
}: {
  nodes: readonly CloudNode[];
  areas: readonly CloudArea[];
  depth: number;
  into: CloudTarget | null;
  /** The folder or area (`AREA_KEY`) of it opened in the next column. */
  open: string | undefined;
  selection: CloudItems;
  /** Picked: what opens beside, `null` for a file. */
  onPick: (open: string | null) => void;
  onOpenArea: (area: CloudArea) => void;
}) {
  const list = useFileList(nodes, selection, {
    into,
    areas,
    onPicked: (node) => onPick(node.kind === 'folder' ? node.id : null),
  });
  if (nodes.length === 0 && areas.length === 0)
    return <p className="px-2 py-2 text-xs text-muted-foreground">Nichts hier</p>;
  return (
    <GridList
      aria-label={depth === 0 ? 'Dateien' : 'Inhalt des Ordners'}
      {...list}
      // The areas open at a click; they are never picked.
      disabledKeys={areas.map((area) => `${AREA_KEY}${area.id}`)}
      disabledBehavior="selection"
      className={pageRowsClass}
    >
      {areas.map((area) => (
        <AreaRow
          key={area.id}
          area={area}
          open={open === `${AREA_KEY}${area.id}`}
          onPick={() => onPick(`${AREA_KEY}${area.id}`)}
          onOpen={() => onOpenArea(area)}
        />
      ))}
      {nodes.map((node) => (
        <ColumnRow key={node.id} node={node} open={open === node.id} selection={selection} />
      ))}
    </GridList>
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
  onOpenArea,
}: {
  columns: readonly BrowserColumn[];
  /** The folders and areas (`AREA_KEY`) opened, one per column after the first. */
  trail: readonly string[];
  selection: CloudItems;
  /** A row of column `depth` was picked alone: what opens beside, `null` for a file. */
  onPick: (depth: number, open: string | null) => void;
  /** An area double clicked: there. */
  onOpenArea: (area: CloudArea) => void;
}) {
  return (
    // On the page itself, no panel of its own, as high as the page leaves (the user, 2026-12-16):
    // only the lines between the columns – each one the handle that widens the column before it.
    // `-mb-6`: down through the page's bottom room (`CloudPage`'s pb-6), so the lines reach its
    // foot, as the side bar does.
    <Columns
      ids={columns.map((column) => column.id)}
      className="-mb-6 min-h-[360px] flex-1"
      column={(depth) => {
        const column = columns[depth];
        if (!column) return null;
        return column.nodes === null ? (
          column.error ? (
            <p className="px-2 py-2 text-xs text-destructive">{column.error}</p>
          ) : (
            <ColumnSkeleton />
          )
        ) : (
          <ColumnFiles
            nodes={column.nodes}
            areas={column.areas}
            depth={depth}
            into={column.into}
            open={trail[depth]}
            selection={selection}
            onPick={(next) => onPick(depth, next)}
            onOpenArea={onOpenArea}
          />
        );
      }}
    />
  );
}

/** Rows without a header while they load. */
export function ColumnSkeleton() {
  return Array.from({ length: 4 }, (_, index) => (
    <div key={index} aria-hidden className={cn('flex items-center gap-2.5 px-2', rowHeightClass)}>
      <Skeleton className="size-5" />
      <Skeleton className="h-3.5" style={{ width: `${40 + ((index * 23) % 40)}%` }} />
    </div>
  ));
}

/** Columns side by side, each as wide as it was dragged – also where a place is picked (`DestinationDialog`). */
export function Columns({
  ids,
  column,
  className,
}: {
  /** What each shows. */
  ids: readonly string[];
  column: (depth: number) => ReactNode;
  className: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [widths, setWidth] = useColumnWidths();
  // A column more: it is the one to see.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTo({ left: element.scrollWidth });
  }, [ids.length]);
  return (
    <div ref={scroller} className={cn('flex overflow-x-auto', className)}>
      {ids.map((id, depth) => (
        <Column key={id} width={widths[depth] ?? WIDTH} onWidth={(width) => setWidth(depth, width)}>
          {column(depth)}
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
  width,
  onWidth,
  children,
}: {
  width: number;
  onWidth: (width: number) => void;
  children: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={list} style={{ width }} className="flex shrink-0 flex-col overflow-y-auto px-1.5">
        {children}
      </div>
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
