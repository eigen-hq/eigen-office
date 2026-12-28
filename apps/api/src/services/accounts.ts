import { and, eq, inArray, sql } from 'drizzle-orm';
import { BRAND_COLORS, type LoginError } from '@slider/shared';
import type { Executor } from '../db/client';
import { userIdentities, users, type UserRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { isUniqueViolation } from '../http/errors';

/**
 * Accounts: who the platform's login provider (`OIDC_MANAGED`) says signed in. Its word is the
 * account – no sign-up rules: a known identity (`sub`) signs into its account, a new one into the
 * account of its address (one from before the provider ran the accounts – never one that had
 * another `sub`: that is another person, whose address was given away) or a new account. Name,
 * address, admin and the company workspace follow (`services/managed-accounts`).
 */

interface IdentityInput {
  /** The provider's `sub`. */
  subject: string;
  email: string;
  name: string | null;
}

type SignInResult = { ok: true; user: UserRow } | { ok: false; error: LoginError };

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function findUserByEmail(db: Executor, email: string): Promise<UserRow | null> {
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  return row ?? null;
}

/** The provider's subjects an account has or had (`oidc_gone`): none, it never was the provider's. */
export const providerSubjects = (db: Executor, userId: string) =>
  db
    .select({ provider: userIdentities.provider, subject: userIdentities.subject })
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.userId, userId),
        inArray(userIdentities.provider, ['oidc', 'oidc_gone']),
      ),
    );

export const randomColor = () =>
  BRAND_COLORS[Math.floor(Math.random() * BRAND_COLORS.length)] ?? 'red';

/** Resolves (or creates) the account for a login; see the rules at the top of this file. */
export async function signInWithIdentity(
  deps: AppDeps,
  input: IdentityInput,
  retry = true,
): Promise<SignInResult> {
  const { db } = deps;
  const now = deps.clock.now();
  const email = normalizeEmail(input.email);
  const identity = and(
    inArray(userIdentities.provider, ['oidc', 'oidc_gone']),
    eq(userIdentities.subject, input.subject),
  );

  const [known] = await db
    .select({ user: users })
    .from(userIdentities)
    .innerJoin(users, eq(users.id, userIdentities.userId))
    .where(identity);
  if (known) {
    await db.update(userIdentities).set({ email }).where(identity);
    if (known.user.blockedAt) return { ok: false, error: 'account_blocked' };
    return { ok: true, user: known.user };
  }

  const attach = async (user: UserRow, executor: Executor = db) => {
    await executor.insert(userIdentities).values({
      provider: 'oidc',
      subject: input.subject,
      userId: user.id,
      email,
      createdAt: now,
    });
    return { ok: true as const, user };
  };

  const existing = await findUserByEmail(db, email);
  if (existing) {
    if (existing.blockedAt) return { ok: false, error: 'account_blocked' };
    const subjects = await providerSubjects(db, existing.id);
    // The same first login twice at once: the other one was quicker.
    if (subjects.some((one) => one.subject === input.subject)) return { ok: true, user: existing };
    if (subjects.length > 0) {
      deps.log.warn(`Managed accounts: a new login has the address of ${existing.id}, refused`);
      return { ok: false, error: 'account_blocked' };
    }
    return attach(existing);
  }

  try {
    // Account and identity together: a second, simultaneous first login waits for both.
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(users)
        .values({
          id: crypto.randomUUID(),
          name: input.name?.trim() || email.slice(0, email.indexOf('@')),
          email,
          color: randomColor(),
          createdAt: now,
        })
        .returning();
      if (!row) throw new Error('User insert returned no row');
      return attach(row, tx);
    });
  } catch (error) {
    // The same new login twice at once (two tabs, a double click): the other one created the
    // account – sign into it like any known identity (once; a second clash is a real error).
    if (!retry || !isUniqueViolation(error)) throw error;
    return signInWithIdentity(deps, input, false);
  }
}
