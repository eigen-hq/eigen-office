import type { CloudNode } from '@slider/shared';
import { ActionMenu } from '@/components/action-menu';
import { ColumnLabel, ListHeader, NoColumnHits } from '@/components/list-header';
import type { useColumnSearch } from '@/hooks/use-column-search';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemHeader,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import { SelectedMark } from '@/components/selection-marks';
import { UserAvatar } from '@/components/user-avatar';
import { dateTimeOf } from '@/features/chat';
import { formatRelativeTime } from '@/lib/format';
import { pageRowClass, pageRowsClass, PLAIN_ROW_INSET, rowDotsClass } from '@/lib/page-row';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { ROW_MENU_CLASS } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { CARD_GRID, CARD_HEIGHT, CARD_ITEM } from '../lib/cards';
import type { SortTurn } from '../lib/kinds';
import { AreaMark } from './AreaMark';
import { Marks, NodeName, useFileList, useItem, type CloudItems } from './FileBrowser';
import { MeAvatar } from './todos/TodoList';

/** What the notes' list sorts by, at the button beside its column's name. */
export type NoteSort = 'changed' | 'name';

/** The columns one can search in, by their head (`useColumnSearch`): empty, none. */
export const NO_NOTE_COLUMNS = { title: '', text: '', place: '', person: '' };
type NoteColumn = keyof typeof NO_NOTE_COLUMNS;

/** What a note's row says in a column searched in. */
export function noteColumnText(
  note: CloudNode,
  name: NoteColumn,
  ui: ReturnType<typeof useCloud>,
): string {
  if (name === 'title') return note.name;
  if (name === 'text') return note.excerpt ?? '';
  if (name === 'person') return note.updatedBy.name;
  if (note.areaId && note.areaId === ui.home?.top?.id) return ui.home.top.name;
  return ui.home?.areas.find((each) => each.id === note.areaId)?.name ?? ui.ownFiles.name;
}

/** Narrow (a panel open beside it), the title keeps its room: person, place, then the words go. */
const COLUMNS = {
  title: 'w-80 min-w-0 @max-4xl:w-56 @max-2xl:w-auto @max-2xl:flex-1',
  text: 'min-w-0 flex-1 @max-2xl:hidden',
  place: 'w-36 min-w-0 @max-3xl:hidden',
  person: 'w-36 min-w-0 @max-5xl:hidden',
  date: 'w-40 shrink-0 @max-lg:w-8',
};

/**
 * The notes as rows, as „Aufgaben“'s and Post's (the user, 2026-12-21): one row each, its title,
 * the start of its words, where it lies, who changed it last and when. Picked, opened and dragged
 * as every file (`useFileList`).
 */
export function NoteList({
  notes,
  selection,
  sort,
  turn,
  onSort,
  search: { column },
  onPicked,
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  /** Picked alone: opened beside the list, where there is room. */
  onPicked: ((note: CloudNode) => void) | undefined;
  sort: NoteSort;
  turn: SortTurn;
  onSort: (sort: NoteSort) => void;
  search: ReturnType<typeof useColumnSearch<NoteColumn>>;
}) {
  const list = useFileList(notes, selection, { onPicked });
  const sortBy = (by: NoteSort) => ({
    on: sort === by,
    reversed: turn === 'reversed',
    onSort: () => onSort(by),
  });
  return (
    <div className="@container">
      <ListHeader className="flex gap-3" inset={PLAIN_ROW_INSET}>
        <ColumnLabel
          label="Titel"
          search={column('title')}
          sort={sortBy('name')}
          // No mark before the titles: the room its sort button hangs in, else cut at the edge.
          className={cn('pl-3.5', COLUMNS.title)}
        />
        <ColumnLabel label="Text" search={column('text')} className={COLUMNS.text} />
        <ColumnLabel label="Ort" search={column('place')} className={COLUMNS.place} />
        <ColumnLabel label="Person" search={column('person')} className={COLUMNS.person} />
        <span className={COLUMNS.date}>
          <ColumnLabel label="Geändert" sort={sortBy('changed')} className="@max-lg:hidden" />
        </span>
      </ListHeader>
      {notes.length === 0 ? (
        <NoColumnHits />
      ) : (
        <GridList aria-label="Notizen" {...list} className={pageRowsClass}>
          {notes.map((note) => (
            <NoteRow key={note.id} note={note} selection={selection} />
          ))}
        </GridList>
      )}
    </div>
  );
}

/** The start of its words, in one run. */
const wordsOf = (note: CloudNode) => note.excerpt?.replace(/\s+/g, ' ').trim();

/** Where it lies: its area, no area, or one's own. */
function NotePlace({ note }: { note: CloudNode }) {
  const ui = useCloud();
  // In no area: by the workspace's mark.
  const area = [...(ui.home?.areas ?? []), ui.home?.top].find((each) => each?.id === note.areaId);
  return (
    <>
      {area ? <AreaMark area={area} /> : <MeAvatar />}
      <span className="truncate">{area ? area.name : ui.ownFiles.name}</span>
    </>
  );
}

function NoteRow({ note, selection }: { note: CloudNode; selection: CloudItems }) {
  const { ui, selected, alone, props, menu } = useItem(note, selection);
  return (
    <GridListItem
      {...props}
      className={cn(
        pageRowClass,
        PLAIN_ROW_INSET,
        'flex gap-3',
        ROW_MENU_CLASS,
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
    >
      <span className={cn('flex items-center gap-2', COLUMNS.title)}>
        <NodeName node={note} className="text-sm font-medium text-foreground" />
        <Marks node={note} />
      </span>
      <span className={cn('truncate text-sm text-muted-foreground', COLUMNS.text)}>
        {wordsOf(note)}
      </span>
      <span
        className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.place)}
      >
        <NotePlace note={note} />
      </span>
      <span
        className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', COLUMNS.person)}
      >
        <UserAvatar author={note.updatedBy} size="sm" nativeTitle={false} />
        <span className="truncate">{note.updatedBy.name}</span>
      </span>
      <span {...itemControlProps} className={cn('flex items-center gap-2', COLUMNS.date)}>
        <span className="mr-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-lg:hidden">
          {dateTimeOf(note.updatedAt)}
        </span>
        <span className={cn('flex w-8 shrink-0 justify-center', rowDotsClass)}>
          <ActionMenu
            label={`Aktionen für „${note.name}“`}
            actions={ui.actionsFor([note])}
            triggerSize="icon-sm"
          />
        </span>
      </span>
      {menu}
    </GridListItem>
  );
}

/**
 * The notes as cards, as the to-dos on their board (`BoardCard`): the title, the top of its
 * words, where it lies and when it changed.
 */
export function NoteCards({
  notes,
  selection,
  onPicked,
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  /** As the rows' (`NoteList`). */
  onPicked: ((note: CloudNode) => void) | undefined;
}) {
  const list = useFileList(notes, selection, { onPicked });
  return (
    <GridList aria-label="Notizen" layout="grid" {...list} className={CARD_GRID}>
      {notes.map((note) => (
        <NoteCard key={note.id} note={note} selection={selection} />
      ))}
    </GridList>
  );
}

/** The cards while the notes load. */
export function NoteCardsSkeleton() {
  return (
    <div aria-hidden className={CARD_GRID}>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className={CARD_HEIGHT} />
      ))}
    </div>
  );
}

function NoteCard({ note, selection }: { note: CloudNode; selection: CloudItems }) {
  const { ui, selected, alone, props, menu } = useItem(note, selection);
  return (
    <GridListItem {...props} className={cn('group relative shrink-0', CARD_HEIGHT, ROW_MENU_CLASS)}>
      {/* Among several picked: marked. */}
      {selected && !alone && <SelectedMark />}
      <Item
        variant="muted"
        size="xs"
        className={cn(
          CARD_ITEM,
          selected && (alone ? highlightedCardClass : 'ring-2 ring-(--selection)'),
        )}
      >
        <ItemHeader className="h-8 pointer-coarse:h-9 min-w-0">
          <ItemTitle className="min-w-0">
            <NodeName node={note} />
          </ItemTitle>
          <span {...itemControlProps} className="flex shrink-0 items-center gap-1">
            <Marks node={note} />
            <span
              className={cn(
                'flex opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100',
                rowDotsClass,
              )}
            >
              <ActionMenu
                label={`Aktionen für „${note.name}“`}
                actions={ui.actionsFor([note])}
                triggerSize="icon-sm"
              />
            </span>
          </span>
        </ItemHeader>
        <ItemContent className="h-17 pointer-coarse:h-19 basis-full overflow-hidden">
          <ItemDescription className="line-clamp-3">{wordsOf(note)}</ItemDescription>
        </ItemContent>
        <ItemFooter className="h-8 pointer-coarse:h-9 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <NotePlace note={note} />
          </span>
          <span className="shrink-0 tabular-nums" title={dateTimeOf(note.updatedAt)}>
            {formatRelativeTime(note.updatedAt)}
          </span>
        </ItemFooter>
      </Item>
      {menu}
    </GridListItem>
  );
}
