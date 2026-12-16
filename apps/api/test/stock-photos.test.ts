import { describe, expect, it } from 'vitest';
import type { StockPhotoRecord } from '../src/db/schema';
import type { AppDeps } from '../src/deps';
import {
  randomPhotos,
  searchPhotos,
  stockPageOf,
  type StockPhotoSource,
} from '../src/services/stock-photos';
import { createTestContext, signedInUser, TestClock, testConfig } from './helpers';

const record = (id: string): StockPhotoRecord => ({
  id,
  description: null,
  width: 4000,
  height: 3000,
  color: '#888888',
  thumbUrl: `https://images.unsplash.com/${id}?w=400`,
  rawUrl: `https://images.unsplash.com/${id}`,
  credit: {
    name: 'Jo',
    profileUrl: 'https://unsplash.com/@jo',
    photoUrl: 'https://unsplash.com/photos/x',
  },
  downloadLocation: `https://api.unsplash.com/photos/${id}/download`,
});

/** A fake Unsplash that counts its calls for random photos. */
function fakeSource() {
  const calls: { count: number }[] = [];
  const source: StockPhotoSource = {
    search: async () => [],
    random: async ({ count }) => {
      calls.push({ count });
      return Array.from({ length: count }, (_, i) => record(`r${calls.length}-${i}`));
    },
    photo: async () => null,
    picture: async () => new Uint8Array(),
    track: async () => {},
  };
  return { source, calls };
}

describe('stock photos', () => {
  it('at random and searched cost Unsplash one call each, asked twice at once too, a failed search asked again', async () => {
    {
      const { source, calls } = fakeSource();
      const clock = new TestClock();
      // Its own count: the cache is the module's, shared with other tests.
      const deps = { config: testConfig(), stockPhotos: source, clock } as unknown as AppDeps;

      const first = await randomPhotos(deps, 'w', { count: 7 });
      expect(first).toHaveLength(7);
      expect(await randomPhotos(deps, 'w', { count: 7 })).toEqual(first);
      expect(calls).toHaveLength(1);

      clock.advance(16 * 60_000);
      const later = await randomPhotos(deps, 'w', { count: 7 });
      expect(calls).toHaveLength(2);
      expect(later[0]?.id).not.toBe(first[0]?.id);
    }
    {
      const asked: string[] = [];
      const pages: (number | undefined)[] = [];
      let failing = true;
      const source: StockPhotoSource = {
        search: async (query, options) => {
          asked.push(query);
          pages.push(options.page);
          await new Promise((resolve) => setTimeout(resolve, 5));
          if (query === 'kaputt' && failing) throw new Error('Unsplash ist weg');
          return [record(`${query}-${asked.length}`)];
        },
        random: async () => [],
        photo: async () => null,
        picture: async () => new Uint8Array(),
        track: async () => {},
      };
      const deps = {
        config: testConfig(),
        stockPhotos: source,
        clock: new TestClock(),
      } as unknown as AppDeps;

      const [first, again] = await Promise.all([
        searchPhotos(deps, 'w', 'Leuchtturm'),
        searchPhotos(deps, 'w', ' leuchtturm '),
      ]);
      expect(again).toBe(first);
      expect(asked).toEqual(['Leuchtturm']);

      await expect(searchPhotos(deps, 'w', 'kaputt')).rejects.toThrow('Unsplash ist weg');
      failing = false;
      expect(await searchPhotos(deps, 'w', 'kaputt')).toHaveLength(1);
      expect(asked).toEqual(['Leuchtturm', 'kaputt', 'kaputt']);

      // The grid scrolled to its end: the next page, its own call and its own cache – the first
      // not asked again. `?page=` past the last or not a number: the bounds.
      const second = await searchPhotos(deps, 'w', 'Leuchtturm', { page: 2 });
      expect(second).not.toBe(first);
      expect(await searchPhotos(deps, 'w', 'leuchtturm', { page: 2 })).toBe(second);
      expect(asked).toEqual(['Leuchtturm', 'kaputt', 'kaputt', 'Leuchtturm']);
      expect(pages.at(-1)).toBe(2);
      expect([stockPageOf('3'), stockPageOf('0'), stockPageOf('x'), stockPageOf('99')]).toEqual([
        3, 1, 1, 20,
      ]);
    }
    {
      // One's background picture (Einstellungen › Darstellung): searched without a word to
      // Unsplash's download count, taken – its picture back, not wider than needed – counted once.
      const pictures: string[] = [];
      const tracked: string[] = [];
      const source: StockPhotoSource = {
        search: async (query) => [record(`hintergrund-${query}`)],
        random: async () => [],
        photo: async () => null,
        picture: async (url) => {
          pictures.push(url);
          return new Uint8Array([0xff, 0xd8, 0xff, 7]);
        },
        track: async (location) => {
          tracked.push(location);
        },
      };
      const ctx = await createTestContext({ stockPhotos: source });
      try {
        expect(await (await ctx.request('/api/me/backdrop')).json()).toEqual({
          source: 'unsplash',
        });
        const found = await ctx.request('/api/me/backdrop/photos?q=Fjord');
        expect(await found.json()).toMatchObject({ photos: [{ id: 'hintergrund-Fjord' }] });
        expect(tracked).toEqual([]);
        const taken = await ctx.request('/api/me/backdrop/photos/hintergrund-Fjord', {
          method: 'POST',
        });
        expect(taken.status).toBe(200);
        expect(taken.headers.get('Content-Type')).toBe('image/jpeg');
        expect([...new Uint8Array(await taken.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 7]);
        expect(pictures).toHaveLength(1);
        expect(pictures[0]).toContain('w=1280');
        await expect
          .poll(() => tracked)
          .toEqual(['https://api.unsplash.com/photos/hintergrund-Fjord/download']);
        // Someone in none of the workspaces: no photo service for them.
        const stranger = await signedInUser(ctx, { name: 'Fremd', email: 'fremd@firma.de' });
        expect(
          await (await ctx.request('/api/me/backdrop', { cookie: stranger.cookie })).json(),
        ).toEqual({ source: null });
        expect(
          (await ctx.request('/api/me/backdrop/photos?q=Fjord', { cookie: stranger.cookie }))
            .status,
        ).toBe(404);
      } finally {
        await ctx.cleanup();
      }
    }
  });
});
