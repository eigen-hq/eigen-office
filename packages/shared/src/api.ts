import { z } from 'zod';
import { accentColorSchema, type Viewer } from './model';
import type { MailCheckFailure } from './mail';
import type { MeLimits, MeUser, Workspace } from './workspaces';
import { userBirthdaySchema, userPhoneSchema } from './workspaces';

/**
 * HTTP contract between `apps/web` and `apps/api`.
 * Every route is prefixed with `/api`. Errors always use {@link ApiError}.
 *
 * | Method | Path                                   | Body                       | Response              |
 * |--------|----------------------------------------|----------------------------|-----------------------|
 * | GET    | /me                                    |                            | MeResponse (401 signed out) |
 * | PATCH  | /me                                    | UpdateMeInput              | MeResponse            |
 * | GET    | /auth/providers                        |                            | AuthProviders         |
 * | GET    | /auth/oidc/login?returnTo=             |                            | 302 to the platform's login |
 * | GET    | /auth/oidc/callback                    |                            | 302 back to the web app |
 * | POST   | /auth/oidc/backchannel-logout          | logout_token (form)        | 200                   |
 * | POST   | /auth/logout                           |                            | SignOutResult (ends this browser's session) |
 * | GET    | /workspaces                            |                            | Workspace[]           |
 * | PATCH  | /workspaces/:id                        | updateWorkspaceInputSchema | Workspace (admin+)    |
 * | DELETE | /workspaces/:id                        |                            | 204 (owner)           |
 * | PUT    | /workspaces/:id/logo                   | multipart `file` (PNG/JPEG/WebP) | Workspace (admin) |
 * | DELETE | /workspaces/:id/logo                   |                            | Workspace (admin)     |
 * | PUT    | /workspaces/:id/agent-avatars          | updateAgentAvatarsInputSchema | Workspace (admin)     |
 * | GET    | /workspaces/:id/members                |                            | WorkspaceMember[]     |
 * | PATCH  | /workspaces/:id/members/:userId        | updateMemberInputSchema    | WorkspaceMember       |
 * | DELETE | /workspaces/:id/members/:userId        |                            | 204 (admin+ or self)  |
 *
 * Binary files (slide images, thumbnails, avatars) are served from `/files/*`.
 */

export const API_PREFIX = '/api';

/**
 * The account a page was loaded for (its user id), sent with its requests. A browser holds
 * several accounts and one is in use: switched in another tab, or handed over when a session
 * ended, a page still open would write as the wrong one – the server answers `account_changed`
 * (409) instead, and the page starts over.
 */
export const ACCOUNT_HEADER = 'x-slider-account';

export const ERROR_CODES = [
  'bad_request',
  'not_found',
  'forbidden',
  'unauthorized',
  /** The browser is on another account than the page asking (`ACCOUNT_HEADER`). */
  'account_changed',
  'unsupported_link',
  'source_not_found',
  'source_unreachable',
  'file_too_large',
  /** The cell's malware scanner found something in the file: it is not kept. */
  'malware_found',
  'quota_exceeded',
  'link_revoked',
  'link_expired',
  'rate_limited',
  /** A mail calendar's event changed at its provider meanwhile: the edit is not written over it. */
  'edit_conflict',
  /** The website's contact form is off: no `CONTACT_EMAIL` or no SMTP. */
  'contact_unavailable',
  /** The instance admin blocked the workspace (BER-167): only leaving it still works. */
  'workspace_blocked',
  /** The instance admin blocked the account (BER-167): it can't sign in. */
  'account_blocked',
  /**
   * The OIDC provider runs the accounts (`OIDC_MANAGED`): other logins, sign-up, invitations and
   * deleting or blocking accounts are its business, not Eigen Office's.
   */
  'managed_login',
  /**
   * An edit names another account than the one signed in (signed in anew in another tab before
   * this one heard of it): refused, kept by the editor for its account.
   */
  'account_changed',
  /** The desktop's sign-in code is expired, taken or not for this verifier (BER-201). */
  'invalid_code',
  /** The desktop app could not reach its Slider server, or it refused the sign-in. */
  'cloud_unreachable',
  'cloud_refused',
  /** Cloud: the file changed since the version a computer's change was made on. */
  'cloud_conflict',
  /** An open page's shared document is another than the browser's (made anew): it syncs again. */
  'page_reset',
  /**
   * „Verbindungen“: the address answered as no MCP server, or not at all – the page then offers
   * it as an API or opens an agent that helps.
   */
  'connection_failed',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiError {
  error: {
    code: ErrorCode;
    message: string;
    /** A mailbox not let in: the step where it stopped and what the server said. */
    mailCheck?: MailCheckFailure;
  };
}

export interface MeResponse {
  viewer: Viewer;
  /** Absent only if the account vanished mid-request. */
  user?: MeUser;
  workspaces?: Workspace[];
  /** Whether the platform runs this installation. */
  limits?: MeLimits;
  /** The release the server runs (`OFFICE_VERSION`, e.g. `1.6.3`); `null` from a checkout. */
  version?: string | null;
}

/** Longest name a person can give themselves (`PATCH /me`). */
const USER_NAME_MAX = 80;

/**
 * The viewer's own settings: their accent colour (pins, lines, drawings), the name others see
 * (BER-145: people correct it themselves) and whether Cloud's file names show their ending. Any of
 * them.
 */
export const updateMeInputSchema = z
  .object({
    color: accentColorSchema.optional(),
    name: z.string().trim().min(1, 'Der Name darf nicht leer sein.').max(USER_NAME_MAX).optional(),
    showExtensions: z.boolean().optional(),
    /** Konto › Profil: how the others reach one; `null` or empty clears it. */
    phone: userPhoneSchema.optional(),
    birthday: userBirthdaySchema.optional(),
  })
  .refine(
    (input) =>
      input.color !== undefined ||
      input.name !== undefined ||
      input.showExtensions !== undefined ||
      input.phone !== undefined ||
      input.birthday !== undefined,
    { message: 'Nichts zu ändern.' },
  );
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;

/**
 * The website's contact form (`POST /contact`): mailed to `CONTACT_EMAIL`, a reply goes to
 * `email`. `website` is a field people never see – only bots fill it in.
 */
export const contactMessageInputSchema = z.object({
  name: z.string().trim().max(200).optional(),
  email: z.email('Bitte eine gültige E-Mail-Adresse eingeben.').max(320),
  message: z.string().trim().min(1, 'Bitte eine Nachricht eingeben.').max(5000),
  website: z.string().max(500).optional(),
});
export type ContactMessageInput = z.infer<typeof contactMessageInputSchema>;

/** Recordings stop by themselves after five minutes. */
export const MAX_MEDIA_DURATION_MS = 5 * 60_000;
