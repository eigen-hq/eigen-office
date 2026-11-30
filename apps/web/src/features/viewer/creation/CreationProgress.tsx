import { useEffect, useRef } from 'react';
import { useDeckCreation } from '@/lib/api';
import { useGoToSlide } from '../hooks/useGoToSlide';
import { useViewerData } from '../state/viewer-data';
import { useViewerToast } from '../state/viewer-toast';

/**
 * While the AI builds the deck from the prompt on Folie 1 nothing floats over the page: the slide
 * it writes lies on the track in its light (`SlideInTheMaking`), each slide shows there as it is
 * done, like any other edit, and the AI's avatar lights up – its panel lists what it does, the
 * outline and „Abbrechen“ (`DeckAiWork`). This only sees the run end while watched: done, the
 * deck goes to Folie 1; failed, a toast says why.
 */
export function CreationProgress() {
  const { deck } = useViewerData();
  const creation = useDeckCreation(deck.id, !deck.template).data;
  const toast = useViewerToast();
  const goTo = useGoToSlide();

  const last = useRef(creation?.status);
  useEffect(() => {
    const before = last.current;
    last.current = creation?.status;
    if (before !== 'running' || !creation || creation.status === 'running') return;
    if (creation.status === 'done') {
      goTo(0);
      toast('Präsentation erstellt');
    } else if (creation.status === 'failed' && creation.error) {
      toast(creation.error, 'danger');
    }
  }, [creation, goTo, toast]);

  return null;
}
