import { useSyncExternalStore } from 'react';
import { createStoredStore } from '../storage';

/** How high tiles are: a row less than usual, as usual, a row more (the user, 2026-12-27). */
const TILE_HEIGHTS = ['flat', 'normal', 'tall'] as const;
export type TileHeight = (typeof TILE_HEIGHTS)[number];

/** One height for every page's tiles, kept in this browser („Einstellungen“ → Darstellung). */
const store = createStoredStore<TileHeight>({
  key: 'slider.tileHeight',
  parse: (value) => (TILE_HEIGHTS.includes(value as TileHeight) ? (value as TileHeight) : 'normal'),
  fallback: 'normal',
  crossTab: true,
});

const apply = () => {
  document.documentElement.dataset.tiles = store.getSnapshot();
};

/** Keeps the choice on `<html>`, where index.css reckons the tiles' height from it (`--tile-picture`). */
export function installTileHeight() {
  apply();
  store.subscribe(apply);
}

export function useTileHeight(): [TileHeight, (next: TileHeight) => void] {
  return [useSyncExternalStore(store.subscribe, store.getSnapshot), store.set];
}
