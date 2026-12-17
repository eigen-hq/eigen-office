import { Hono } from 'hono';
import type { Viewer } from '@slider/shared';
import {
  requireDeckAccess,
  requireOwner,
  viewerAccess,
  type DeckViewerAccess,
} from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { deleteDeck, listTrashedDecks, restoreDeck, trashDeck } from '../services/decks';
import { requireRole } from '../services/workspaces';

/** `?workspaceId=` → that workspace (members only); without it: all my workspaces. */
async function workspaceIdsOf(
  deps: AppDeps,
  viewer: Viewer,
  access: DeckViewerAccess,
  workspaceId: string | undefined,
): Promise<string[]> {
  if (!workspaceId) return [...access.roles.keys()];
  await requireRole(deps.db, workspaceId, viewer.author.id);
  return [workspaceId];
}

/**
 * Presentations are plain files in Cloud: what is left of them here is Cloud's trash for
 * presentations without a file (listed, brought back, deleted for good).
 */
export function decksRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);

  return (
    new Hono<ViewerEnv>()
      /** The trash: deleted presentations the caller may bring back. */
      .get('/decks/trash', viewer, async (c) => {
        const { viewer } = c.var;
        requireOwner(viewer);
        const access = await viewerAccess(deps.db, viewer);
        const workspaceIds = await workspaceIdsOf(deps, viewer, access, c.req.query('workspaceId'));
        return c.json(await listTrashedDecks(deps, workspaceIds, access));
      })

      .delete('/decks/:deckId', viewer, async (c) => {
        const deck = await requireDeckAccess(deps, c.var.viewer, c.req.param('deckId'), 'own');
        // Into the trash. A template being designed has none: it goes for good.
        if (deck.isTemplate || c.var.viewer.kind !== 'owner') await deleteDeck(deps, deck.id);
        else await trashDeck(deps, deck.id, c.var.viewer.author.id);
        return c.body(null, 204);
      })

      /** „Wiederherstellen“: back from the trash. */
      .post('/decks/:deckId/restore', viewer, async (c) => {
        const deck = await requireDeckAccess(
          deps,
          c.var.viewer,
          c.req.param('deckId'),
          'own',
          'trash',
        );
        await restoreDeck(deps, deck.id);
        return c.body(null, 204);
      })

      /** „Endgültig löschen“: out of the trash, gone for everyone. */
      .delete('/decks/:deckId/trash', viewer, async (c) => {
        const deck = await requireDeckAccess(
          deps,
          c.var.viewer,
          c.req.param('deckId'),
          'own',
          'trash',
        );
        await deleteDeck(deps, deck.id);
        return c.body(null, 204);
      })
  );
}
