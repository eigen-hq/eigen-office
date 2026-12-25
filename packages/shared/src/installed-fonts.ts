/** A font family installed on the server („Bibliothek“ › „Fonts“). */
export interface InstalledFont {
  family: string;
  /** How many styles of it there are (regular, bold, italic …). */
  styles: number;
  /** Its regular style, to draw it in: `installedFontPath`. */
  file: string;
}

/** Path under `API_PREFIX` of an installed font's file. */
export const installedFontPath = (file: string) => `/fonts/${encodeURIComponent(file)}`;
