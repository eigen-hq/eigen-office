import type { symbolPaths } from '@/components/icon-symbols';

/**
 * Our own icons (24×24 viewBox): drawings Material Symbols has no symbol for. Everything else is a
 * Material Symbol (`icon-symbols.ts`) – take one from there before drawing here.
 */
export const iconPaths = {
  /** Own drawing: a window with its side bar (fold the side bar in or out). */
  sidePanel:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h3V6H5zm5 0v12h9V6h-9z',
  /** `sidePanel` with its left part filled: the side bar is open. */
  sidePanelOpen:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm5 2v12h9V6h-9z',
  /** Own drawing: a window with a side bar on its right and the AI's spark (the AI beside a mail). */
  aiPanel:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h10V6H5zm12 0v12h2V6h-2zM10 8.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z',
  /** `aiPanel` with its side bar filled: the AI's panel is open. */
  aiPanelOpen:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v12h10V6H5zM10 8.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z',
  /** Own drawing: a letter A in a frame (a font file of one's own). */
  fontFile:
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 2v14h14V5H5zM11 7h2l4 10h-2l-.8-2H9.8L9 17H7zM12 9.3l-1.6 4.1h3.2z',
  autoAwesome:
    'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
  /** Material Icons „auto_fix_high“: a picture cut out of its background (Freistellen). */
  autoFixHigh:
    'M7.5 5.6L10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5zm-7.63 5.29c-.39-.39-1.02-.39-1.41 0L1.29 18.96c-.39.39-.39 1.02 0 1.41l2.34 2.34c.39.39 1.02.39 1.41 0L16.7 11.05c.39-.39.39-1.02 0-1.41l-2.33-2.35zm-1.03 5.49l-2.12-2.12 2.44-2.44 2.12 2.12-2.44 2.44z',
  // Material Symbols Rounded "difference" – the change markers of a new version.
  dot: 'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z',
  /** Own drawing: a selection frame with corner handles round a text (the viewer's edit mode). */
  editor:
    'M2 2h4v4H2zM18 2h4v4h-4zM2 18h4v4H2zM18 18h4v4h-4zM6 3.25h12v1.5H6zM6 19.25h12v1.5H6zM3.25 6h1.5v12h-1.5zM19.25 6h1.5v12h-1.5zM8 8h8v1.75h-3.125V16h-1.75V9.75H8z',
  /** Drawn for Slider: two guides and a box against them. */
  guides:
    'M7.25 2h1.5v20h-1.5zM2 15.25h20v1.5H2zM11 4h8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm.5 1.5v5h7v-5z',
  /** Own drawing: a highlighter – fat hollow barrel, chisel tip – over a broad stroke (not a pen). */
  marker:
    'M14.95 1.76L20.24 7.05L13.53 13.75L10.56 14.85L8.57 16.84L3.94 14.65L7.15 11.44L8.25 8.47ZM10.28 9.12L12.88 11.72L17.6 7L15 4.4ZM2 19L22 19L22 22L2 22Z',
  /** Text and voice in one: the lines of a note beside a microphone (the comment composer's first tab). */
  notesMic:
    'M3 6h10v2H3V6Zm0 5h10v2H3v-2Zm0 5h7v2H3v-2ZM18.44 13.58C17.923 13.58 17.484 13.399 17.122 13.037C16.761 12.676 16.58 12.237 16.58 11.72V8C16.58 7.483 16.761 7.044 17.122 6.683C17.484 6.321 17.923 6.14 18.44 6.14C18.957 6.14 19.396 6.321 19.758 6.683C20.119 7.044 20.3 7.483 20.3 8V11.72C20.3 12.237 20.119 12.676 19.758 13.037C19.396 13.399 18.957 13.58 18.44 13.58ZM17.82 17.3V16.014C16.869 15.879 16.056 15.476 15.379 14.805C14.702 14.133 14.291 13.316 14.146 12.355C14.126 12.18 14.172 12.03 14.286 11.906C14.4 11.782 14.544 11.72 14.72 11.72C14.896 11.72 15.043 11.779 15.162 11.898C15.281 12.017 15.361 12.164 15.402 12.34C15.547 13.063 15.906 13.658 16.479 14.123C17.053 14.588 17.706 14.82 18.44 14.82C19.184 14.82 19.84 14.585 20.409 14.115C20.977 13.645 21.333 13.053 21.478 12.34C21.519 12.164 21.599 12.017 21.718 11.898C21.837 11.779 21.984 11.72 22.16 11.72C22.336 11.72 22.48 11.782 22.594 11.906C22.708 12.03 22.754 12.18 22.733 12.355C22.589 13.296 22.181 14.107 21.509 14.789C20.837 15.471 20.021 15.879 19.06 16.014V17.3C19.06 17.476 19.001 17.623 18.882 17.742C18.763 17.861 18.616 17.92 18.44 17.92C18.264 17.92 18.117 17.861 17.998 17.742C17.879 17.623 17.82 17.476 17.82 17.3ZM18.44 12.34C18.616 12.34 18.763 12.281 18.882 12.162C19.001 12.043 19.06 11.896 19.06 11.72V8C19.06 7.824 19.001 7.677 18.882 7.558C18.763 7.439 18.616 7.38 18.44 7.38C18.264 7.38 18.117 7.439 17.998 7.558C17.879 7.677 17.82 7.824 17.82 8V11.72C17.82 11.896 17.879 12.043 17.998 12.162C18.117 12.281 18.264 12.34 18.44 12.34Z',
  /** Own drawing: a straight line (a border drawn through). */
  lineSolid: 'M3 11h18v2H3z',
} as const;

export type IconName = keyof typeof iconPaths | keyof typeof symbolPaths;
