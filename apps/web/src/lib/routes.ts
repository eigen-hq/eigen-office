import { loginPath } from './return-to';

/**
 * Cloud's pages are Sender's too (the user, 2026-12-16: „eine und dieselbe App“): the same pages
 * under `/nachrichten`, Sender's defaults on them. A link made while one is in Sender stays in
 * Sender, one made in Cloud in Cloud – by the page one is on. To go to the other app on purpose:
 * `cloudApp`, `messages`.
 */
const SENDER_PLACE = 'nachrichten';
/** Whether an address is one of Sender's (Cloud's pages under `/nachrichten`). */
export const isSenderPath = (pathname: string) => /^\/w\/[^/]+\/nachrichten(\/|$)/.test(pathname);
// The Sender desktop app is Sender on every page – those between the apps too (settings, account):
// a link to Cloud there would open in the browser.
const inSender = () =>
  typeof window !== 'undefined' &&
  (isSenderPath(window.location.pathname) || Boolean(window.senderDesktop));
const place = (workspaceId: string) => `/w/${workspaceId}/${inSender() ? SENDER_PLACE : 'dateien'}`;

/** Typed URL builders – the only place that knows the URL structure. */
export const routes = {
  /** `/`: Cloud of the workspace last open. */
  home: () => '/',
  workspace: (workspaceId: string) => `/w/${workspaceId}`,
  workspaceSettings: (workspaceId: string) => `/w/${workspaceId}/einstellungen`,
  login: (returnTo?: string | null) => loginPath(returnTo),
  /** "Konto & Anmeldung": who one is, how one signs in, linked accounts, one's data. */
  account: () => '/konto',
  /** "Einstellungen": your colour and the like – kept apart from the account. */
  preferences: () => '/einstellungen',
  /** Its group „Kalender“: the calendars, all but the mailboxes'. */
  calendarPreferences: () => '/einstellungen#kalender',
  /** Ask for a copy or deletion of one's data without login (BER-146). */
  /** Cloud – the workspace's files; its start is „Aktuell“. */
  cloud: place,
  /** Cloud itself, from wherever one is (the app menu, „In Cloud öffnen“). */
  cloudApp: (workspaceId: string) => `/w/${workspaceId}/dateien`,
  /** Cloud's „Gemeinschaft“, from wherever one is: where the app menu opens Cloud. */
  cloudAppAreas: (workspaceId: string) => `/w/${workspaceId}/dateien/bereiche`,
  /** A page's address in Cloud, made where one is – Sender's turned into Cloud's („In Cloud öffnen“). */
  inCloud: (path: string) => path.replace(/^\/w\/([^/]+)\/nachrichten(?=\/|\?|$)/, '/w/$1/dateien'),
  /**
   * „Dateien“: tabs as the title, as „Agenten“ and „Aufgaben“ – all one reaches, one's own, the
   * workspace's, each area's (`?von=`).
   */
  cloudFiles: (workspaceId: string) => `${place(workspaceId)}/meine`,
  /** One's own files („Mein Bereich“): „Dateien“'s tab „Meine“. */
  cloudOwn: (workspaceId: string) => `${place(workspaceId)}/meine?von=meine`,
  /** An area: its Startseite – in Sender its chat, the first there (the user, 2026-12-16). */
  cloudArea: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}${inSender() ? '/chat' : ''}`,
  /**
   * An area's files: the view beside its Startseite – in Sender only those sent in its chat, who
   * sent what when (the chat's „Dateien“, `?ansicht=dateien`).
   */
  cloudAreaFiles: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}/${inSender() ? 'chat?ansicht=dateien' : 'dateien'}`,
  /** A page (a Markdown file), read and written in Cloud. */
  cloudPage: (workspaceId: string, pageId: string) => `${place(workspaceId)}/seite/${pageId}`,
  /** „Notizen“: one's own pages, in „Mein Bereich“'s folder „Notizen“. */
  cloudNotes: (workspaceId: string) => `${place(workspaceId)}/notizen`,
  /** A note open, the notes beside it to go from one to the next. */
  cloudNote: (workspaceId: string, pageId: string) => `${place(workspaceId)}/notizen/${pageId}`,
  /** An area's agents: the view beside its files – Sender's areas have none, its „Agenten“ the tab. */
  cloudAreaAgents: (workspaceId: string, areaId: string) =>
    inSender()
      ? `${place(workspaceId)}/agenten?von=${areaId}`
      : `${place(workspaceId)}/bereich/${areaId}/agenten`,
  /** An area's chat: its own channel, or another of its channels. */
  cloudAreaChat: (workspaceId: string, areaId: string, channelId?: string) =>
    `${place(workspaceId)}/bereich/${areaId}/chat${channelId ? `/${channelId}` : ''}`,
  /** A group or direct conversation, in Cloud. */
  cloudChat: (workspaceId: string, channelId: string) => `${place(workspaceId)}/chat/${channelId}`,
  /** Where a conversation opens: an area's channels are its „Chat“, people and groups their own. */
  cloudChatOf: (
    workspaceId: string,
    channel: { id: string; kind: string; areaId?: string | null },
  ) =>
    channel.areaId
      ? routes.cloudAreaChat(
          workspaceId,
          channel.areaId,
          channel.kind === 'area' ? undefined : channel.id,
        )
      : routes.cloudChat(workspaceId, channel.id),
  /** A folder, wherever it lies. */
  cloudFolder: (workspaceId: string, folderId: string) =>
    `${place(workspaceId)}/ordner/${folderId}`,
  /** A file by itself, from elsewhere (an agent's desk): its details over the files' start. */
  cloudFile: (workspaceId: string, nodeId: string) =>
    `${place(workspaceId)}?${CLOUD_FILE_PARAM}=${encodeURIComponent(nodeId)}`,
  /** „Papierkorb“: a tab of „Dateien“. */
  cloudTrash: (workspaceId: string) => `${place(workspaceId)}/meine?${CLOUD_LIST_PARAM}=papierkorb`,
  /** „Entwürfe“: what was written in any conversation and not sent. */
  cloudDrafts: (workspaceId: string) => `${place(workspaceId)}/entwuerfe`,
  cloudTodos: (workspaceId: string) => `${place(workspaceId)}/aufgaben`,
  /** „Kalender“: the month with the to-dos due; a day given, its month with that day marked. */
  cloudCalendar: (workspaceId: string, day?: string, view?: string) => {
    const query = new URLSearchParams();
    if (day) query.set(CLOUD_DAY_PARAM, day);
    if (view) query.set(CLOUD_VIEW_PARAM, view);
    return `${place(workspaceId)}/kalender${query.size ? `?${query}` : ''}`;
  },
  /** An area's to-dos: the view beside its files – Sender's areas have none, its „Aufgaben“ the tab. */
  cloudAreaTodos: (workspaceId: string, areaId: string) =>
    inSender()
      ? `${place(workspaceId)}/aufgaben?von=${areaId}`
      : `${place(workspaceId)}/bereich/${areaId}/aufgaben`,
  /** „Post“: one's mail conversations, one of them, one's mailboxes – as in Sender. */
  cloudMail: (workspaceId: string) => `${place(workspaceId)}/mail`,
  cloudMailThread: (workspaceId: string, threadId: string) =>
    `${place(workspaceId)}/mail/${threadId}`,
  /** „Postfächer“ in Post's „Einstellungen“ – one of them open beside the list (`?offen=`). */
  cloudMailAccounts: (workspaceId: string, accountId?: string) =>
    `${place(workspaceId)}/mail/postfaecher${accountId ? `?offen=${encodeURIComponent(accountId)}` : ''}`,
  /** „Neues Postfach“: the form alone, a page of its own (agent beside it). */
  cloudNewMailbox: (workspaceId: string) => `${place(workspaceId)}/mail/postfaecher/neu`,
  /** „Agenten“: the orders the AI works on in the server, and one of them. */
  cloudAgents: (workspaceId: string) => `${place(workspaceId)}/agenten`,
  /** An agent – open at its first chat, or at one of its orders (`?auftrag=`). */
  cloudAgent: (workspaceId: string, agentId: string, orderId?: string | null) =>
    `${place(workspaceId)}/agenten/${agentId}${orderId ? `?${CLOUD_ORDER_PARAM}=${orderId}` : ''}`,
  /** A call with the agent, over: what was said, and the notes after it. */
  cloudAgentCall: (workspaceId: string, agentId: string, callId: string) =>
    `${place(workspaceId)}/agenten/${agentId}/anruf/${callId}`,
  cloudContacts: (workspaceId: string) => `${place(workspaceId)}/kontakte`,
  /** Every area with its people. */
  cloudAreas: (workspaceId: string) => `${place(workspaceId)}/bereiche`,
  /** Sender – where the installed app starts: on to the messages of the workspace last open. */
  senderStart: () => '/sender',
  /** Sender: Cloud's pages under `/nachrichten`, Sender's defaults on them (`SENDER_PLACE`). */
  messages: (workspaceId: string) => `/w/${workspaceId}/nachrichten`,
  /** What a link shows to someone outside. */
  cloudLink: (token: string) => `/s/${token}`,
};

/** `?datei=<id>` on any page of Cloud opens that file over it. */
export const CLOUD_FILE_PARAM = 'datei';
/** The open tab of „Dateien“ (`FILE_LISTS`). */
export const CLOUD_LIST_PARAM = 'liste';
/** `?aufgabe=<id>` on any page of Cloud opens that to-do in the side panel beside it. */
export const CLOUD_TODO_PARAM = 'aufgabe';
/** The order open on an agent's page: its chat (`?auftrag=`). */
export const CLOUD_ORDER_PARAM = 'auftrag';
/**
 * „Kalender“: the day it shows (`?tag=YYYY-MM-DD`, else today), how (`?ansicht=tag|woche|monat|
 * jahr|agenda`, else as last), an event beside it (`?termin=<id>`, `neu` for a new one).
 */
export const CLOUD_DAY_PARAM = 'tag';
export const CLOUD_VIEW_PARAM = 'ansicht';
export const CLOUD_EVENT_PARAM = 'termin';
/** `?anruf=<id>` on any page of Cloud: a call over in the side panel beside it (`CallPanel`). */
export const CLOUD_CALL_PARAM = 'anruf';
/**
 * `?profil=person:<userId>` or `?profil=agent:<agentId>`: a person's or an agent's profile in the
 * side panel beside the page (`ProfilePanel`) – their picture large, the details under it.
 */
export const CLOUD_PROFILE_PARAM = 'profil';
/**
 * `?thread=<message>` beside a conversation: the thread under one of its messages
 * (`ThreadPanel`) – with its conversation alone, not taken along to another page.
 */
export const CLOUD_THREAD_PARAM = 'thread';
/** The panels beside a page that stand in the address, one at a time. */
export const SIDE_PANEL_PARAMS = [
  CLOUD_TODO_PARAM,
  CLOUD_FILE_PARAM,
  CLOUD_EVENT_PARAM,
  CLOUD_CALL_PARAM,
  CLOUD_PROFILE_PARAM,
  CLOUD_THREAD_PARAM,
] as const;

/** The current location as a `returnTo` value. */
export const currentPath = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;
