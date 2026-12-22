import { useState, type ReactNode } from 'react';
import { Collection, GridListLoadMoreItem } from 'react-aria-components';
import { useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { GridList, GridListItem, itemControlProps } from '@/components/ui/grid-list';
import { TILE_GRID, TILE_ITEM, TILE_LAYOUT, TILES_HEAD_ROOM } from '../FileBrowser';

export interface LibraryTile {
  id: string;
  name: string;
  /** Under the name, as a file's „wann | wer“. */
  meta?: string | undefined;
  picture: ReactNode;
  /** In its menu; the first is what a click does. */
  actions: readonly MenuAction[];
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
        <div className="relative flex aspect-[5/3] items-center justify-center overflow-hidden rounded-xl bg-muted ring-1 ring-border group-data-focus-visible:ring-2 group-data-focus-visible:ring-ring/50">
          {tile.picture}
        </div>
        <div className="flex min-w-0 items-center gap-1">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">{tile.name}</span>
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
