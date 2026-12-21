import type { CloudNode } from '@slider/shared';
import { ActionMenu } from '@/components/action-menu';
import { ColumnLabel, ListHeader } from '@/components/list-header';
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
import { dateTimeOf } from '@/features/sender';
import { formatRelativeTime } from '@/lib/format';
import { pageRowClass, pageRowsClass, PLAIN_ROW_INSET } from '@/lib/page-row';
import {
  highlightedCardClass,
  highlightedRowClass,
  selectedRowClass,
} from '@/lib/selection-classes';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import type { SortTurn } from '../lib/kinds';
import { AreaMark } from './AreaMark';
import { Marks, NodeName, useFileList, useItem, type CloudItems } from './FileBrowser';
import { MeAvatar } from './todos/TodoList';

/** What the notes' list sorts by, at a click on its column's name. */
export type NoteSort = 'changed' | 'name';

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
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  sort: NoteSort;
  turn: SortTurn;
  onSort: (sort: NoteSort) => void;
}) {
  const list = useFileList(notes, selection);
  const sortBy = (by: NoteSort) => ({
    on: sort === by,
    reversed: turn === 'reversed',
    onSort: () => onSort(by),
  });
  return (
    <div className="@container">
      <ListHeader className="flex gap-3" inset={PLAIN_ROW_INSET}>
        <ColumnLabel label="Titel" sort={sortBy('name')} className={COLUMNS.title} />
        <ColumnLabel label="Text" className={COLUMNS.text} />
        <ColumnLabel label="Ort" className={COLUMNS.place} />
        <ColumnLabel label="Person" className={COLUMNS.person} />
        <span className={cn('flex items-center justify-end gap-2', COLUMNS.date)}>
          <ColumnLabel label="Geändert" sort={sortBy('changed')} className="@max-lg:hidden" />
          <span aria-hidden className="w-8 shrink-0" />
        </span>
      </ListHeader>
      <GridList aria-label="Notizen" {...list} className={pageRowsClass}>
        {notes.map((note) => (
          <NoteRow key={note.id} note={note} selection={selection} />
        ))}
      </GridList>
    </div>
  );
}

/** The start of its words, in one run. */
const wordsOf = (note: CloudNode) => note.excerpt?.replace(/\s+/g, ' ').trim();

/** Where it lies: its area, or one's own. */
function NotePlace({ note }: { note: CloudNode }) {
  const ui = useCloud();
  const area = ui.home?.areas.find((each) => each.id === note.areaId);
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
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
    >
      <span className={cn('flex items-center gap-2', COLUMNS.title)}>
        <NodeName node={note} className="text-sm font-semibold text-foreground" />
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
      <span
        {...itemControlProps}
        className={cn('flex items-center justify-end gap-2', COLUMNS.date)}
      >
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-lg:hidden">
          {dateTimeOf(note.updatedAt)}
        </span>
        <span className="flex w-8 shrink-0 justify-center">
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

/** The cards' columns: at least `NOTE_CARD_MIN` px wide, `NOTE_CARD_GAP` px apart. */
export const NOTE_CARD_MIN = 256;
export const NOTE_CARD_GAP = 16;
const CARD_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(256px,100%),1fr))] gap-x-4 gap-y-1';
/** Four rows of the page's grid and the 4px between them: level with the side bar's. */
const CARD_HEIGHT = 'h-35';

/**
 * The notes as cards, as the to-dos on their board (`BoardCard`): the title, the top of its
 * words, where it lies and when it changed. `column`: one under the other, beside an open note.
 */
export function NoteCards({
  notes,
  selection,
  column = false,
}: {
  notes: readonly CloudNode[];
  selection: CloudItems;
  column?: boolean;
}) {
  const list = useFileList(notes, selection);
  return (
    <GridList
      aria-label="Notizen"
      layout={column ? 'stack' : 'grid'}
      {...list}
      className={column ? pageRowsClass : CARD_GRID}
    >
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
    <GridListItem {...props} className={cn('group relative shrink-0', CARD_HEIGHT)}>
      {/* Among several picked: marked. */}
      {selected && !alone && <SelectedMark />}
      <Item
        variant="muted"
        size="xs"
        className={cn(
          // Its rows level with the side bar's, as the board's cards: a head, two of words, a foot.
          'h-full content-start gap-y-1 border-0 py-0 text-foreground',
          selected && (alone ? highlightedCardClass : 'ring-2 ring-(--selection)'),
        )}
      >
        <ItemHeader className="h-8 min-w-0">
          <ItemTitle className="min-w-0">
            <NodeName node={note} />
          </ItemTitle>
          <span {...itemControlProps} className="flex shrink-0 items-center gap-1">
            <Marks node={note} />
            <span className="flex opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100">
              <ActionMenu
                label={`Aktionen für „${note.name}“`}
                actions={ui.actionsFor([note])}
                triggerSize="icon-sm"
              />
            </span>
          </span>
        </ItemHeader>
        <ItemContent className="h-17 basis-full overflow-hidden">
          <ItemDescription className="line-clamp-3">{wordsOf(note)}</ItemDescription>
        </ItemContent>
        <ItemFooter className="h-8 text-xs text-muted-foreground">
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
