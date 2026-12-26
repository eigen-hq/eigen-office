export interface ShowRun {
  at: string;
  total: number;
  rows: {
    slideId: string;
    number: number;
    title: string | null;
    thumbnailUrl: string;
    aspectRatio: number;
    ms: number;
    skipped: boolean;
  }[];
}
