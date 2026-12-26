/** Bytes per kind of stored file of a review. */
export interface DeckStorageBreakdown {
  /** The PowerPoint files, one per version. */
  originals: number;
  /** Slide images and thumbnails of every version. */
  slideImages: number;
  /** Voice and video recordings and drawn images attached to comments – never freed here. */
  media: number;
  /** Anything else under the deck (left-overs of interrupted imports). */
  other: number;
}
