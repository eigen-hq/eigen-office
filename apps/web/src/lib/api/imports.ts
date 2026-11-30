import type { Deck } from '@slider/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api-client';
import { cloudKeys } from './cloud';
import { queryKeys } from './keys';

/** A design to start from, and/or the folder or area in Cloud it lies in (else one's own files). */
export interface BlankDeckInput {
  masterId?: string;
  parentId?: string;
  areaId?: string;
}

/** Start from scratch: a new deck with one slide, blank or of a workspace design's first layout. */
export function useCreateBlankDeck(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input?: string | BlankDeckInput) => {
      const { masterId, parentId, areaId } =
        typeof input === 'string' ? { masterId: input } : (input ?? {});
      return api.post<Deck>('/decks/blank', {
        workspaceId,
        ...(masterId ? { masterId } : {}),
        ...(parentId ? { parentId } : {}),
        ...(areaId ? { areaId } : {}),
      });
    },
    onSuccess: (deck) => {
      queryClient.setQueryData(queryKeys.deck(deck.id), deck);
      void queryClient.invalidateQueries({ queryKey: queryKeys.deckLists });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      // It lies in Cloud as a file too.
      void queryClient.invalidateQueries({ queryKey: cloudKeys.all(workspaceId) });
    },
  });
}
