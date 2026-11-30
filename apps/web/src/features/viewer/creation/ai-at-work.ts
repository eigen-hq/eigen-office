import type { AiProposal, DeckCreation } from '@slider/shared';
import { useMemo } from 'react';
import { useAiProposals, useDeckCreation } from '@/lib/api';
import { useViewerData } from '../state/viewer-data';

/*
 * What the AI works on in this deck right now – for its light round the slides on the track and
 * the list at the top of its panel („wer gerade was macht“): the deck it builds from the prompt
 * on Folie 1, and each request of someone's it carries out (a comment's ⌘↵, a variant).
 */

export interface AiAtWork {
  /** The deck being built from the prompt, while it runs. */
  creation: DeckCreation | null;
  /** Requests running, newest first. */
  requests: AiProposal[];
  /** Slides the AI edits for a comment – each in its light. A variant has its own tile. */
  slideIds: ReadonlySet<string>;
}

export function useAiAtWork(): AiAtWork {
  const { deck } = useViewerData();
  const creation = useDeckCreation(deck.id, !deck.template).data;
  const { data: proposals } = useAiProposals(deck.id);
  const running = creation?.status === 'running' ? creation : null;
  const requests = useMemo(
    () => proposals?.filter((proposal) => proposal.status === 'running') ?? [],
    [proposals],
  );
  const slideIds = useMemo(
    () =>
      new Set(
        requests.filter((request) => request.commentId !== null).map((request) => request.slideId),
      ),
    [requests],
  );
  return { creation: running, requests, slideIds };
}
