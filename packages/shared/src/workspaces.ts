import { z } from 'zod';
import { cloudAreaColorSchema } from './cloud';
import { accentColorSchema, workspaceRoleSchema } from './model';

/**
 * Accounts, login and workspaces (BER-129). Routes are listed in the contract table in `api.ts`.
 */

// ── Login ───────────────────────────────────────────────────────────────────

/** The platform's login (`OIDC_MANAGED`) – the only one. */
export const loginProviderSchema = z.object({
  id: z.literal('oidc'),
  /** Button text. */
  label: z.string(),
  /** A browser redirect: send the browser to `${loginUrl}?returnTo=<path>`. */
  loginUrl: z.string(),
});
export type LoginProvider = z.infer<typeof loginProviderSchema>;

/** `GET /auth/providers` – what the login page offers: the platform's login, none in dev. */
export const authProvidersSchema = z.object({
  providers: z.array(loginProviderSchema),
  /** Inside the desktop app: one person on this machine, nothing to sign out of. */
  desktop: z.boolean(),
});
export type AuthProviders = z.infer<typeof authProvidersSchema>;

/**
 * `POST /auth/logout`: where the browser goes next – the login
 * provider's sign-out where it runs the accounts (`OIDC_MANAGED`), so its session ends
 * too; `null`: the page's own way on.
 */
export const signOutResultSchema = z.object({ redirectTo: z.string().nullable() });
export type SignOutResult = z.infer<typeof signOutResultSchema>;

/**
 * `?error=` on `/login` after a failed sign-in at the platform: `no_email` (the provider sent no
 * usable address), `denied`, `failed`, and `account_blocked` (the instance admin blocked it).
 */
export const LOGIN_ERRORS = ['no_email', 'denied', 'failed', 'account_blocked'] as const;
export type LoginError = (typeof LOGIN_ERRORS)[number];

// ── Account ─────────────────────────────────────────────────────────────────

/** Longest phone number one gives (Konto › Profil). */
export const USER_PHONE_MAX = 40;
/** A phone number as typed: digits, „+“, spaces, „/“, „-“, „(“ „)“ – `null` or empty clears it. */
export const userPhoneSchema = z
  .string()
  .trim()
  .max(USER_PHONE_MAX)
  .regex(/^[+\d\s/()-]*$/, 'Nur Ziffern, +, Leerzeichen, /, - und Klammern.')
  .refine((value) => value === '' || /\d{3}/.test(value.replace(/\D/g, '')), {
    message: 'Die Nummer ist zu kurz.',
  })
  .nullable();
/** A birthday as `YYYY-MM-DD` (a date field's value), a real day in the past; `null` clears it. */
export const userBirthdaySchema = z
  .union([
    z.literal(''),
    z.iso.date().refine((value) => {
      const year = Number(value.slice(0, 4));
      return year >= 1900 && value <= new Date().toISOString().slice(0, 10);
    }, 'Kein gültiger Geburtstag.'),
  ])
  .nullable();

export const meUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  color: accentColorSchema,
  /** Cloud's file names with their ending (Einstellungen › Dateien › „Dateiendungen zeigen“). */
  showExtensions: z.boolean(),
  /** Konto › Profil: a phone number as typed; `null`: none. */
  phone: z.string().nullable(),
  /** Konto › Profil: `YYYY-MM-DD`; `null`: none. */
  birthday: z.string().nullable(),
});
export type MeUser = z.infer<typeof meUserSchema>;

/**
 * `GET /workspaces/:id/people/:userId`: a person of the workspace as a direct chat's „Profil“
 * shows them – since when they are in it, in which of its areas (only those the caller sees,
 * with what they do there) and how to reach them. Phone and birthday are the person's own
 * (Konto › Profil), the same in each of their workspaces.
 */
export const workspacePersonSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  color: accentColorSchema,
  role: workspaceRoleSchema,
  /** When they joined this workspace. */
  joinedAt: z.iso.datetime(),
  areas: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      color: cloudAreaColorSchema,
      /** What they do there („Leitung Vertrieb“); `null`: nothing said. */
      title: z.string().nullable(),
    }),
  ),
  phone: z.string().nullable(),
  birthday: z.string().nullable(),
});
export type WorkspacePerson = z.infer<typeof workspacePersonSchema>;

/** `GET|PUT /me/picture`: one's own picture (Konto › Profil). */
export interface MePicture {
  /** A link to it (`/files/…`, valid for hours); `null`: the one seeded by the name. */
  url: string | null;
}

/**
 * `GET /people/pictures`: the own pictures of the people and agents one sees, by their id
 * (`/files/…` links).
 */
export type PeoplePictures = Record<string, string>;

// ── Usage ───────────────────────────────────────────────────────────────────

/**
 * What a workspace holds: its members, its decks (archived ones included) and every file kept for
 * it – Cloud's, attachments, mails', fonts, the decks' (BER-151). Plain numbers, nothing limits
 * them.
 */
export const workspaceUsageSchema = z.object({
  members: z.number().int(),
  decks: z.number().int(),
  storageBytes: z.number().int(),
});
export type WorkspaceUsage = z.infer<typeof workspaceUsageSchema>;

/** Bytes per kind of file a workspace stores (BER-151), as the instance admin sees them. */
export const storageBreakdownSchema = z.object({
  /** Images drawn in comments. */
  images: z.number().int().nonnegative(),
  videos: z.number().int().nonnegative(),
  /** Voice comments. */
  audio: z.number().int().nonnegative(),
  /** The PowerPoint files of every version. */
  originals: z.number().int().nonnegative(),
  /** Slide images and thumbnails. */
  slideImages: z.number().int().nonnegative(),
  other: z.number().int().nonnegative(),
  /** Cloud: the workspace's own files, every stored version of them. */
  files: z.number().int().nonnegative().default(0),
});
export type StorageBreakdown = z.infer<typeof storageBreakdownSchema>;

/**
 * Only the type of the unused `workspaces.downgrade_reason` column (the paid plan went on
 * 2026-12-15; the column stays so no migration is needed).
 */
export type DowngradeReason = 'payment_failed' | 'owner_changed' | 'canceled';

/** `GET /me` → `limits`. */
export const meLimitsSchema = z.object({
  /**
   * Run by eigen-platform (`EIGEN_PLATFORM`): the cell gives accounts, keys and legal texts, so the
   * office shows no settings for them – one company workspace, no instance setup, no imprint of
   * its own. Sent only then.
   */
  platform: z.boolean().optional(),
});
export type MeLimits = z.infer<typeof meLimitsSchema>;

// ── Workspaces ──────────────────────────────────────────────────────────────

/**
 * The pictures a workspace's agents get, each seeded by the agent's id and drawn in the browser
 * from a bundled style (no service is asked): `flowers` – „Glaze Flowers“, Slider's own (CC0);
 * `cameo` – DiceBear's „Cameo“ (CC0). A value stored that is offered no more reads as the first.
 */
export const AGENT_AVATAR_STYLES = ['flowers', 'cameo'] as const;
export const agentAvatarStyleSchema = z.enum(AGENT_AVATAR_STYLES);
export type AgentAvatarStyle = z.infer<typeof agentAvatarStyleSchema>;
export const DEFAULT_AGENT_AVATARS: AgentAvatarStyle = 'flowers';
/** A stored style, or the default one for a value offered no more. */
export const agentAvatarsOf = (value: string | null | undefined): AgentAvatarStyle =>
  agentAvatarStyleSchema.safeParse(value).data ?? DEFAULT_AGENT_AVATARS;
/** `PUT /workspaces/:id/agent-avatars` (admins). */
export const updateAgentAvatarsInputSchema = z.object({ style: agentAvatarStyleSchema });

/** A workspace – "Workspace" in the UI too (BER-130). */
export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Uploaded logo; `null` shows the monogram. Only admins change it. */
  logoUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** The caller's role. */
  role: workspaceRoleSchema,
  usage: workspaceUsageSchema,
  /**
   * Blocked by the instance admin (BER-167): listed so its members know, but it opens nowhere –
   * only leaving works.
   */
  blocked: z.boolean(),
  /** How its agents look everywhere they are drawn – its admins pick. */
  agentAvatars: agentAvatarStyleSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceNameSchema = z.string().trim().min(1).max(80);
export const updateWorkspaceInputSchema = z.object({ name: workspaceNameSchema });

/**
 * Mail providers anyone can get an address at: their domains never stand for a company – no firm's
 * logo, no company name guessed from them. Only the most common ones – enough for the web app; the
 * API checks against a maintained list of all of them (`isCompanyMailDomain`).
 */
export const FREEMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.de',
  'outlook.at',
  'outlook.fr',
  'hotmail.com',
  'hotmail.de',
  'hotmail.co.uk',
  'hotmail.fr',
  'live.com',
  'live.de',
  'live.co.uk',
  'msn.com',
  'yahoo.com',
  'yahoo.de',
  'yahoo.co.uk',
  'yahoo.fr',
  'ymail.com',
  'mail.com',
  'mail.de',
  'qq.com',
  '163.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'aol.de',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'gmx.de',
  'gmx.net',
  'gmx.at',
  'gmx.ch',
  'gmx.com',
  'web.de',
  't-online.de',
  'freenet.de',
  'posteo.de',
  'posteo.net',
  'mailbox.org',
  'arcor.de',
  'online.de',
  'email.de',
  'vodafone.de',
  'yandex.com',
  'mail.ru',
  'zoho.com',
  'tutanota.com',
  'tuta.io',
  'fastmail.com',
]);

/** The lower-case domain of an address (`name@Firma.de` → `firma.de`). */
export const emailDomain = (email: string) =>
  email
    .slice(email.lastIndexOf('@') + 1)
    .trim()
    .toLowerCase();

/** A domain that may stand for a company: not a mail provider's. */
export const isCompanyDomain = (domain: string) =>
  domain.includes('.') && !FREEMAIL_DOMAINS.has(domain);

/** `PUT /workspaces/:id/logo` (multipart, field `file`): PNG, JPEG or WebP up to this size. */
export const WORKSPACE_LOGO_MAX_BYTES = 1024 * 1024;
export const WORKSPACE_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const workspaceMemberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  color: accentColorSchema,
  role: workspaceRoleSchema,
  joinedAt: z.iso.datetime(),
});
export type WorkspaceMember = z.infer<typeof workspaceMemberSchema>;

export const updateMemberInputSchema = z.object({ role: workspaceRoleSchema });

/**
 * An open tab posts `POST /workspaces/:id/presence` this often while visible; it answers with
 * the other members online right now (the header's avatars).
 */
export const WORKSPACE_PRESENCE_POLL_MS = 20_000;
