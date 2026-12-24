/**
 * Where the places stand at the lower edge, no side bar beside the page (`PlacesBar`): below md, as
 * shadcn's sidebar (`useIsMobile`, 768px), on a touch screen – a computer keeps the bar beside
 * however narrow its window. The classes' `bar-over:` / `bar-beside:` (index.css).
 */
export const NARROW_QUERY = '(max-width: 767px) and (pointer: coarse)';
/** A tablet: a finger's rows, the bar beside the page. Not for sizes: those go by the finger alone. */
export const TABLET_QUERY = '(min-width: 768px) and (pointer: coarse)';
