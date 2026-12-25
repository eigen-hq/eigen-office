import { and, lt, notExists, or, eq } from 'drizzle-orm';
import {
  authChallenges,
  loginLinks,
  mailInsights,
  sessions,
  workspaceInvites,
  workspaceMembers,
  workspaces,
} from '../db/schema';
import { SESSION_MAX_AGE_MS } from '../auth/session';
import type { AppDeps } from '../deps';
import { retryBlobDeletions } from './blob-deletions';
import { sweepMailUploads } from './mail';
import { sweepAttachments } from './attachments';
import { sweepLinkPreviews } from './link-previews';
import { sweepMailLogos } from './mail-logos';
import { sweepOldEditImages } from './old-edit-images';
import { DAY_MS, INVITE_KEEP_DAYS } from './retention-rules';
import { sweepCloud } from './cloud/sweep';
import { sweepDeckTrash } from './decks';
import { purgeIfEmpty } from './workspaces/workspaces';

/**
 * Deletion deadlines (BER-143), enforced by one
 * hourly job: old invitations and expired sessions, files due to go. Accounts are the platform's:
 * none goes for being unused. Decks are no longer deleted for going unused: main cannot open them, so
 * nobody could keep one by opening it, and a deck takes its file in Cloud with it.
 */

/** Rows nobody needs any more: old invitations, expired sessions, passkey challenges, login links. */
export async function purgeStaleRows(deps: AppDeps): Promise<void> {
  const now = deps.clock.now();
  const inviteCutoff = new Date(now.getTime() - INVITE_KEEP_DAYS * DAY_MS);
  await deps.db
    .delete(workspaceInvites)
    .where(
      or(
        lt(workspaceInvites.expiresAt, inviteCutoff),
        lt(workspaceInvites.acceptedAt, inviteCutoff),
        lt(workspaceInvites.revokedAt, inviteCutoff),
      ),
    );
  await deps.db
    .delete(sessions)
    .where(
      or(
        lt(sessions.expiresAt, now),
        lt(sessions.createdAt, new Date(now.getTime() - SESSION_MAX_AGE_MS)),
      ),
    );
  await deps.db.delete(authChallenges).where(lt(authChallenges.expiresAt, now));
  await deps.db.delete(loginLinks).where(lt(loginLinks.expiresAt, now));
}

/**
 * Workspaces without members: their last one deleted the account, and purging them right
 * after failed. Older than a day, so none is caught between being created and its first member.
 */
async function purgeEmptyWorkspaces(deps: AppDeps): Promise<void> {
  const createdBefore = new Date(deps.clock.now().getTime() - DAY_MS);
  const empty = await deps.db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(
      and(
        lt(workspaces.createdAt, createdBefore),
        notExists(
          deps.db
            .select({ id: workspaceMembers.userId })
            .from(workspaceMembers)
            .where(eq(workspaceMembers.workspaceId, workspaces.id)),
        ),
      ),
    );
  for (const { id } of empty) {
    try {
      await purgeIfEmpty(deps, id);
    } catch (error) {
      deps.log.error(`Could not purge empty workspace ${id}`, error);
    }
  }
}

/** How long what an AI once wrote about a mail is kept – nothing writes any now, the rest runs out. */
const MAIL_INSIGHTS_KEEP_DAYS = 14;

/** An AI's words about a mail older than 14 days: gone. */
export async function sweepMailInsights(deps: AppDeps): Promise<void> {
  const before = new Date(deps.clock.now().getTime() - MAIL_INSIGHTS_KEEP_DAYS * DAY_MS);
  await deps.db.delete(mailInsights).where(lt(mailInsights.createdAt, before));
}

/** Everything above, once; one step failing doesn't hold up the others. */
async function enforceRetention(deps: AppDeps): Promise<void> {
  const steps = [
    purgeStaleRows,
    purgeEmptyWorkspaces,
    retryBlobDeletions,
    sweepOldEditImages,
    sweepCloud,
    sweepDeckTrash,
    sweepMailInsights,
    sweepMailUploads,
    sweepAttachments,
    sweepMailLogos,
    sweepLinkPreviews,
  ] as const;
  for (const step of steps) {
    try {
      await step(deps);
    } catch (error) {
      deps.log.error(`Enforcing deletion deadlines failed (${step.name})`, error);
    }
  }
}

/** Runs {@link enforceRetention} every hour; overlapping runs are skipped. */
export class RetentionSweeper {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly deps: AppDeps) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000);
    this.timer.unref?.();
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await enforceRetention(this.deps);
    } catch (error) {
      this.deps.log.error('Enforcing deletion deadlines failed', error);
    } finally {
      this.running = false;
    }
  }
}
