import { loginPath } from './return-to';

const place = (workspaceId: string) => `/w/${workspaceId}/dateien`;

/** Typed URL builders – the only place that knows the URL structure. */
export const routes = {
  /** `/`: Cloud of the workspace last open. */
  home: () => '/',
  login: (returnTo?: string | null) => loginPath(returnTo),
  /** Cloud – the workspace's files; its start is „Aktuell“. */
  cloud: place,
  /**
   * „Dateien“: the workspace's files at their top, the areas in it as folders (`?von=`,
   * `cloudFilesArea`).
   */
  cloudFiles: (workspaceId: string) => `${place(workspaceId)}/meine`,
  /** One's own files („Mein Bereich“): their folder in „Dateien“. */
  cloudOwn: (workspaceId: string) => `${place(workspaceId)}/meine?von=meine`,
  /** An area opened as a folder in „Dateien“ – its own page is `cloudArea`. */
  cloudFilesArea: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/meine?von=${encodeURIComponent(areaId)}`,
  /** Where an area opens: on its chat, „Team“ (the user, 2026-12-24). */
  cloudAreaStart: (workspaceId: string, areaId: string) =>
    routes.cloudAreaChat(workspaceId, areaId),
  /** An area's files – and the address all its views lie under, by which its row is lit. */
  cloudArea: (workspaceId: string, areaId: string) => `${place(workspaceId)}/bereich/${areaId}`,
  /** An area's own page („Seite“): the view beside its files. */
  cloudAreaPage: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}/seite`,
  /** A page (a Markdown file), read and written in Cloud. */
  cloudPage: (workspaceId: string, pageId: string) => `${place(workspaceId)}/seite/${pageId}`,
  /** „Notizen“: every note one reaches, one's own and the areas'. */
  cloudNotes: (workspaceId: string) => `${place(workspaceId)}/notizen`,
  /** A note open, the notes beside it to go from one to the next. */
  cloudNote: (workspaceId: string, pageId: string) => `${place(workspaceId)}/notizen/${pageId}`,
  /** „Bibliothek“: fonts, presentations, colours, symbols, emoji (its tab: `?liste=`). */
  cloudLibrary: (workspaceId: string) => `${place(workspaceId)}/bibliothek`,
  /** An area's notes, or one of them open beside them: the view beside its files. */
  cloudAreaNotes: (workspaceId: string, areaId: string, pageId?: string) =>
    `${place(workspaceId)}/bereich/${areaId}/notizen${pageId ? `/${pageId}` : ''}`,
  /** An area's agents: the view beside its files. */
  cloudAreaAgents: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}/agenten`,
  /** An area's chat: its own channel, or another of its channels. */
  cloudAreaChat: (workspaceId: string, areaId: string, channelId?: string) =>
    `${place(workspaceId)}/bereich/${areaId}/chat${channelId ? `/${channelId}` : ''}`,
  /** The call going on in an area, large: a page below its „Team“. */
  cloudAreaCall: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}/anruf`,
  /** A group or direct conversation, in Cloud. */
  cloudChat: (workspaceId: string, channelId: string) => `${place(workspaceId)}/chat/${channelId}`,
  /** The call going on in it, large: a page below it. */
  cloudChatCall: (workspaceId: string, channelId: string) =>
    `${place(workspaceId)}/chat/${channelId}/anruf`,
  /** Where a conversation opens: an area's channels are its „Team“, people and groups their own. */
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
  /** An area's to-dos: the view beside its files. */
  cloudAreaTodos: (workspaceId: string, areaId: string) =>
    `${place(workspaceId)}/bereich/${areaId}/aufgaben`,
  /** „Post“: one's mail conversations, one of them, one's mailboxes. */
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
  cloudContacts: (workspaceId: string) => `${place(workspaceId)}/kontakte`,
  /** „Bereiche“: every area with its people. */
  cloudAreas: (workspaceId: string) => `${place(workspaceId)}/bereiche`,
  /** „Team“: the chats with the workspace's people and groups. */
  cloudTeam: (workspaceId: string) => `${place(workspaceId)}/team`,
  /** „Neue Gruppe“ as a page of its own, in a narrow window. */
  cloudNewGroup: (workspaceId: string) => `${place(workspaceId)}/team/neu`,
};

/** Which place of an overview is open (`?von=`, `useScope`): none given, all one reaches. */
export const SCOPE_PARAM = 'von';
export const ALL_SCOPE = 'alle';
export const WORKSPACE_SCOPE = 'workspace';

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
