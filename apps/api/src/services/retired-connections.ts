import { and, eq, inArray, isNotNull, isNull, ne, notInArray, or } from 'drizzle-orm';
import { decryptToken } from '../auth/token-crypto';
import type { Executor } from '../db/client';
import {
  googleConnections,
  instanceSettings,
  mailAccounts,
  microsoftConnections,
  nextcloudConnections,
  userIdentities,
} from '../db/schema';
import type { Logger } from '../logger';
import { OAUTH_MAILBOX_GONE } from '../mail/sign-in-needed';

/*
 * Google Drive and OneDrive/SharePoint are gone (files come from a link or an upload). Their connections held refresh tokens with access to
 * people's files: at start each Google grant is revoked at Google, then every row of both is
 * deleted – decks pointing at one let go of it (`set null`). Microsoft has no call that revokes a
 * single refresh token: deleted here, it is never used again and runs out on its own (90 days);
 * people remove Slider from their Microsoft account themselves. A Google grant Google could not be
 * asked about (offline at start) stays for the next start. Once both are empty: nothing to do.
 *
 * Nextcloud is gone too – as a file source and as a login. Its connections held app passwords
 * (full access as that person, no scopes): each is deleted at its Nextcloud, then the row – decks
 * synced through one keep what they have and let go of it (`set null`). One whose Nextcloud could
 * not be reached stays for the next start. Nextcloud logins and the settings of the Nextcloud
 * login (`NEXTCLOUD_*` saved on the setup page) are deleted.
 *
 * Mailboxes and calendars signed in through Microsoft or Google (OAuth) are gone as well – other
 * services' accounts come through the platform later. Their rows stay with their mails: each is
 * marked once as signed out (`signin`, never read by itself again) with the reason as its error
 * (`OAUTH_MAILBOX_GONE`); its person removes it or adds the mailbox anew with a password.
 */

const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_PURPOSE = 'google-refresh-token';
const NEXTCLOUD_PURPOSE = 'nextcloud-app-password';

type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export async function retireFileConnections(deps: {
  db: Executor;
  secret: string;
  log: Logger;
  fetch?: Fetch;
}): Promise<void> {
  const fetchImpl = deps.fetch ?? fetch;
  const grants = await deps.db
    .select({ id: googleConnections.id, refreshToken: googleConnections.refreshToken })
    .from(googleConnections)
    .where(isNotNull(googleConnections.refreshToken));
  let revoked = 0;
  /** Google could not be asked (offline, an error there): kept for the next start. */
  const retry: string[] = [];
  for (const grant of grants) {
    const result = await revokeGoogleGrant({ ...deps, fetch: fetchImpl }, grant);
    if (result === 'revoked') revoked += 1;
    else if (result === 'retry') retry.push(grant.id);
  }
  const google = await deps.db
    .delete(googleConnections)
    .where(retry.length > 0 ? notInArray(googleConnections.id, retry) : undefined)
    .returning({ id: googleConnections.id });
  const microsoft = await deps.db
    .delete(microsoftConnections)
    .returning({ id: microsoftConnections.id });
  if (google.length + microsoft.length > 0) {
    deps.log.info(
      `Retired file connections: ${google.length} Google (${revoked} revoked), ${microsoft.length} Microsoft`,
    );
  }
  await retireNextcloud({ ...deps, fetch: fetchImpl });
  await retireMailOAuth(deps);
}

/** Microsoft's and Google's mailboxes and calendars: marked as signed out, once. */
async function retireMailOAuth(deps: { db: Executor; log: Logger }): Promise<void> {
  const marked = await deps.db
    .update(mailAccounts)
    .set({ state: 'signin', error: OAUTH_MAILBOX_GONE })
    .where(
      and(
        inArray(mailAccounts.auth, ['microsoft', 'google']),
        or(
          ne(mailAccounts.state, 'signin'),
          isNull(mailAccounts.error),
          ne(mailAccounts.error, OAUTH_MAILBOX_GONE),
        ),
      ),
    )
    .returning({ id: mailAccounts.id });
  if (marked.length > 0) {
    deps.log.info(`Retired mail sign-ins: ${marked.length} Microsoft/Google mailboxes signed out`);
  }
}

async function retireNextcloud(deps: {
  db: Executor;
  secret: string;
  log: Logger;
  fetch: Fetch;
}): Promise<void> {
  const rows = await deps.db.select().from(nextcloudConnections);
  const gone: string[] = [];
  for (const row of rows) {
    if ((await revokeNextcloudPassword(deps, row)) !== 'retry') gone.push(row.id);
  }
  if (gone.length > 0) {
    await deps.db.delete(nextcloudConnections).where(inArray(nextcloudConnections.id, gone));
  }
  const logins = await deps.db
    .delete(userIdentities)
    .where(eq(userIdentities.provider, 'nextcloud'))
    .returning({ subject: userIdentities.subject });
  await deps.db
    .delete(instanceSettings)
    .where(
      inArray(instanceSettings.key, [
        'NEXTCLOUD_URL',
        'NEXTCLOUD_CLIENT_ID',
        'NEXTCLOUD_CLIENT_SECRET',
      ]),
    );
  if (rows.length + logins.length > 0) {
    deps.log.info(
      `Retired Nextcloud: ${gone.length} of ${rows.length} connections, ${logins.length} logins`,
    );
  }
}

/**
 * Deletes one app password at its Nextcloud (`DELETE /ocs/v2.php/core/apppassword`, 401: gone
 * already). `retry`: the Nextcloud could not be reached or failed; `gone`: nothing (left) to
 * revoke there, or unreadable (another secret). Never throws. The address is the one the password came from –
 * nothing else is sent there, and no redirect is followed.
 */
export async function revokeNextcloudPassword(
  deps: { secret: string; log: Logger; fetch?: Fetch },
  row: { id: string; serverUrl: string; loginName: string; appPassword: string | null },
): Promise<'revoked' | 'retry' | 'gone'> {
  if (!row.appPassword) return 'gone';
  let appPassword: string;
  try {
    appPassword = await decryptToken(deps.secret, row.appPassword, NEXTCLOUD_PURPOSE);
  } catch (error) {
    deps.log.warn(`Could not read a Nextcloud app password (connection ${row.id})`, error);
    return 'gone';
  }
  try {
    const auth = Buffer.from(`${row.loginName}:${appPassword}`).toString('base64');
    const response = await (deps.fetch ?? fetch)(`${row.serverUrl}/ocs/v2.php/core/apppassword`, {
      method: 'DELETE',
      headers: { Authorization: `Basic ${auth}`, 'OCS-APIRequest': 'true' },
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    await response.body?.cancel();
    if (response.ok || response.status === 401) return 'revoked';
    // Down or busy: next start. Moved or gone (a redirect, 404): nothing left to revoke there.
    return response.status >= 500 || response.status === 429 ? 'retry' : 'gone';
  } catch (error) {
    deps.log.warn(`Could not revoke a Nextcloud app password (connection ${row.id})`, error);
    return 'retry';
  }
}

/**
 * Revokes one Google grant at Google. `retry`: Google could not be asked (offline, an error
 * there); `gone`: unreadable (another secret) – it can never be used or revoked. Never throws.
 */
export async function revokeGoogleGrant(
  deps: { secret: string; log: Logger; fetch?: Fetch },
  grant: { id: string; refreshToken: string | null },
): Promise<'revoked' | 'retry' | 'gone'> {
  if (!grant.refreshToken) return 'gone';
  let token: string;
  try {
    token = await decryptToken(deps.secret, grant.refreshToken, GOOGLE_PURPOSE);
  } catch (error) {
    deps.log.warn(`Could not read a Google grant (connection ${grant.id})`, error);
    return 'gone';
  }
  try {
    const response = await (deps.fetch ?? fetch)(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(15_000),
    });
    await response.body?.cancel();
    // 400 `invalid_token`: revoked or expired already.
    return response.ok || response.status === 400 ? 'revoked' : 'retry';
  } catch (error) {
    deps.log.warn(`Could not revoke a Google grant (connection ${grant.id})`, error);
    return 'retry';
  }
}
