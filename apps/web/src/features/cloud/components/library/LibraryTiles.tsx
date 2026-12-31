import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Collection, GridListLoadMoreItem } from 'react-aria-components';
import { gridSelectionProps } from '@/hooks/use-grid-selection';
import type { MenuAction } from '@/components/action-menu';
import { GridList } from '@/components/ui/grid-list';
import { TitleInput } from '@/components/ui/title-input';
import { usePagePicks } from '../CloudPage';
import {
  PictureTile,
  TILE_CAPTION,
  TILE_GRID,
  TILE_WORDS,
  usePickedItem,
  type CloudItems,
} from '../FileBrowser';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

interface LibraryTile {
  id: string;
  /** Alone under the picture, no line under it, as a file's. */
  name: string;
  /**
   * In the middle of the tile's picture. A function: the name stands in it, the picture is the whole
   * tile with no row under it – it is given the field while the name is typed anew.
   */
  picture: ReactNode | ((typed: ReactNode) => ReactNode);
  /** In its menu; the first is what a double click or Enter does. */
  actions: readonly MenuAction[];
  /** „Umbenennen“ is on: the name is a field where it stands, as a file's. */
  naming?: {
    label: string;
    /** What of the name is marked to be typed over (`[from, to]`), where that is not all of it. */
    mark?: [number, number];
    maxLength: number;
    /** Done: with the new name, or `null` – it stays as it was. */
    onDone: (name: string | null) => void;
  };
}

/** Shown at first and added each time the end comes near. */
const PAGE = 60;

const NONE_TO_REMOVE = () => undefined;

/**
 * What „Bibliothek“ holds besides files – colours, symbols, emoji – as the files' own tiles
 * (`PictureTile`), picked as files are (`usePagePicks`): a click picks, ⌘/⇧-click and a box more, a
 * double click or Enter does the first action (copies it), the rest is the right click's menu. More are
 * drawn as the end comes near: a set has over a thousand.
 */
export function LibraryTiles<T extends object>({
  label,
  items,
  query,
  idOf,
  tile,
  several,
  remove = NONE_TO_REMOVE,
}: {
  label: string;
  items: readonly T[];
  /** What is searched for: another search starts at the top again. */
  query: string;
  /** The `id` of its tile. */
  idOf: (item: T) => string;
  tile: (item: T) => LibraryTile;
  /** What can be done with several picked: in the bar at the page's foot and their right click. */
  several: (picked: readonly T[]) => MenuAction[];
  /** ⌫ on what is picked: asks to delete it – unset where it is not one's to delete. */
  remove?: (picked: readonly T[]) => (() => void) | undefined;
}) {
  const [shown, setShown] = useState({ query, count: PAGE });
  const count = shown.query === query ? shown.count : PAGE;
  const ids = items.map(idOf);
  const pickedOf = (keys: readonly string[]) => {
    const picked = new Set(keys);
    return items.filter((item) => picked.has(idOf(item)));
  };
  const selection = usePagePicks({
    ids,
    label: t('Ausgewählte {{label}}', { label }),
    actions: (keys) => several(pickedOf(keys)),
    remove: (keys) => remove(pickedOf(keys)),
  });
  // Outside a page of Cloud there is nothing to pick with – it never stands there.
  if (!selection) return null;
  const tiles = items.slice(0, count).map((item, index) => ({ ...tile(item), index }));
  return (
    <GridList
      aria-label={label}
      layout="grid"
      {...gridSelectionProps(selection, ids)}
      className={TILE_GRID}
    >
      <Collection items={tiles}>
        {(each) => <Tile tile={each} index={each.index} selection={selection} />}
      </Collection>
      {count < items.length && (
        <GridListLoadMoreItem onLoadMore={() => setShown({ query, count: count + PAGE })} />
      )}
    </GridList>
  );
}

function Tile({
  tile,
  index,
  selection,
}: {
  tile: LibraryTile;
  index: number;
  selection: CloudItems;
}) {
  const item = usePickedItem({
    id: tile.id,
    name: tile.name,
    actions: () => tile.actions,
    selection,
  });
  const whole = typeof tile.picture === 'function';
  const typed = tile.naming && (
    <TileNameInput
      name={tile.name}
      {...tile.naming}
      onNamed={item.pick}
      className={whole ? 'text-center' : ''}
    />
  );
  return (
    <PictureTile
      item={item}
      index={index}
      textValue={tile.name}
      onAction={() => tile.actions[0]?.onSelect()}
      picture={
        <span className="flex size-full items-center justify-center">
          {typeof tile.picture === 'function' ? tile.picture(typed) : tile.picture}
        </span>
      }
      {...(!whole && {
        caption: (
          <div className={TILE_CAPTION}>
            <div className={TILE_WORDS}>
              {typed ?? (
                <span title={tile.name} className="truncate text-sm text-foreground">
                  {tile.name}
                </span>
              )}
            </div>
          </div>
        ),
      })}
    />
  );
}

/** A tile's name typed anew, as a file's (`NodeNameInput`): Enter or leaving it saves, Escape not. */
function TileNameInput({
  name,
  label,
  mark,
  maxLength,
  onDone,
  onNamed,
  className,
}: {
  name: string;
  className: string;
  /** Ended with Enter or Escape: picked then, as a file (`NodeName`). */
  onNamed: () => void;
} & NonNullable<LibraryTile['naming']>) {
  const [typed, setTyped] = useState(name);
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.setSelectionRange(...(mark ?? [0, name.length]));
    // Only when the field appears: the name it starts with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = (next: string | null) => {
    if (settled.current) return;
    settled.current = true;
    // By a key, not by leaving it: the focus goes back to the tile.
    if (document.activeElement === ref.current) {
      ref.current?.closest<HTMLElement>('[role="row"]')?.focus();
      onNamed();
    }
    onDone(next);
  };
  const save = () => {
    const next = typed.trim();
    finish(next && next !== name ? next : null);
  };
  return (
    <TitleInput
      ref={ref}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={save}
      // Its keys and presses its own: no typing ahead, no pick, no menu of the tile's.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        if (event.key === 'Enter') save();
        else finish(null);
      }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      maxLength={maxLength}
      aria-label={label}
      className={cn('w-full text-sm text-foreground', className)}
    />
  );
}
