import { z } from 'zod';

/*
 * What an account keeps of how it left things – the same on each of its devices
 * (`GET/PUT /me/kept/:key`, table `user_kept`). Only the keys below.
 */

/** The calendars one hid in a workspace's calendar (`useHiddenCalendars`). */
export const keptHiddenCalendarsKey = (workspaceId: string) => `hidden-calendars:${workspaceId}`;
export const MAX_KEPT_HIDDEN_CALENDARS = 500;

/**
 * The places at the top of a side bar („Post“, „Entwürfe“ …) in one's order, each shown or not
 * (right click › „Anpassen“). None kept: the app's own.
 */
export const KEPT_SIDE_BAR_PLACES = 'side-bar-places:cloud';
export const MAX_KEPT_SIDE_BAR_PLACES = 30;

/**
 * „Schnellwechsel“ (the user, 2026-12-25): up to three profiles of the side bar, each with its own
 * places – a press on the app's name goes on to the next. The first is always there, its places are
 * `KEPT_SIDE_BAR_PLACES`; here is what it is called and the ones made beside it.
 */
export const KEPT_SIDE_BAR_PROFILES = 'side-bar-profiles:cloud';
export const MAX_SIDE_BAR_PROFILES = 3;
export const MAX_SIDE_BAR_PROFILE_NAME = 40;

/**
 * The other installations one goes to from the account menu („Installationen“), as their address
 * (an origin) – kept on each installation for whoever is signed in there; one gone to from here
 * adds this one there (`?von-installation=`). Only https, or this machine.
 */
export const KEPT_INSTALLATIONS = 'installations';
export const MAX_KEPT_INSTALLATIONS = 20;

/** An installation's address as an origin – https, or http on this machine; `null`: none. */
export function installationOrigin(text: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    return null;
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
  if (url.username || url.password) return null;
  return url.origin;
}

/**
 * The label one gave a sender in Post (a row's menu › „Label“): the sender's keyed hash
 * (`emailHash`, no address kept) → the label, the latest last. Written by the server only
 * (`PUT /mail/threads/:id/label`); it beats what the rules say, for every mail of that sender.
 */
export const KEPT_MAIL_SENDER_LABELS = 'mail-sender-labels';
export const MAX_KEPT_MAIL_SENDER_LABELS = 2000;

/**
 * What one is told of („Einstellungen“ › „Benachrichtigungen“, the user, 2026-12-27): only what one
 * turned, the rest is `NOTIFY_DEFAULTS`. Whether a device tells at all is the device's own switch;
 * the count on the app's icon has everything either way.
 */
export const KEPT_NOTIFY_ABOUT = 'notify-about';

const NOTIFY_DEFAULTS = {
  /** Written to oneself or in a group. */
  messages: true,
  /** Named anywhere, also in a muted conversation. */
  mentions: true,
  calls: true,
  mails: true,
  /** Mails labelled „News“ or „Werbung“ – only beside `mails`. */
  newsletters: false,
  /** A to-do newly in one's „Eingang“. */
  todos: true,
};
export type NotifyAbout = typeof NOTIFY_DEFAULTS;
export type KeptNotifyAbout = z.infer<typeof keptNotifyAboutSchema>;

const on = z.boolean().optional();
export const keptNotifyAboutSchema = z.object({
  messages: on,
  mentions: on,
  calls: on,
  mails: on,
  newsletters: on,
  todos: on,
});

/** What one is told of, from what the account keeps (`null`, or no longer readable: the defaults). */
export function notifyAbout(kept: unknown): NotifyAbout {
  const read = keptNotifyAboutSchema.safeParse(kept);
  return { ...NOTIFY_DEFAULTS, ...(read.success ? read.data : {}) };
}

/**
 * Whether a message in a chat rings: `mine` – to oneself or in a group, not muted – as a message,
 * `named` as a mention. One rule for the page and for Web Push.
 */
export const messageRings = (about: NotifyAbout, mine: boolean, named: boolean): boolean =>
  (about.messages && mine) || (about.mentions && named);

/** Keys one account keeps at most – one per workspace's calendar, so a loop of made-up ones stops. */
export const MAX_KEPT_KEYS = 100;

const keptId = z.string().min(1).max(100);

export const keptMailSenderLabelsSchema = z
  .record(z.string().regex(/^[\w-]{20,64}$/), z.string().regex(/^[a-z]{2,20}$/))
  .refine((labels) => Object.keys(labels).length <= MAX_KEPT_MAIL_SENDER_LABELS);

export const keptHiddenCalendarsSchema = z.array(keptId).max(MAX_KEPT_HIDDEN_CALENDARS);

export const keptSideBarPlacesSchema = z
  .array(z.object({ id: z.string().min(1).max(40), shown: z.boolean() }))
  .max(MAX_KEPT_SIDE_BAR_PLACES);
export type KeptSideBarPlaces = z.infer<typeof keptSideBarPlacesSchema>;

const sideBarProfileName = z.string().trim().min(1).max(MAX_SIDE_BAR_PROFILE_NAME);

export const keptSideBarProfilesSchema = z.object({
  /** What the first one is called, once named. */
  first: sideBarProfileName.optional(),
  more: z
    .array(z.object({ id: keptId, name: sideBarProfileName, places: keptSideBarPlacesSchema }))
    .max(MAX_SIDE_BAR_PROFILES - 1),
});
export type KeptSideBarProfiles = z.infer<typeof keptSideBarProfilesSchema>;

export const keptInstallationsSchema = z
  .array(
    z
      .string()
      .max(200)
      .refine((origin) => installationOrigin(origin) === origin),
  )
  .max(MAX_KEPT_INSTALLATIONS);

/** The value a key may hold; `null`: no such key. */
export function keptSchema(key: string): z.ZodType | null {
  if (key === KEPT_MAIL_SENDER_LABELS) return keptMailSenderLabelsSchema;
  if (/^hidden-calendars:[\w-]{1,64}$/.test(key)) return keptHiddenCalendarsSchema;
  if (key === KEPT_SIDE_BAR_PLACES) return keptSideBarPlacesSchema;
  if (key === KEPT_SIDE_BAR_PROFILES) return keptSideBarProfilesSchema;
  if (key === KEPT_INSTALLATIONS) return keptInstallationsSchema;
  if (key === KEPT_NOTIFY_ABOUT) return keptNotifyAboutSchema;
  return null;
}

/** `GET /me/kept/:key`: what is kept – `null` until something was. */
export interface KeptResponse {
  value: unknown;
}
