import { personAccessToken } from '../auth/managed-session';
import { decodeJwtPayload } from '../auth/id-token';
import { OidcError } from '../auth/oidc';
import type { AppDeps } from '../deps';
import { PRODUCT_NAME } from '@slider/shared';

/*
 * People's own mailboxes on the cell's mail server (eigen-platform `needs.mailboxes`, E-446): the
 * person's access token from their sign-in to Eigen Office opens their `<username>@<domain>` on
 * IMAP and SMTP (XOAUTH2) – no mail password. The platform puts the scope and the mail server's
 * audience only into the tokens of people with a mailbox there, so the token itself tells who has
 * one. Like the other apps' tools (`services/app-tools.ts`), only while the person is signed in in
 * a browser: their session holds the tokens; without one the mailbox waits, quietly.
 */

/** The scope the cell's mail server requires on IMAP and SMTP. */
export const CELL_MAIL_SCOPE = 'urn:ietf:params:oauth:scope:mail';
/** The audience it takes. */
export const CELL_MAIL_AUDIENCE = 'cell-mail';

/** Said on a cell mailbox nobody can sign in to right now. */
export const CELL_MAIL_AWAY = `Dein Postfach der Firma wird abgerufen, während du in ${PRODUCT_NAME} im Browser angemeldet bist.`;

/** The login provider did not answer: the next round tries again. */
export class CellMailUnreachable extends Error {
  constructor(options?: ErrorOptions) {
    super(
      'Die Anmeldung der Firma antwortet gerade nicht – es geht beim nächsten Abruf weiter.',
      options,
    );
    this.name = 'CellMailUnreachable';
  }
}

/**
 * The person's mailbox on the cell as their current token says: its address and the token to
 * sign in with. `null`: no mailbox there, no browser sign-in that holds a token, or a token made
 * before the scope came (a later one has it).
 */
export async function cellMailToken(
  deps: AppDeps,
  userId: string,
): Promise<{ address: string; token: string } | null> {
  const box = deps.config.cellMailboxes;
  if (!box) return null;
  let token: string | null;
  try {
    token = await personAccessToken(deps, userId);
  } catch (error) {
    if (error instanceof OidcError) throw new CellMailUnreachable({ cause: error });
    throw error;
  }
  if (!token) return null;
  const address = cellAddressOf(token, box.domain);
  return address ? { address, token } : null;
}

/**
 * Whether the person has a mailbox on the cell, as their current token tells – for Sender's hint
 * that an admin makes one first. `null`: the cell keeps no mailboxes, or no token is at hand
 * (no browser sign-in, the provider away), so nothing can be told.
 */
export async function hasCellMailbox(deps: AppDeps, userId: string): Promise<boolean | null> {
  const box = deps.config.cellMailboxes;
  if (!box) return null;
  const token = await personAccessToken(deps, userId).catch(() => null);
  if (!token) return null;
  try {
    decodeJwtPayload(token);
  } catch {
    return null;
  }
  return cellAddressOf(token, box.domain) !== null;
}

/** The mailbox's address a token opens on the cell's mail server: its scope, audience and name. */
export function cellAddressOf(token: string, domain: string): string | null {
  let claims: Record<string, unknown>;
  try {
    claims = decodeJwtPayload(token);
  } catch {
    return null;
  }
  const scopes = typeof claims['scope'] === 'string' ? claims['scope'].split(' ') : [];
  const audience = claims['aud'];
  const audiences = Array.isArray(audience) ? audience : [audience];
  const username = claims['preferred_username'];
  if (
    !scopes.includes(CELL_MAIL_SCOPE) ||
    !audiences.includes(CELL_MAIL_AUDIENCE) ||
    typeof username !== 'string' ||
    !username ||
    username.includes('@')
  )
    return null;
  return `${username.toLowerCase()}@${domain}`;
}
