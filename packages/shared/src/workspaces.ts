import { z } from 'zod';
import { cloudAreaColorSchema } from './cloud';
import { companionModeSchema } from './companion';
import { accentColorSchema, MAX_AI_NAME_LENGTH, workspaceRoleSchema } from './model';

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
  kind: z.literal('redirect'),
  loginUrl: z.string(),
});
export type LoginProvider = z.infer<typeof loginProviderSchema>;

/** `GET /auth/providers` – what the login page offers: the platform's login, none in dev. */
export const authProvidersSchema = z.object({
  providers: z.array(loginProviderSchema),
  /** Development only: requests without a session act as the dev owner, no login needed. */
  devLogin: z.boolean(),
  /** Inside the desktop app: one person on this machine, nothing to sign out of. */
  desktop: z.boolean(),
  /**
   * The OIDC provider runs the accounts (`OIDC_MANAGED`, a platform hosting Eigen Office): its
   * login is the only way in, so the login page goes there at once – not after a sign-out or an
   * error, which it shows with the one button. Account and sign-up texts don't apply.
   */
  managed: z.boolean(),
});
export type AuthProviders = z.infer<typeof authProvidersSchema>;

/**
 * `POST /auth/logout`: where the browser goes next – the login
 * provider's sign-out where it runs the accounts (`AuthProviders.managed`), so its session ends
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
  isInstanceAdmin: z.boolean(),
  /** Cloud's file names with their ending (Einstellungen › Dateien › „Dateiendungen zeigen“). */
  showExtensions: z.boolean(),
  /** The phone beside the computer (Einstellungen › „Begleiter“). */
  companion: companionModeSchema,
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
  /** „Profibild mit KI“ is there: a workspace's image model goes after a photo. */
  ai: boolean;
}

/**
 * `GET /people/pictures`: the own pictures of the people and agents one sees, by their id
 * (`/files/…` links).
 */
export type PeoplePictures = Record<string, string>;

// ── Usage ───────────────────────────────────────────────────────────────────

/**
 * What a workspace holds: its members, its decks (archived ones included) and every file of its
 * reviews – originals, slide images, recordings (BER-151). Plain numbers, nothing limits them.
 */
export const workspaceUsageSchema = z.object({
  members: z.number().int(),
  decks: z.number().int(),
  storageBytes: z.number().int(),
});
export type WorkspaceUsage = z.infer<typeof workspaceUsageSchema>;

/** Bytes per kind of file a workspace stores (BER-151) – the "Nutzung" page's bar. */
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

/** `GET /workspaces/:id/usage` (members) – the "Nutzung" page of one workspace. */
export const workspaceUsageDetailsSchema = z.object({
  workspaceId: z.string(),
  usage: workspaceUsageSchema,
  storage: storageBreakdownSchema,
});
export type WorkspaceUsageDetails = z.infer<typeof workspaceUsageDetailsSchema>;

/** `GET /me` → `limits`. */
export const meLimitsSchema = z.object({
  /**
   * The company workspace everyone lands in (the platform's login, or the dev owner's under the
   * dev login); `null` until noted. The provider decides its members – nobody leaves it, is
   * removed from it or deletes it.
   */
  companyWorkspace: z.string().nullable(),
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
export type UpdateAgentAvatarsInput = z.infer<typeof updateAgentAvatarsInputSchema>;

/** A workspace – "Workspace" in the UI too (BER-130). */
export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  /** Uploaded logo; `null` shows the monogram. Only admins change it. */
  logoUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** The caller's role. */
  role: workspaceRoleSchema,
  memberCount: z.number().int(),
  usage: workspaceUsageSchema,
  /**
   * Company workspace (BER-148): everyone with a verified address at this domain finds it and
   * may join as member. `null`: private – only invitations lead in.
   */
  joinDomain: z.string().nullable(),
  /**
   * Founded automatically at sign-up and nobody said yet whether it is private or the company's:
   * its admins are asked once.
   */
  audiencePending: z.boolean(),
  /**
   * Blocked by the instance admin (BER-167): listed so its members know, but it opens nowhere –
   * only leaving works.
   */
  blocked: z.boolean(),
  /** What the workspace calls its AI („KI“ until an admin names it). */
  aiName: z.string().optional(),
  /** How its agents look everywhere they are drawn – its admins pick. */
  agentAvatars: agentAvatarStyleSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

/**
 * `GET /workspaces/:id/ai` – what the workspace calls its AI and whether an agent writes along in
 * its calls. Keys and models are the platform's: nothing of them here.
 */
export const workspaceAiSchema = z.object({
  /** `KI` until its admins name it. */
  aiName: z.string(),
  /** An agent writes along in calls and sends notes afterwards – on unless its admins turned it off. */
  callNotes: z.boolean(),
  /** Whether spoken words become text here (speech to text or live words) – without, no call notes. */
  hearsCalls: z.boolean(),
});
export type WorkspaceAi = z.infer<typeof workspaceAiSchema>;

/**
 * `PATCH /workspaces/:id/ai` (admins) – the AI's name (empty gives it back its default) and whether
 * an agent writes along in calls; what is left out stays.
 */
export const updateWorkspaceAiInputSchema = z.object({
  name: z
    .string()
    .trim()
    .max(MAX_AI_NAME_LENGTH, `Höchstens ${MAX_AI_NAME_LENGTH} Zeichen.`)
    .optional(),
  callNotes: z.boolean().optional(),
});
export type UpdateWorkspaceAiInput = z.infer<typeof updateWorkspaceAiInputSchema>;

export const workspaceNameSchema = z.string().trim().min(1).max(80);
export const updateWorkspaceInputSchema = z.object({ name: workspaceNameSchema });
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceInputSchema>;

/**
 * Mail providers anyone can get an address at: their domains never stand for a company, so
 * nobody can open a workspace to them (BER-148). Only the most common ones – enough for the
 * web app's hints; the API checks against a maintained list of all of them (`isCompanyMailDomain`).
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

/** A domain a workspace can be opened to: not a mail provider's. */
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
  /** Founded the workspace – can't be given or taken, only shown. */
  isCreator: z.boolean(),
  joinedAt: z.iso.datetime(),
});
export type WorkspaceMember = z.infer<typeof workspaceMemberSchema>;

export const updateMemberInputSchema = z.object({ role: workspaceRoleSchema });
export type UpdateMemberInput = z.infer<typeof updateMemberInputSchema>;

/**
 * An open tab posts `POST /workspaces/:id/presence` this often while visible; it answers with
 * the other members online right now (the header's avatars).
 */
export const WORKSPACE_PRESENCE_POLL_MS = 20_000;
