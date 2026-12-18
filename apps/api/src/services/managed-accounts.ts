import { and, asc, eq, ne } from 'drizzle-orm';
import { advisoryXactLock, type Executor, type Transaction } from '../db/client';
import {
  appConnections,
  calendarFeeds,
  instanceSettings,
  sessions,
  users,
  workspaceMembers,
  workspaces,
} from '../db/schema';
import type { UserRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, isUniqueViolation } from '../http/errors';
import { emailDomain } from '@slider/shared';
import { isCompanyMailDomain, nameFromDomain } from './mail-domains';
import { createWorkspace, ensurePersonalWorkspace } from './workspaces/workspaces';

/**
 * Accounts run by the OIDC provider (`OIDC_MANAGED`, see `config` `auth.managed`): a platform
 * that hosts Eigen Office owns who exists, who is admin and how long a sign-in lasts. Eigen
 * Office keeps the programs – and here, what follows from the provider's word:
 * - everyone lands in the one company workspace (created with its first person, kept in
 *   `instance_settings`), named as the platform names the company (`COMPANY_NAME`);
 * - members of the admin group are instance admins and workspace admins, everyone else is
 *   neither – decided anew at every login and every session check, never on a token without
 *   the `groups` claim;
 * - name and address follow the provider;
 * - a person the provider retires (SCIM `active: false`, or removed) signs in nowhere and loses
 *   every way in at once – sessions, the desktop app, calendar links, AI apps. Their data stays.
 */

const COMPANY_WORKSPACE_KEY = 'managed_workspace_id';

/** The company workspace's name when the platform names no company and no address tells one. */
const COMPANY_WORKSPACE_FALLBACK = 'Firma';

/**
 * The company workspace's name: the platform's word (`COMPANY_NAME`), else a guess from its first
 * person's domain (`firma.de` → „Firma“) – never from a freemail one, which names no company.
 */
function companyName(deps: Pick<AppDeps, 'config'>, founderEmail: string): string {
  const named = deps.config.auth.managed?.companyName;
  if (named) return named;
  const domain = emailDomain(founderEmail);
  return isCompanyMailDomain(domain) ? nameFromDomain(domain) : COMPANY_WORKSPACE_FALLBACK;
}

export const managedLoginOnly = (label: string) =>
  new ApiError(403, 'managed_login', `Hier meldest du dich nur mit „${label}“ an.`);

/**
 * The provider's groups of a token: `null` when it sent no `groups` claim at all – never read
 * as „in no group“, which would demote every admin on a token from a client without the mapper.
 */
function groupsOf(claims: Record<string, unknown>): string[] | null {
  const raw = claims['groups'];
  if (!Array.isArray(raw)) return null;
  // Keycloak's full paths („/cell-admins“) mean the same group.
  return raw.filter((g): g is string => typeof g === 'string').map((g) => g.replace(/^\//, ''));
}

/** The company workspace, created with `founderId` as its first member if there is none yet. */
async function companyWorkspaceId(
  deps: AppDeps,
  tx: Transaction,
  founder: { id: string; email: string },
): Promise<string> {
  await advisoryXactLock(tx, COMPANY_WORKSPACE_KEY);
  const [setting] = await tx
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, COMPANY_WORKSPACE_KEY));
  if (setting) return setting.value;
  const now = deps.clock.now();
  const workspace = await createWorkspace(tx, founder.id, companyName(deps, founder.email), now);
  // The company's, not its first person's: no creator (who would count it as theirs), and its
  // founder is no admin by founding it – the admin group decides, at their login.
  await tx.update(workspaces).set({ createdBy: null }).where(eq(workspaces.id, workspace.id));
  await tx
    .update(workspaceMembers)
    .set({ role: 'member' })
    .where(
      and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, founder.id)),
    );
  await tx
    .insert(instanceSettings)
    .values({ key: COMPANY_WORKSPACE_KEY, value: workspace.id, updatedAt: now });
  deps.log.info(`Managed accounts: company workspace ${workspace.id} created`);
  return workspace.id;
}

/**
 * Puts `user` into the company workspace (as member) unless they are in it already, and gives it
 * the company's name when the platform changed it (`COMPANY_NAME`).
 */
export async function joinCompany(deps: AppDeps, user: { id: string; email: string }) {
  const named = deps.config.auth.managed?.companyName;
  await deps.db.transaction(async (tx) => {
    const workspaceId = await companyWorkspaceId(deps, tx, user);
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId, userId: user.id, role: 'member', createdAt: deps.clock.now() })
      .onConflictDoNothing();
    if (named) {
      await tx
        .update(workspaces)
        .set({ name: named })
        .where(and(eq(workspaces.id, workspaceId), ne(workspaces.name, named)));
    }
  });
}

interface ProviderProfile {
  name: string | null;
  email: string | null;
  /** `null`: the token said nothing about groups – roles stay as they are. */
  groups: string[] | null;
}

export function profileOf(claims: Record<string, unknown>): ProviderProfile {
  const name =
    typeof claims['name'] === 'string' && claims['name'].trim()
      ? claims['name'].trim()
      : typeof claims['preferred_username'] === 'string'
        ? claims['preferred_username']
        : null;
  const email =
    typeof claims['email'] === 'string' && claims['email'].includes('@')
      ? claims['email'].trim().toLowerCase()
      : null;
  return { name, email, groups: groupsOf(claims) };
}

/**
 * Applies what the provider says about `userId`: name, address, and – when the token carries
 * groups – instance admin and the role in the company workspace. Every login and session check.
 */
export async function applyProfile(deps: AppDeps, userId: string, profile: ProviderProfile) {
  const managed = deps.config.auth.managed;
  if (!managed) return;
  const [user] = await deps.db.select().from(users).where(eq(users.id, userId));
  if (!user) return;
  await updateNameAndEmail(deps.db, user, profile, deps);
  await joinCompany(deps, user);
  if (!profile.groups) return;
  const admin = profile.groups.includes(managed.adminGroup);
  if (user.isInstanceAdmin !== admin) {
    await deps.db.update(users).set({ isInstanceAdmin: admin }).where(eq(users.id, userId));
    deps.log.info(`Managed accounts: ${userId} is ${admin ? 'now' : 'no longer'} instance admin`);
  }
  const workspaceId = await companyWorkspaceOf(deps.db);
  if (!workspaceId) return;
  const [member] = await deps.db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  // Only admin or not: a member a workspace admin made reviewer stays reviewer.
  const role = admin ? 'admin' : member?.role === 'admin' ? 'member' : null;
  if (role && member?.role !== role) {
    await deps.db
      .update(workspaceMembers)
      .set({ role })
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      );
  }
}

/**
 * In the company workspace the admin group makes admins: nobody is made admin there by hand, and
 * an admin's role isn't changed by hand either (the next check would undo both). Other roles –
 * member, reviewer, viewer – are the workspace admins' to give.
 */
export async function assertCompanyRoleChange(
  deps: Pick<AppDeps, 'config' | 'db'>,
  workspaceId: string,
  targetId: string,
  role: string,
): Promise<void> {
  if (!deps.config.auth.managed) return;
  if (workspaceId !== (await companyWorkspaceOf(deps.db))) return;
  const [member] = await deps.db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, targetId)),
    );
  if (role === 'admin' || member?.role === 'admin') {
    throw new ApiError(
      403,
      'managed_login',
      'Wer im Firmen-Workspace Admin ist, legt eure Firmen-Anmeldung fest.',
    );
  }
}

/** With `COMPANY_NAME` the company workspace's name is the platform's: no renaming it here. */
export async function assertCompanyRename(
  deps: Pick<AppDeps, 'config' | 'db'>,
  workspaceId: string,
): Promise<void> {
  if (!deps.config.auth.managed?.companyName) return;
  if (workspaceId !== (await companyWorkspaceOf(deps.db))) return;
  throw new ApiError(
    403,
    'managed_login',
    'Der Name des Firmen-Workspace kommt von eurer Plattform und wird dort geändert.',
  );
}

/** Name and address come from the provider: refuses changing the name by hand. */
export function assertOwnName(deps: Pick<AppDeps, 'config'>): void {
  if (!deps.config.auth.managed) return;
  throw new ApiError(
    403,
    'managed_login',
    'Name und Adresse kommen von eurer Firmen-Anmeldung und werden dort geändert.',
  );
}

/**
 * The dev login's owner (`AUTH_DEV_LOGIN`, no provider) lands in the company workspace like
 * everyone the provider signs in. Where none is noted yet (a checkout from before), the owner's
 * oldest workspace becomes it, else the installation's oldest (one installation, one workspace),
 * and only an installation without any gets „Mein Workspace“. The owner is admin there unless
 * they were a member already. A note pointing at a workspace that is gone counts as none.
 */
export async function devOwnerCompany(
  deps: Pick<AppDeps, 'db' | 'clock' | 'log'>,
  ownerId: string,
): Promise<string> {
  return deps.db.transaction(async (tx) => {
    await advisoryXactLock(tx, COMPANY_WORKSPACE_KEY);
    const now = deps.clock.now();
    const noted = await companyWorkspaceOf(tx);
    const [exists] = noted
      ? await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, noted))
      : [];
    let workspaceId = exists?.id;
    if (!workspaceId) {
      const [own] = await tx
        .select({ id: workspaceMembers.workspaceId })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.userId, ownerId))
        .orderBy(asc(workspaceMembers.createdAt))
        .limit(1);
      const [oldest] = own
        ? [own]
        : await tx
            .select({ id: workspaces.id })
            .from(workspaces)
            .orderBy(asc(workspaces.createdAt))
            .limit(1);
      workspaceId = oldest?.id ?? (await ensurePersonalWorkspace(tx, ownerId, now));
      await tx
        .insert(instanceSettings)
        .values({ key: COMPANY_WORKSPACE_KEY, value: workspaceId, updatedAt: now })
        .onConflictDoUpdate({
          target: instanceSettings.key,
          set: { value: workspaceId, updatedAt: now },
        });
      deps.log.info(`Dev login: workspace ${workspaceId} is the company workspace`);
    }
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId, userId: ownerId, role: 'admin', createdAt: now })
      .onConflictDoNothing();
    return workspaceId;
  });
}

/** The company workspace's id, `null` until its first person signed in. */
export async function companyWorkspaceOf(db: Executor): Promise<string | null> {
  const [setting] = await db
    .select({ value: instanceSettings.value })
    .from(instanceSettings)
    .where(eq(instanceSettings.key, COMPANY_WORKSPACE_KEY));
  return setting?.value ?? null;
}

async function updateNameAndEmail(
  db: Executor,
  user: UserRow,
  profile: ProviderProfile,
  deps: Pick<AppDeps, 'log'>,
) {
  const patch: Partial<Pick<UserRow, 'name' | 'email'>> = {};
  if (profile.name && profile.name !== user.name) patch.name = profile.name;
  if (profile.email && profile.email !== user.email) {
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, profile.email), ne(users.id, user.id)));
    // Another account has the address (from before the provider ran the accounts): keep ours.
    if (taken)
      deps.log.warn(`Managed accounts: ${profile.email} is taken, ${user.id} keeps its address`);
    else patch.email = profile.email;
  }
  if (Object.keys(patch).length === 0) return;
  try {
    await db.update(users).set(patch).where(eq(users.id, user.id));
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}

/**
 * The provider retired the person (`active: false`, or removed): signs in nowhere, and every
 * way in ends now – sessions (the desktop app's too), calendar links, AI apps. Data and
 * memberships stay, so the company keeps what they made; `active: true` lets them in again.
 * Instance admin goes with it.
 */
export async function setRetired(deps: AppDeps, userId: string, retired: boolean): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
    if (!user || retired === (user.blockedAt !== null)) return;
    await tx
      .update(users)
      .set({
        blockedAt: retired ? deps.clock.now() : null,
        ...(retired ? { isInstanceAdmin: false } : {}),
      })
      .where(eq(users.id, userId));
    if (!retired) return;
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(calendarFeeds).where(eq(calendarFeeds.userId, userId));
    await tx.delete(appConnections).where(eq(appConnections.userId, userId));
  });
  deps.log.info(`Managed accounts: ${userId} ${retired ? 'retired' : 'active again'}`);
}
