import type { InstalledFont } from '@slider/shared';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api-client';

/** The fonts installed on the server, by name. */
export const useInstalledFonts = () =>
  useQuery({
    queryKey: ['installed-fonts'],
    queryFn: () => apiRequest<InstalledFont[]>('/fonts'),
    // They change only with the server itself.
    staleTime: Infinity,
  });
