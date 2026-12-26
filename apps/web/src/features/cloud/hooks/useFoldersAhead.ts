import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CloudArea, CloudNode } from '@slider/shared';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cloudListQuery } from '@/lib/api';
import { motionMs } from '@/lib/preferences/motion-ms';
import { mayHaveThumbnail, thumbnailUrl, type Pictured } from '../lib/thumbnails';
import { useCloud } from './useCloud';

/** So many folders at most, and of each so many pictures: about what a phone shows at once. */
const FOLDERS = 12;
const PICTURES = 10;
/** So many are held in all, the ones longest not asked for go first. */
const HELD = 120;

/** Held, not only fetched: one no one holds is asked about again, and its tile is empty meanwhile. */
const held = new Map<string, HTMLImageElement>();

function hold(url: string) {
  const image = held.get(url) ?? new Image();
  held.delete(url);
  held.set(url, image);
  if (!image.src) {
    image.fetchPriority = 'low';
    // Not there (offline, still being drawn): asked for anew the next time.
    image.onerror = () => held.delete(url);
    image.src = url;
  }
  for (const oldest of held.keys()) {
    if (held.size <= HELD) return;
    held.delete(oldest);
  }
}

/**
 * On a touch screen what lies in the folders shown is fetched before one is opened, with its small
 * pictures (the user, 2026-12-27): no pointer over a folder says there which one comes next
 * (`useItem`), and it slid in as a skeleton, then without pictures. `sorted`: as its page will show it.
 */
export function useFoldersAhead(
  areas: readonly CloudArea[],
  nodes: readonly CloudNode[],
  sorted: (nodes: readonly CloudNode[]) => readonly CloudNode[],
) {
  const { workspace } = useCloud();
  const queryClient = useQueryClient();
  const touch = useMediaQuery('(pointer: coarse)');
  const places = [
    ...areas.map(({ id }) => ({ scope: 'folder' as const, area: id })),
    ...nodes.flatMap(({ kind, deleted, id }) =>
      kind === 'folder' && !deleted ? { scope: 'folder' as const, folder: id } : [],
    ),
  ].slice(0, touch ? FOLDERS : 0);
  const key = JSON.stringify(places);
  useEffect(() => {
    let over = false;
    // Once the page has slid in.
    const timer = window.setTimeout(() => {
      for (const place of places)
        void queryClient
          .fetchQuery({ ...cloudListQuery(workspace.id, place), staleTime: 30_000 })
          .then((list) => {
            if (over) return;
            sorted(list.nodes)
              .slice(0, PICTURES)
              .flatMap<Pictured>((node) => (node.kind === 'folder' ? (node.peek ?? []) : node))
              .filter(mayHaveThumbnail)
              .forEach((file) => hold(thumbnailUrl(file)));
          })
          // Opened, it says so itself.
          .catch(() => {});
    }, motionMs());
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the places: made anew with every render, the same ones fetch nothing anew
  }, [key, queryClient, workspace.id]);
}
