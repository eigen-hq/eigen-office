import { loginPath } from './return-to';

/**
 * Cloud's pages are Sender's too (the user, 2026-12-16: „eine und dieselbe App“): the same pages
 * under `/nachrichten`, Sender's defaults on them. A link made while one is in Sender stays in
 * Sender, one made in Cloud in Cloud – by the page one is on. To go to the other app on purpose:
 * `cloudApp`, `messages`.
 */
export const SENDER_PLACE = 'nachrichten';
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
  /** Redirects to the last used workspace (or the onboarding without one). */
  /** `/`: Cloud of the workspace last open (onboarding without one). */
  home: () => '/',
  /** Slider's presentations of the workspace last open (`SliderStart`). */
  reviews: () => '/slider',
  workspace: (workspaceId: string) => `/w/${workspaceId}`,
  /**
   * "Bibliothek" next to "Projekte": the workspace's material – fonts, slide masters – with the
   * filter shown as `?filter=` (none: the one last shown).
   */
  workspaceMaterial: (workspaceId: string, filter?: string) =>
    filter
      ? `/w/${workspaceId}/material?filter=${encodeURIComponent(filter)}`
      : `/w/${workspaceId}/material`,
  /** „Neues Asset“: a template to design in the editor, or templates and fonts to upload. */
  newMaterial: (workspaceId: string) => `/w/${workspaceId}/material/neu`,
  /** One uploaded design with all its layouts. */
  workspaceMaster: (workspaceId: string, masterId: string) =>
    `/w/${workspaceId}/material/vorlagen/${masterId}`,
  workspaceSettings: (workspaceId: string) => `/w/${workspaceId}/einstellungen`,
  /** The settings' second tab, „Integrationen“: the workspace's AI – keys, model, its name (admins). */
  workspaceIntegrations: (workspaceId: string) => `/w/${workspaceId}/einstellungen/integrationen`,
  /** The invitations on the settings page (BER-130). */
  workspaceInvites: (workspaceId: string) => `/w/${workspaceId}/einstellungen#einladen`,
  /**
   * The workspace the new deck goes into rides along as `?workspace=`; made from a folder or an
   * area in Cloud, that place as `?ordner=` / `?bereich=` – else it lies in „Meine Dateien“.
   */
  newReview: (workspaceId?: string | null, place?: { parentId?: string; areaId?: string }) => {
    const query = new URLSearchParams();
    if (workspaceId) query.set('workspace', workspaceId);
    if (place?.parentId) query.set('ordner', place.parentId);
    else if (place?.areaId) query.set('bereich', place.areaId);
    const said = query.toString();
    return said ? `/neu?${said}` : '/neu';
  },
  /** Deep links use the stable slide id, never the slide number (BER-95). */
  deck: (deckId: string, slideId?: string | null) =>
    slideId ? `/d/${deckId}?slide=${encodeURIComponent(slideId)}` : `/d/${deckId}`,
  /** Workspace invitation link (BER-129). */
  join: (token: string) => `/join/${token}`,
  login: (returnTo?: string | null) => loginPath(returnTo),
  /** The login page while signed in: one more account on this browser, to switch between. */
  addAccount: (returnTo?: string) =>
    `/login?add=1${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`,
  /** "Konto & Anmeldung": connected logins and passkeys. */
  account: () => '/konto',
  /** "Einstellungen": your colour and how decks open – kept apart from the account. */
  preferences: () => '/einstellungen',
  /** Ask for a copy or deletion of one's data without login (BER-146). */
  dataRequestForm: () => '/datenanfrage',
  /** Same page as the login – the first login creates the account (BER-130). */
  register: () => '/registrieren',
  /**
   * Cloud's „Bibliothek“: the same pages as Slider's (`workspaceMaterial` and its two
   * neighbours), beside the files – what is in it serves every app. Pick between the two with
   * `useLibrary` (`lib/apps`).
   */
  cloudLibrary: (workspaceId: string, filter?: string) =>
    filter
      ? `${place(workspaceId)}/bibliothek?filter=${encodeURIComponent(filter)}`
      : `${place(workspaceId)}/bibliothek`,
  cloudLibraryNew: (workspaceId: string) => `${place(workspaceId)}/bibliothek/neu`,
  cloudLibraryMaster: (workspaceId: string, masterId: string) =>
    `${place(workspaceId)}/bibliothek/vorlagen/${masterId}`,
  /** Cloud – the workspace's files; its start is „Aktuell“. */
  cloud: place,
  /** Cloud itself, from wherever one is (the app menu, „In Cloud öffnen“). */
  cloudApp: (workspaceId: string) => `/w/${workspaceId}/dateien`,
  /** A page's address in Cloud, made where one is – Sender's turned into Cloud's („In Cloud öffnen“). */
  inCloud: (path: string) => path.replace(/^\/w\/([^/]+)\/nachrichten(?=\/|\?|$)/, '/w/$1/dateien'),
  /**
   * „Dateien“: tabs as the title, as „Agenten“ and „Aufgaben“ – all one reaches, one's own, the
   * workspace's, each area's (`?von=`).
   */
  cloudFiles: (workspaceId: string) => `${place(workspaceId)}/meine`,
  /** One's own files („Meine Dateien“): „Dateien“'s tab „Meine“. */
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
  /** „Notizen“: one's own pages, in „Meine Dateien“' folder „Notizen“. */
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
  cloudTrash: (workspaceId: string) => `${place(workspaceId)}/geloescht`,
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
  /** „Konten“: the accounts whose calendars stand in the calendar (as Post's „Postfächer“). */
  cloudCalendarAccounts: (workspaceId: string) => `${place(workspaceId)}/kalender/konten`,
  /** An area's to-dos: the view beside its files – Sender's areas have none, its „Aufgaben“ the tab. */
  cloudAreaTodos: (workspaceId: string, areaId: string) =>
    inSender()
      ? `${place(workspaceId)}/aufgaben?von=${areaId}`
      : `${place(workspaceId)}/bereich/${areaId}/aufgaben`,
  /** „Post“: one's mail conversations, one of them, one's mailboxes – as in Sender. */
  cloudMail: (workspaceId: string) => `${place(workspaceId)}/mail`,
  cloudMailThread: (workspaceId: string, threadId: string) =>
    `${place(workspaceId)}/mail/${threadId}`,
  cloudMailAccounts: (workspaceId: string) => `${place(workspaceId)}/mail/postfaecher`,
  /** „Neues Postfach“: the form alone, a page of its own (agent beside it). */
  cloudNewMailbox: (workspaceId: string) => `${place(workspaceId)}/mail/postfaecher/neu`,
  /** „Agenten“: the orders the AI works on in the server, and one of them. */
  cloudAgents: (workspaceId: string) => `${place(workspaceId)}/agenten`,
  cloudAgent: (workspaceId: string, agentId: string) => `${place(workspaceId)}/agenten/${agentId}`,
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
  /** Writer – where the installed app starts: on to the documents of the workspace last open. */
  writerStart: () => '/writer',
  /** „Dokumente“: the workspace's text documents. */
  documents: (workspaceId: string) => `/w/${workspaceId}/dokumente`,
  documentsTrash: (workspaceId: string) => `/w/${workspaceId}/dokumente/geloescht`,
  /** Writer's „Bibliothek“: the same pages again, beside the documents (`useLibrary`). */
  writerLibrary: (workspaceId: string, filter?: string) =>
    filter
      ? `/w/${workspaceId}/dokumente/bibliothek?filter=${encodeURIComponent(filter)}`
      : `/w/${workspaceId}/dokumente/bibliothek`,
  writerLibraryNew: (workspaceId: string) => `/w/${workspaceId}/dokumente/bibliothek/neu`,
  writerLibraryMaster: (workspaceId: string, masterId: string) =>
    `/w/${workspaceId}/dokumente/bibliothek/vorlagen/${masterId}`,
  /** One document, open; `?kommentar=` leads to a comment in it. */
  document: (documentId: string, commentId?: string | null) =>
    commentId ? `/t/${documentId}?kommentar=${encodeURIComponent(commentId)}` : `/t/${documentId}`,
  /** One diagram, open – drawn on where it is. */
  diagram: (diagramId: string) => `/diagramm/${diagramId}`,
  /** Reader – where the installed app starts: on to the PDFs of the workspace last open. */
  readerStart: () => '/reader',
  /** „PDFs“: the workspace's PDFs. */
  pdfs: (workspaceId: string) => `/w/${workspaceId}/pdfs`,
  pdfsTrash: (workspaceId: string) => `/w/${workspaceId}/pdfs/geloescht`,
  /** One PDF, open; `?kommentar=` leads to a comment on it. */
  pdf: (pdfId: string, commentId?: string | null) =>
    commentId ? `/r/${pdfId}?kommentar=${encodeURIComponent(commentId)}` : `/r/${pdfId}`,
  /** What a link shows to someone outside. */
  cloudLink: (token: string) => `/s/${token}`,
};

/** `?datei=<id>` on any page of Cloud opens that file over it. */
export const CLOUD_FILE_PARAM = 'datei';
/** `?aufgabe=<id>` on any page of Cloud opens that to-do in the side panel beside it. */
export const CLOUD_TODO_PARAM = 'aufgabe';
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

/** The current location as a `returnTo` value. */
export const currentPath = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;
