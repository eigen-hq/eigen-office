import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Collection, GridListLoadMoreItem } from 'react-aria-components';
import { useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { Input } from '@/components/ui/input';
import {
  TILE_CAPTION,
  TILE_GRID,
  TILE_ITEM,
  TILE_LAYOUT,
  TILE_PICTURE,
  TILE_WORDS,
  TILES_HEAD_ROOM,
} from '../FileBrowser';

export interface LibraryTile {
  id: string;
  name: string;
  /** Under the name, as a file's „wann | wer“. */
  meta?: string | undefined;
  picture: ReactNode;
  /** In its menu; the first is what a click does. */
  actions: readonly MenuAction[];
  /** „Umbenennen“ is on: the name is a field where it stands, as a file's. */
  naming?: {
    label: string;
    maxLength: number;
    /** Done: with the new name, or `null` – it stays as it was. */
    onDone: (name: string | null) => void;
  };
}

/** Shown at first and added each time the end comes near. */
const PAGE = 60;

/**
 * What „Bibliothek“ holds besides files – colours, symbols, emoji – as tiles that look like the
 * files' (`FileTile`). A click or Enter does a tile's first action (copies it), the rest stands in
 * its menu. More are drawn as the end comes near: a set has over a thousand.
 */
export function LibraryTiles<T extends object>({
  label,
  items,
  tile,
}: {
  label: string;
  /** A new list (another search) starts at the top again. */
  items: readonly T[];
  tile: (item: T) => LibraryTile;
}) {
  const [shown, setShown] = useState({ items, count: PAGE });
  const count = shown.items === items ? shown.count : PAGE;
  const tiles = items.slice(0, count).map(tile);
  return (
    <GridList
      aria-label={label}
      layout="grid"
      selectionMode="none"
      className={cn(TILE_GRID, TILES_HEAD_ROOM)}
    >
      <Collection items={tiles}>{(each) => <Tile tile={each} />}</Collection>
      {count < items.length && (
        <GridListLoadMoreItem onLoadMore={() => setShown({ items, count: count + PAGE })} />
      )}
    </GridList>
  );
}

function Tile({ tile }: { tile: LibraryTile }) {
  const menu = useRowMenu();
  const label = `Aktionen für „${tile.name}“`;
  return (
    <GridListItem
      id={tile.id}
      textValue={tile.name}
      onAction={() => tile.actions[0]?.onSelect()}
      className={cn(TILE_ITEM, 'cursor-pointer')}
    >
      <div {...menu.captureProps} className={TILE_LAYOUT}>
        <div
          className={cn(
            'relative flex items-center justify-center overflow-hidden rounded-xl bg-muted ring-1 ring-border group-data-focus-visible:ring-2 group-data-focus-visible:ring-ring/50',
            TILE_PICTURE,
          )}
        >
          {tile.picture}
        </div>
        <div className={TILE_CAPTION}>
          <div className={TILE_WORDS}>
            {tile.naming ? (
              <TileNameInput name={tile.name} {...tile.naming} />
            ) : (
              <span className="truncate text-sm font-medium text-foreground">{tile.name}</span>
            )}
            {tile.meta && (
              <span className="truncate text-xs text-muted-foreground">{tile.meta}</span>
            )}
          </div>
          <span
            {...itemControlProps}
            className="shrink-0 opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100"
          >
            <ActionMenu label={label} actions={tile.actions} />
          </span>
        </div>
        {menu.at && (
          <ActionContextMenu
            label={label}
            actions={tile.actions}
            at={menu.at}
            onClose={menu.close}
          />
        )}
      </div>
    </GridListItem>
  );
}

/** A tile's name typed anew, as a file's (`NodeNameInput`): Enter or leaving it saves, Escape not. */
function TileNameInput({
  name,
  label,
  maxLength,
  onDone,
}: { name: string } & NonNullable<LibraryTile['naming']>) {
  const [typed, setTyped] = useState(name);
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (next: string | null) => {
    if (settled.current) return;
    settled.current = true;
    // By a key, not by leaving it: the focus goes back to the tile.
    if (document.activeElement === ref.current)
      ref.current?.closest<HTMLElement>('[role="row"]')?.focus();
    onDone(next);
  };
  const save = () => {
    const next = typed.trim();
    finish(next && next !== name ? next : null);
  };
  return (
    <Input
      ref={ref}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={save}
      // Its keys and presses its own: no typing ahead, no copying, no menu of the tile's.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        event.preventDefault();
        if (event.key === 'Enter') save();
        else finish(null);
      }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      maxLength={maxLength}
      aria-label={label}
    />
  );
}
