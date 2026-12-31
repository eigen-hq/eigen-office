import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/** How large tiles are, wider and higher together (the user, 2026-12-27) – small unless picked, no
    large ones any more (2026-12-31). */
const TILE_SIZES = ['small', 'normal'] as const;
export type TileSize = (typeof TILE_SIZES)[number];
export const TILE_SIZE_DEFAULT: TileSize = 'small';

/** One size for every page's tiles, kept in this browser („Einstellungen“ → Darstellung). */
const store = createStoredStore<TileSize>({
  key: 'slider.tileSize',
  parse: (value) =>
    TILE_SIZES.includes(value as TileSize) ? (value as TileSize) : TILE_SIZE_DEFAULT,
  fallback: TILE_SIZE_DEFAULT,
  crossTab: true,
});

const apply = () => {
  document.documentElement.dataset.tiles = store.getSnapshot();
};

/** Keeps the choice on `<html>`, where index.css reckons the tiles from it (`--tile-picture`, `--tile-columns`). */
export function installTileSize() {
  apply();
  store.subscribe(apply);
}

export function useTileSize(): [TileSize, (next: TileSize) => void] {
  return [useSyncExternalStore(store.subscribe, store.getSnapshot), store.set];
}
