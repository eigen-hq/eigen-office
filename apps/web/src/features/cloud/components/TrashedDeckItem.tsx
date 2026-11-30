import type { Deck } from '@slider/shared';
import { useTrashedDeck } from '@/features/reviews';
import { selectableItemProps } from '@/lib/collection-selection';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import {
  Avatar,
  Badge,
  cn,
  highlightedCardClass,
  highlightedRowClass,
  IconButton,
  Menu,
  SelectedMark,
  selectedRowClass,
} from '@/ui';
import { useCloud } from '../hooks/useCloud';
import { RefusedMark, ROW_GRID, type CloudItems } from './FileBrowser';
import { FileIcon } from './FileIcon';

const SHOW_ON_HOVER =
  'opacity-0 transition-opacity group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100';

/**
 * A deleted presentation in Cloud's „Papierkorb“, drawn as a deleted file there (`FileRow`,
 * `FileTile`) in the same list: its symbol or picture, the name, when it went, whose it is, the
 * days it stays – „Wiederherstellen“ on hover and the menu at the end. Picked with the files, as
 * one of them (`CloudPage`'s `along`): a box, ⌘/Shift-click, ⌘A, ⌫ and a right click on the picked.
 * Brought back or deleted for good as they are: a refusal stays beside its name (`RefusedMark`).
 */
export function TrashedDeckItem({
  deck,
  view,
  selection,
}: {
  deck: Deck;
  view: 'list' | 'tiles';
  selection: CloudItems;
}) {
  const ui = useCloud();
  const { actions, label, daysLeft, restore, onContextMenu, dialogs } = useTrashedDeck(
    deck,
    ui.notify,
    { restore: () => ui.restore([], [deck]), purge: () => ui.purge([], [deck]) },
  );
  const selected = selection.selected.has(deck.id);
  // One picked is the one in hand: shown, not marked as a selection of several (as a file's).
  const alone = selected && selection.selected.size === 1;
  const pick = selectableItemProps(deck.id, selection);
  const when = deck.deletedAt ?? deck.updatedAt;
  const soon = daysLeft <= 3 && <Badge tone="warning">bald weg</Badge>;
  const controls = (className?: string) => (
    <span className={cn('relative flex items-center justify-end', className)}>
      <IconButton
        icon="history"
        label={`„${deck.title}“ wiederherstellen`}
        title="Wiederherstellen"
        size="sm"
        iconSize={18}
        onClick={restore}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
      />
      <Menu label={label} actions={actions} />
    </span>
  );
  if (view === 'tiles') {
    return (
      <li {...pick} className="group relative flex flex-col gap-2.5" onContextMenu={onContextMenu}>
        <div
          className={cn(
            'relative aspect-[5/3] overflow-hidden rounded-panel bg-surface-1 transition-[scale,background-color] duration-200 group-hover:bg-surface-2',
            // Its edge is a shadow too: it would take the place of the picked ring (as a file's).
            selected && !alone ? 'scale-[0.97] ring-2 ring-(--selection)!' : 'ring-hairline',
            alone && highlightedCardClass,
          )}
        >
          {selected && !alone && <SelectedMark />}
          {deck.thumbnailUrl ? (
            // As a presentation file's tile: the top of its first slide, lying on it.
            <span className="block size-full overflow-hidden px-[14%] pt-[9%]">
              <img
                src={deck.thumbnailUrl}
                alt=""
                loading="lazy"
                draggable={false}
                className="w-full rounded-t-thumb shadow-float"
              />
            </span>
          ) : (
            <span className="flex size-full items-center justify-center">
              <FileIcon kind="file" type="presentation" size={56} />
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-1 px-0.5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5">
              {/* ↑/↓ put the focus here, as on a file's name (`CloudPage`). */}
              <span
                data-name
                tabIndex={-1}
                className="truncate text-body font-medium text-fg outline-none"
              >
                {deck.title}
              </span>
              <RefusedMark id={deck.id} />
              {soon}
            </span>
            <span className="truncate text-xs text-fg-muted">
              {deck.owner.name} | {formatRelativeTime(when)}
            </span>
          </div>
          {controls(cn('-mr-1.5 shrink-0', SHOW_ON_HOVER))}
        </div>
        {dialogs}
      </li>
    );
  }
  return (
    <li
      {...pick}
      className={cn(
        'group relative grid h-13 items-center gap-3 rounded-control px-3 transition-colors hover:bg-surface-1',
        ROW_GRID.trash,
        selected && (alone ? highlightedRowClass : selectedRowClass),
      )}
      onContextMenu={onContextMenu}
    >
      {/* Its picture and name, as a file's: a box starts from the rest of the row. */}
      <div data-grip className="flex max-w-full min-w-0 items-center gap-3.5 justify-self-start">
        <FileIcon kind="file" type="presentation" size={32} />
        <span className="flex min-w-0 items-center gap-1.5">
          {/* ↑/↓ put the focus here, as on a file's name (`CloudPage`). */}
          <span
            data-name
            tabIndex={-1}
            className="truncate text-sm font-medium text-fg outline-none"
          >
            {deck.title}
          </span>
          <RefusedMark id={deck.id} />
        </span>
      </div>
      <span className="flex shrink-0 items-center gap-1.5">{soon}</span>
      <span
        className="truncate text-body text-fg-muted @max-xl:hidden"
        title={formatDateTime(when)}
      >
        {formatRelativeTime(when)}
      </span>
      <span className="flex min-w-0 items-center gap-2.5 text-body text-fg-muted @max-4xl:hidden">
        <Avatar author={deck.owner} size={24} nativeTitle={false} />
        <span className="truncate">{deck.owner.name}</span>
      </span>
      <span className="text-right text-body text-fg-subtle tabular-nums @max-4xl:hidden">
        {daysLeft} {daysLeft === 1 ? 'Tag' : 'Tage'}
      </span>
      {controls()}
      {dialogs}
    </li>
  );
}
