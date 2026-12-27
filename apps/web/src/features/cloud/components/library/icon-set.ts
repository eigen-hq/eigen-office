import { useQuery } from '@tanstack/react-query';
import { loadIcons, type IconKind } from '@/features/icons';

/** A set the app brings along, fetched once it is shown (`null`: none is). */
export const useIconSet = (kind: IconKind | null) =>
  useQuery({
    queryKey: ['icon-set', kind],
    queryFn: () => loadIcons(kind!),
    enabled: kind !== null,
    // It never changes while the page is open.
    staleTime: Infinity,
  });
