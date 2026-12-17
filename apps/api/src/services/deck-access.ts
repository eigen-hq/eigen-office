import { asc, eq } from 'drizzle-orm';
import type { DeckAccess } from '@slider/shared';
import type { Executor } from '../db/client';
import { deckAccessGrants, type DeckRow } from '../db/schema';

/**
 * "Zugriff einschränken": a review open only to selected members of its workspace – besides its
 * owner and the admins, who are never locked out. Who else is kept out sees the deck nowhere, as
 * if not a member (`auth/access`). The source's own sharing still applies on top.
 */

/** The deck's restriction and its list, in the order the accounts were added. */
export async function getDeckAccess(db: Executor, deck: DeckRow): Promise<DeckAccess> {
  const grants = await db
    .select({ userId: deckAccessGrants.userId })
    .from(deckAccessGrants)
    .where(eq(deckAccessGrants.deckId, deck.id))
    .orderBy(asc(deckAccessGrants.createdAt), asc(deckAccessGrants.userId));
  return { restricted: deck.restrictedAt !== null, userIds: grants.map((row) => row.userId) };
}
