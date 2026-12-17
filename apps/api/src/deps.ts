import type Anthropic from '@anthropic-ai/sdk';
import type { BackgroundWork } from './background-work';
import type { MicrosoftLogin } from './auth/microsoft';
import type { OidcClient } from './auth/oidc';
import type { WebAuthn } from './auth/passkeys';
import type { SsoNetwork } from './auth/workspace-sso';
import type { Clock } from './clock';
import type { Config } from './config';
import type { Database } from './db/client';
import type { Logger } from './logger';
import type { Mailer } from './mail/mailer';
import type { WorkspacePresence } from './realtime/workspace-presence';
import type { DocumentLive } from './services/documents';
import type { StockPhotoSource } from './services/stock-photos';
import type { BlobStorage } from './storage/blob-storage';
import type { DkimDns } from './mail/dkim';
import type { MailServers } from './mail/servers';
import type { SenderLogoNetwork } from './services/mail-logos';
import type { MailAccountRow } from './db/schema';
import type { CalendarSource } from './services/calendar/remote';

/** Everything the HTTP layer depends on; injected so tests can build an app in memory. */
export interface AppDeps {
  config: Config;
  db: Database;
  storage: BlobStorage;
  /** Voice and video recordings (BER-116), a store of their own (`MEDIA_DIR`, later R2). */
  media: BlobStorage;
  /** "Weiter mit Microsoft" (BER-129). */
  microsoft: MicrosoftLogin;
  clock: Clock;
  log: Logger;
  /** Who has a page open; `createApp` makes one when absent. */
  documentLive?: DocumentLive;
  /** Who of a workspace is online (the header's avatars); `createApp` makes one when absent. */
  presence?: WorkspacePresence;
  /**
   * Work after the answer (pictures deleted, a call kept), kept count of so whoever ends the
   * server waits for it: the server before it closes the database, tests before removing their
   * files. Absent → it runs untracked.
   */
  background?: BackgroundWork;
  /** Generic OpenID Connect login (BER-129); `null` when OIDC_ISSUER is not set. */
  oidc: OidcClient | null;
  /** "Weiter mit Google" – the OIDC client against accounts.google.com; `null` without GOOGLE_*. */
  google: OidcClient | null;
  /**
   * How workspaces' company logins (BER-162) reach their providers and DNS; real network
   * when absent (tests inject fakes).
   */
  ssoNetwork?: SsoNetwork;
  /**
   * How mailboxes' sign-ins (`mail/oauth.ts`: Microsoft, Google) reach the providers' token
   * endpoints; `fetch` when absent (tests inject a fake).
   */
  mailOAuthFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** How a mail account's calendars are read (`calendar/mail-calendars.ts`); tests inject one. */
  mailCalendars?: (account: MailAccountRow) => CalendarSource | null;
  /** Passkey ceremonies; defaults to `@simplewebauthn/server` (tests inject fakes). */
  webauthn?: WebAuthn;
  /** Makes the Anthropic client for a workspace's key (BER-183); tests inject a fake. */
  anthropic?: (apiKey: string) => Anthropic;
  /**
   * How the integrations' services are reached – the OpenAI-compatible AI services
   * (`ai-providers`) and the photo services of stored keys; `fetch` when absent.
   */
  aiFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** How the desktop app reaches its Slider server (BER-201); `fetch` when absent. */
  cloudFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Unsplash; absent → the real one with `config.unsplash` (tests inject a fake). */
  stockPhotos?: StockPhotoSource;
  /** IMAP/SMTP of the mailboxes; absent → the real servers (tests inject a fake). */
  mailServers?: MailServers;
  /** DNS TXT for the mails' DKIM keys; absent → the real DNS (tests inject their records). */
  mailDns?: DkimDns;
  /** DNS and the web for the firms' logos beside their mails; absent → the real ones (tests: fakes). */
  senderLogos?: SenderLogoNetwork;
  /** The web for the cards of links in messages; absent → the real one (tests: fakes). */
  linkPreviews?: Pick<SenderLogoNetwork, 'fetch' | 'lookup'>;
  /** Invitation mails; without SMTP a `DevMailer` in development, else a `NullMailer`. */
  mailer: Mailer;
  /**
   * The `users.id` of the dev owner (see {@link Config.devOwner}) – only with `auth.devLogin`,
   * else `null`.
   */
  ownerId: string | null;
}
