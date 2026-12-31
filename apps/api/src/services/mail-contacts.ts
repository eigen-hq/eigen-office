import { and, asc, eq } from 'drizzle-orm';
import type { MailContact } from '@slider/shared';
import { emailHash } from '../crypto/content-crypto';
import { mailContacts, type MailContactRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, isUniqueViolation, notFound } from '../http/errors';
import { cloudContext } from './cloud/context';
import { requireRole } from './workspaces/roles';

/**
 * A person's own contacts in a workspace (the user, 2026-12-20: „Als Kontakt speichern“ on a
 * person of a mail): someone outside, kept by their address – one per address, each person their
 * own. Sealed as the rest; found by the address's hash.
 */

const dto = (row: MailContactRow): MailContact => ({
  id: row.id,
  name: row.name,
  address: row.address,
  company: row.company,
  phone: row.phone,
  note: row.note,
});

const ALREADY = 'Diese Adresse ist schon ein Kontakt.';

/** One's own contact, or 404. */
async function ownContact(deps: AppDeps, userId: string, contactId: string) {
  const [row] = await deps.db.select().from(mailContacts).where(eq(mailContacts.id, contactId));
  if (!row || row.userId !== userId) throw notFound('Diesen Kontakt gibt es nicht.');
  await requireRole(deps.db, row.workspaceId, userId);
  return row;
}

export async function listMailContacts(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<MailContact[]> {
  await cloudContext(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(mailContacts)
    .where(and(eq(mailContacts.workspaceId, workspaceId), eq(mailContacts.userId, userId)))
    .orderBy(asc(mailContacts.createdAt));
  return rows.map(dto).sort((a, b) => (a.name || a.address).localeCompare(b.name || b.address));
}

/** Kept: a new one – the address one has already: that one, as it is. */
export async function createMailContact(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  {
    id = crypto.randomUUID(),
    ...input
  }: {
    id?: string;
    name: string;
    address: string;
    company: string;
    phone: string;
    note: string;
  },
): Promise<MailContact> {
  await cloudContext(deps.db, workspaceId, userId);
  // Sent again by an app that never got the answer.
  const [known] = await deps.db.select().from(mailContacts).where(eq(mailContacts.id, id));
  if (known) return dto(await ownContact(deps, userId, id));
  const addressHash = emailHash(input.address);
  const now = deps.clock.now();
  const [made] = await deps.db
    .insert(mailContacts)
    .values({
      id,
      workspaceId,
      userId,
      ...input,
      addressHash,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();
  if (made) return dto(made);
  const [kept] = await deps.db
    .select()
    .from(mailContacts)
    .where(
      and(
        eq(mailContacts.workspaceId, workspaceId),
        eq(mailContacts.userId, userId),
        eq(mailContacts.addressHash, addressHash),
      ),
    );
  if (!kept) throw badRequest(ALREADY);
  return dto(kept);
}

export async function updateMailContact(
  deps: AppDeps,
  userId: string,
  contactId: string,
  patch: Partial<Pick<MailContact, 'name' | 'address' | 'company' | 'phone' | 'note'>>,
): Promise<MailContact> {
  const row = await ownContact(deps, userId, contactId);
  try {
    const [next] = await deps.db
      .update(mailContacts)
      .set({
        ...patch,
        ...(patch.address !== undefined && { addressHash: emailHash(patch.address) }),
        updatedAt: deps.clock.now(),
      })
      .where(eq(mailContacts.id, row.id))
      .returning();
    return dto(next!);
  } catch (error) {
    if (isUniqueViolation(error)) throw badRequest(ALREADY);
    throw error;
  }
}

export async function deleteMailContact(deps: AppDeps, userId: string, contactId: string) {
  const row = await ownContact(deps, userId, contactId);
  await deps.db.delete(mailContacts).where(eq(mailContacts.id, row.id));
}
