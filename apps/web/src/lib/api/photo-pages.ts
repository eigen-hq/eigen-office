import { STOCK_PAGE_SIZE, STOCK_PAGES, type StockSearch } from '@slider/shared';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';

/**
 * A photo search as pages (`PhotoGrid`'s for a slide, a document, a page's head, the background
 * picture): the first page for the term, the next (`?page=`) as the grid scrolls to its end – till
 * a page comes back short or {@link STOCK_PAGES} were asked. Nothing typed: photos at random, one
 * page. One letter is no search yet.
 */
export function usePhotoPages(
  queryKey: QueryKey,
  term: string,
  fetchPage: (page: number) => Promise<StockSearch>,
  enabled = true,
) {
  const typed = term.trim().length > 0;
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, _all, page) =>
      typed && last.photos.length >= STOCK_PAGE_SIZE && page < STOCK_PAGES ? page + 1 : undefined,
    enabled: enabled && term.trim().length !== 1,
    staleTime: 10 * 60_000,
  });
}

export type PhotoPages = ReturnType<typeof usePhotoPages>;

/** `q` and, past the first, `page` for a photo search's address. */
export function photoParams(term: string, page: number, more?: Record<string, string>) {
  const params = new URLSearchParams({ q: term.trim(), ...more });
  if (page > 1) params.set('page', String(page));
  return params;
}
