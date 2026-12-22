import { z } from 'zod';

/*
 * A workspace's brand colours („Bibliothek“ › „Farben“): each a value with a name, for everyone in
 * the workspace; its members add them.
 */

export const MAX_WORKSPACE_COLORS = 200;
export const MAX_COLOR_NAME = 60;

/** `#rrggbb`, lower case – as it is kept. */
export const isColorValue = (color: string) => /^#[0-9a-f]{6}$/.test(color);

/** `PUT /workspaces/:id/colors/:color` – `:color` without its `#`: adds it, or names it anew. */
export const workspaceColorInputSchema = z.object({
  name: z.string().trim().min(1).max(MAX_COLOR_NAME),
});

/** One of the workspace's brand colours. */
export interface WorkspaceColor {
  /** `#rrggbb`. */
  color: string;
  name: string;
  /** The caller may name it anew and delete it: their own, or as admin. */
  canEdit: boolean;
}
