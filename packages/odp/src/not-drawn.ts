/**
 * Children of a shape that draw nothing themselves: its name for assistive technology
 * (`svg:title`, `svg:desc`), where connectors glue to it (`draw:glue-point`), its click actions
 * (`office:event-listeners`) and the outline text runs around in a text document
 * (`draw:contour-polygon`, `draw:contour-path`). A frame holding one of them beside its text box
 * or picture is drawn as without it.
 */
export const NOT_DRAWN_CHILDREN: ReadonlySet<string> = new Set([
  'svg:title',
  'svg:desc',
  'draw:glue-point',
  'office:event-listeners',
  'draw:contour-polygon',
  'draw:contour-path',
]);
