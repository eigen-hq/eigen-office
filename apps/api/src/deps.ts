import type Anthropic from '@anthropic-ai/sdk';
import type { BackgroundWork } from './background-work';
import type { OidcClient } from './auth/oidc';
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
import type { FetchLike, LookupAll } from './sources/safe-fetch';

/** How requests to other servers (AI apps' and file connections' providers) reach the network. */
export interface SsoNetwork {
  fetch?: FetchLike;
  lookup?: LookupAll;
}

/** Everything the HTTP layer depends on; injected so tests can build an app in memory. */
export interface AppDeps {
  config: Config;
  db: Database;
  storage: BlobStorage;
  /** Voice and video recordings (BER-116), a store of their own (`MEDIA_DIR`, later R2). */
  media: BlobStorage;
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
  /** The platform's OpenID Connect provider (`OIDC_MANAGED`); `null` under the dev login. */
  oidc: OidcClient | null;
  /** How requests to providers reach the network; the real one when absent (tests inject fakes). */
  ssoNetwork?: SsoNetwork;
  /**
   * How mailboxes' sign-ins (`mail/oauth.ts`: Microsoft, Google) reach the providers' token
   * endpoints; `fetch` when absent (tests inject a fake).
   */
  mailOAuthFetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** How a mail account's calendars are read (`calendar/mail-calendars.ts`); tests inject one. */
  mailCalendars?: (account: MailAccountRow) => CalendarSource | null;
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
