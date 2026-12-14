import { z } from 'zod';

/*
 * What an account keeps of how it left things – the same on each of its devices, the phone beside
 * the computer among them (`GET/PUT /me/kept/:key`, table `user_kept`). Only the keys below.
 */

/** The agent asked beside each mail (`MailAside`): thread id → agent id, the latest last. */
export const KEPT_MAIL_AGENTS = 'mail-agents';
export const MAX_KEPT_MAIL_AGENTS = 200;

/** The calendars one hid in a workspace's calendar (`useHiddenCalendars`). */
export const keptHiddenCalendarsKey = (workspaceId: string) => `hidden-calendars:${workspaceId}`;
export const MAX_KEPT_HIDDEN_CALENDARS = 500;

/**
 * The places at the top of a side bar („Post“, „Entwürfe“ …) in one's order, each shown or not
 * (right click › „Anpassen“): Sender's and Cloud's, each its own. None kept: the app's own.
 */
export type SideBarApp = 'sender' | 'cloud';
export const keptSideBarPlacesKey = (app: SideBarApp) => `side-bar-places:${app}`;
export const MAX_KEPT_SIDE_BAR_PLACES = 30;

/**
 * The order of an area's views in its title („Dateien“, „Chat“, „Aufgaben“ …), the same in every
 * area: a view dragged, or right click › „Nach links“ (the user, 2026-12-15). None kept: the app's.
 */
export const KEPT_AREA_VIEWS = 'area-views';
export const MAX_KEPT_VIEWS = 20;

/** Keys one account keeps at most – one per workspace's calendar, so a loop of made-up ones stops. */
export const MAX_KEPT_KEYS = 100;

const keptId = z.string().min(1).max(100);

export const keptMailAgentsSchema = z
  .record(keptId, keptId)
  .refine((agents) => Object.keys(agents).length <= MAX_KEPT_MAIL_AGENTS);

export const keptHiddenCalendarsSchema = z.array(keptId).max(MAX_KEPT_HIDDEN_CALENDARS);

export const keptSideBarPlacesSchema = z
  .array(z.object({ id: z.string().min(1).max(40), shown: z.boolean() }))
  .max(MAX_KEPT_SIDE_BAR_PLACES);
export type KeptSideBarPlaces = z.infer<typeof keptSideBarPlacesSchema>;

export const keptViewOrderSchema = z.array(z.string().min(1).max(40)).max(MAX_KEPT_VIEWS);

/** The value a key may hold; `null`: no such key. */
export function keptSchema(key: string): z.ZodType | null {
  if (key === KEPT_MAIL_AGENTS) return keptMailAgentsSchema;
  if (/^hidden-calendars:[\w-]{1,64}$/.test(key)) return keptHiddenCalendarsSchema;
  if (key === keptSideBarPlacesKey('sender') || key === keptSideBarPlacesKey('cloud'))
    return keptSideBarPlacesSchema;
  if (key === KEPT_AREA_VIEWS) return keptViewOrderSchema;
  return null;
}

/** `GET /me/kept/:key`: what is kept – `null` until something was. */
export interface KeptResponse {
  value: unknown;
}
