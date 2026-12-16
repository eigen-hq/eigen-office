import { createContext, useContext } from 'react';

/**
 * A Cloud page's head while „Hintergrundbild suchen“ is open (the user, 2026-12-16: „unten drunter
 * einfach quasi Fullscreen nur die Bilder“): the search (`PageCoverPhotos`) puts its field where
 * the toolbar stands and „Fotos von …“ beside „Hintergrundbild suchen“ in the path; `CloudPage` hides the page meanwhile.
 */
export interface CoverPhotoHead {
  field: HTMLElement | null;
  credit: HTMLElement | null;
  /** The search opened; `close` is the head's ✕. */
  open: (close: () => void) => void;
  /** It closed. */
  done: () => void;
}

export const CoverPhotoHeadContext = createContext<CoverPhotoHead | null>(null);

export const useCoverPhotoHead = () => useContext(CoverPhotoHeadContext);
