import { cloudBaseName, type CloudNode } from '@slider/shared';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import {
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  twoRowsClass,
} from '@/lib/page-row';
import { highlightedRowClass, openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { useOpenNote } from '../lib/open-note';
import { AreaMark } from './AreaMark';
import { NoHits } from './ColumnFrame';
import {
  ItemControls,
  Marks,
  NodeName,
  useFileList,
  useItem,
  type CloudItems,
} from './FileBrowser';
import { MeAvatar } from './todos/TodoList';

/**
 * The notes in the column (the user, 2026-12-25), listed as „Bereiche“ (`AreasList`): two rows high,
 * the top of its words where an area has its picture, its place's mark and its title in the second
 * row; no header, no tiles. Picked, opened and dragged as every file (`useFileList`) – in the
 * „Papierkorb“ only picked.
 */
export function NoteList({
  notes,
  selection,
  openId = null,
  onPicked,
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  /** The one open beside it. */
  openId?: string | null;
  /** Picked alone: opened beside the list, where there is room. */
  onPicked?: ((note: CloudNode) => void) | undefined;
}) {
  const list = useFileList(notes, selection, {
    onPicked,
    draggable: !notes.some((note) => note.deleted),
  });
  return (
    <GridList
      aria-label="Notizen"
      {...list}
      renderEmptyState={() => <NoHits />}
      className={cn('w-full', pageRowsClass)}
    >
      {notes.map((note) => (
        <NoteRow key={note.id} note={note} selection={selection} open={note.id === openId} />
      ))}
    </GridList>
  );
}

/** The top of its words, without its title: a note goes by its heading or first line, which stands below. */
function wordsOf(note: CloudNode): string {
  const words = note.excerpt?.replace(/\s+/g, ' ').trim() ?? '';
  const title = cloudBaseName(note.name);
  return words.startsWith(title) ? words.slice(title.length).trim() : words;
}

/** Where it lies: its area, no area (the workspace's mark), or one's own. */
function PlaceOf({ note }: { note: CloudNode }) {
  const ui = useCloud();
  const area = [...(ui.home?.areas ?? []), ui.home?.top].find((each) => each?.id === note.areaId);
  return area ? <AreaMark area={area} /> : <MeAvatar />;
}

function NoteRow({
  note: listed,
  selection,
  open,
}: {
  note: CloudNode;
  selection: CloudItems;
  open: boolean;
}) {
  // The one open beside the list says here what is typed there, as it is typed.
  const now = useOpenNote(listed.id);
  const note = now
    ? {
        ...listed,
        // Renamed by hand meanwhile: that name.
        name: now.name && !listed.namedByHand ? `${now.name}.md` : listed.name,
        excerpt: now.words,
      }
    : listed;
  const { selected, alone, props, menu } = useItem(note, selection);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        twoRowsClass,
        'isolate flex items-end gap-3 overflow-hidden',
        ROW_MENU_CLASS,
        selected && (alone ? (open ? openRowClass : highlightedRowClass) : selectedRowClass),
      )}
    >
      {/* Its page's words behind it, running out above the title as an area's picture does. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden mask-b-from-20% mask-b-to-80% px-2 py-1 text-xs opacity-60"
      >
        {wordsOf(note)}
      </span>
      <span className={cn(rowMarkClass, rowHeightClass)}>
        <PlaceOf note={note} />
      </span>
      <span className={cn('flex min-w-0 flex-1 items-center gap-2', rowHeightClass)}>
        <NodeName node={note} className="text-sm" />
        <Marks node={note} />
      </span>
      {/* In the first row, at its right end, as an area's „+“: under the pointer, with the keys. */}
      <ItemControls
        node={note}
        menu
        className={cn(
          'absolute top-0 right-1 opacity-0 group-hover:opacity-100 group-data-focus-visible:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100',
          rowHeightClass,
        )}
      />
      {menu}
    </GridListItem>
  );
}
