import { cloudAccessAtLeast, cloudBaseName, type CloudNode } from '@slider/shared';
import { useEffect } from 'react';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import {
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  twoRowsClass,
} from '@/lib/page-row';
import { openRowClass, selectedRowClass } from '@/lib/selection-classes';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { usePageCover } from '../hooks/usePageCover';
import { areaOfNote } from '../lib/areas';
import { useOpenNote } from '../lib/open-note';
import { AreaMark } from './AreaMark';
import type { HeadCover } from './CloudPage';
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
import { t } from '@/lib/i18n';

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
  onCover,
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  /** The one open beside it. */
  openId?: string | null;
  /** Picked alone: opened beside the list, where there is room. */
  onPicked?: ((note: CloudNode) => void) | undefined;
  /** The picture the open one's menu goes through („Bild“), over the head meanwhile; `null`: none. */
  onCover?: ((cover: HeadCover | null) => void) | undefined;
}) {
  const list = useFileList(notes, selection, {
    onPicked,
    draggable: !notes.some((note) => note.deleted),
  });
  return (
    <GridList
      aria-label={t('Notizen')}
      {...list}
      renderEmptyState={() => <NoHits />}
      className={cn('w-full', pageRowsClass)}
    >
      {notes.map((note) => (
        <NoteRow
          key={note.id}
          note={note}
          selection={selection}
          open={note.id === openId}
          onCover={note.id === openId ? onCover : undefined}
        />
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
  const area = areaOfNote(ui.home, note.areaId);
  return area ? <AreaMark area={area} /> : <MeAvatar />;
}

function NoteRow({
  note: listed,
  selection,
  open,
  onCover,
}: {
  note: CloudNode;
  selection: CloudItems;
  open: boolean;
  onCover: ((cover: HeadCover | null) => void) | undefined;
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
  const ui = useCloud();
  // „Bild“ among what a file's menu has, before „Löschen“ (the user, 2026-12-28).
  const picture = usePageCover(note.id, {
    cover: note.cover ?? null,
    canEdit: !note.deleted && cloudAccessAtLeast(note.access, 'edit'),
  });
  const actions = () => {
    const file = ui.actionsFor([note]);
    return [...file.slice(0, -1), ...picture.actions, ...file.slice(-1)];
  };
  const preset = picture.preview?.preset ?? null;
  const url = picture.preview?.url;
  useEffect(() => {
    if (!onCover || !preset || !url) return;
    onCover({ url, preset });
    return () => onCover(null);
  }, [onCover, preset, url]);
  const { selected, alone, props, menu } = useItem(note, selection, actions);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        twoRowsClass,
        'isolate flex items-end gap-3 overflow-hidden',
        ROW_MENU_CLASS,
        selected && (alone && open ? openRowClass : selectedRowClass),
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
        actions={actions}
        className={cn(
          'absolute top-0 right-1 opacity-0 group-hover:opacity-100 group-data-focus-visible:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100',
          rowHeightClass,
        )}
      />
      {menu}
      {/* The hidden file picker: its click is not the row's. */}
      <span {...itemControlProps} onClick={(event) => event.stopPropagation()} className="contents">
        {picture.picker}
      </span>
    </GridListItem>
  );
}
