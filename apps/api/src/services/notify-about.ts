import { KEPT_NOTIFY_ABOUT, notifyAbout, type NotifyAbout } from '@slider/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/client';
import { userKept } from '../db/schema';

/** What each of these people is told of („Einstellungen“ › „Benachrichtigungen“). */
export async function notifyAboutOf(
  db: Database,
  userIds: readonly string[],
): Promise<(userId: string) => NotifyAbout> {
  const rows =
    userIds.length === 0
      ? []
      : await db
          .select({ userId: userKept.userId, value: userKept.value })
          .from(userKept)
          .where(and(eq(userKept.key, KEPT_NOTIFY_ABOUT), inArray(userKept.userId, [...userIds])));
  const kept = new Map(rows.map((row) => [row.userId, row.value]));
  return (userId) => notifyAbout(kept.get(userId) ?? null);
}
