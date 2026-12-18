import type { SlideRenderer } from '@slider/shared';

/**
 * Who made a deck's PDF from its file: the server Chrome (`eigen`, a text file printed as Writer
 * prints), or Office/Google (`office`, old rows only).
 */
export type PdfMaker = Extract<SlideRenderer, 'office' | 'eigen'>;
