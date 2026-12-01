import { useEffect } from 'react';
import type { WorkspaceFont } from '@slider/shared';
import { loadWorkspaceFonts } from '@slider/render';

// The faces themselves are loaded by the renderer (`@slider/render`, `loadWorkspaceFonts`).
export { loadWorkspaceFonts, workspaceCssFamily } from '@slider/render';

/** {@link loadWorkspaceFonts} while a component shows them. */
export function useWorkspaceFontFaces(fonts: readonly WorkspaceFont[] | undefined): void {
  useEffect(() => {
    if (fonts) loadWorkspaceFonts(fonts);
  }, [fonts]);
}
