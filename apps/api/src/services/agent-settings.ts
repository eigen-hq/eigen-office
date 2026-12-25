import { BRAND_COLORS, type CompanionMode, type Viewer } from '@slider/shared';
import { eq } from 'drizzle-orm';
import { users } from '../db/schema';
import type { AppDeps } from '../deps';
import { mailSyncOf } from './mail';
import { ToolChatError } from './tool-error';

/**
 * The person's own settings a connected app may read – those kept on the server. What lives in
 * their browser alone (look, notifications, how things open) it cannot reach: it names them and
 * where the person sets them.
 */
const READ_DESCRIPTION =
  "The person's own settings: their name and colour (others see them by it), how often their mailboxes are checked, whether file names show their ending, how long before a meeting it shows beside the date in the header, whether the phone turns into a companion of the computer. Says too what only the person sets, in their browser, and where.";
export const READ_SETTINGS_TOOL = {
  name: 'read_settings',
  description: READ_DESCRIPTION,
  input_schema: { type: 'object' as const, properties: {} },
};

const BROWSER_ONLY =
  'Kept in the person’s browser only, set by them under „Einstellungen“ (the gear at the side bar’s foot; no page of its own): light or dark, notifications, where each app’s pages open, how files open and are sorted, how the mail list looks.';

const companionWord = (mode: CompanionMode) =>
  mode === 'auto'
    ? 'the phone turns into the companion by itself while the computer is in use'
    : mode === 'ask'
      ? "a sign in the phone's header offers it"
      : 'never';

const minutesWord = (minutes: number) =>
  minutes === 0
    ? 'only when they pull the mail list down'
    : minutes === 1
      ? 'every minute'
      : `every ${minutes} minutes`;

/** Runs read_settings for the person `viewer` is – nobody else's. */
export async function readSettings(deps: AppDeps, viewer: Viewer): Promise<string> {
  if (viewer.kind !== 'owner') throw new ToolChatError('Settings are only for a signed-in person.');
  const userId = viewer.author.id;
  const [sync, [user]] = await Promise.all([
    mailSyncOf(deps, userId),
    deps.db
      .select({
        showExtensions: users.showExtensions,
        companion: users.companion,
      })
      .from(users)
      .where(eq(users.id, userId)),
  ]);
  return [
    `name: ${viewer.author.name}`,
    `color: ${viewer.author.color} (one of ${BRAND_COLORS.join(', ')})`,
    `mail_check_minutes: ${sync.minutes} (${minutesWord(sync.minutes)})`,
    `show_extensions: ${user?.showExtensions ?? false} (file names ${user?.showExtensions ? 'with' : 'without'} their ending)`,
    `companion: ${user?.companion ?? 'auto'} (${companionWord(user?.companion ?? 'auto')})`,
    BROWSER_ONLY,
  ].join('\n');
}
