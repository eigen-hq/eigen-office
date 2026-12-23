import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router';
import { InstallationArrival } from '@/features/workspaces';
import { AriaRouter } from './AriaRouter';
import { LinkScope } from './LinkScope';
import { PeoplePicturesSync } from './PeoplePicturesSync';
import { RouteError } from './RouteError';

/** An area's pages beside its chat – in Sender none but the chat (`OldAddress` leads there). */
const SENDER_AREA_PAGES = [
  'bereich/:areaId',
  'bereich/:areaId/dateien',
  'bereich/:areaId/aufgaben',
  'bereich/:areaId/agenten',
];

/** Cloud's pages – Sender's too, under `/nachrichten` (`SENDER_PLACE` in `lib/routes`). */
const cloudPages: RouteObject[] = [
  // No start of its own (the user, 2026-12-18: „Aktuell“ gone): the bar's first place.
  { index: true, lazy: () => import('@/features/cloud/StartRedirect') },
  { path: 'meine', lazy: () => import('@/features/cloud/FilesPage') },
  { path: 'bereich/:areaId', lazy: () => import('@/features/cloud/AreaHomePage') },
  {
    path: 'bereich/:areaId/dateien',
    lazy: () => import('@/features/cloud/FilesPage'),
  },
  { path: 'seite/:pageId', lazy: () => import('@/features/cloud/PagePage') },
  // One entry: the notes and a note open beside them stay one page (no remount).
  { path: 'notizen/:pageId?', lazy: () => import('@/features/cloud/NotesPage') },
  {
    // Links from before „Notizen“: one's own lead there, a place's to its Startseite.
    path: 'seiten',
    lazy: async () => ({
      Component: (await import('@/features/cloud/NotesPage')).Redirect,
    }),
  },
  {
    path: 'bereich/:areaId/agenten',
    lazy: () => import('@/features/cloud/AreaAgentsPage'),
  },
  {
    path: 'bereich/:areaId/aufgaben',
    lazy: () => import('@/features/cloud/AreaTodosPage'),
  },
  {
    path: 'bereich/:areaId/chat/:channelId?',
    lazy: () => import('@/features/cloud/AreaChatPage'),
  },
  { path: 'chat/:channelId', lazy: () => import('@/features/cloud/ChatPage') },
  { path: 'ordner/:folderId', lazy: () => import('@/features/cloud/FilesPage') },
  // Links from before the „Papierkorb“ was a tab of „Dateien“.
  { path: 'geloescht', element: <Navigate to="../meine?liste=papierkorb" replace /> },
  { path: 'bibliothek', lazy: () => import('@/features/cloud/LibraryPage') },
  { path: 'entwuerfe', lazy: () => import('@/features/cloud/DraftsPage') },
  { path: 'aufgaben', lazy: () => import('@/features/cloud/TodosPage') },
  { path: 'kontakte', lazy: () => import('@/features/cloud/ContactsPage') },
  { path: 'kalender', lazy: () => import('@/features/cloud/CalendarPage') },
  // The calendar's own „Einstellungen“ until 2026-12-22: a tab of Post's now.
  { path: 'kalender/konten', element: <Navigate to="../mail/postfaecher?tab=kalender" replace /> },
  {
    // The list – wide, with the open mail beside it (`MailBody`).
    path: 'mail',
    lazy: () => import('@/features/cloud/MailPage'),
    children: [
      { index: true, element: null },
      { path: ':threadId', lazy: () => import('@/features/cloud/MailThreadPage') },
    ],
  },
  {
    path: 'mail/postfaecher',
    lazy: () => import('@/features/cloud/MailAccountsPage'),
  },
  {
    path: 'mail/postfaecher/neu',
    lazy: () => import('@/features/cloud/NewMailboxPage'),
  },
  { path: 'bereiche', lazy: () => import('@/features/cloud/AreasPage') },
  { path: 'team', lazy: () => import('@/features/cloud/TeamPage') },
  {
    // The list – wide, with the open agent's chat beside it, as Post.
    path: 'agenten',
    lazy: () => import('@/features/cloud/AgentsPage'),
    children: [
      { index: true, element: null },
      { path: ':agentId', lazy: () => import('@/features/cloud/AgentPage') },
    ],
  },
  {
    path: 'agenten/:agentId/anruf/:callId',
    lazy: () => import('@/features/cloud/AgentCallPage'),
  },
];

/**
 * Feature pages are lazy-loaded so a page doesn't ship the whole app.
 * Each page module exports `Component` (React Router lazy-route convention).
 *
 * Member pages sit below `AccountGate` (signed-out visitors go to `/login?returnTo=…`), itself below
 * `InstallGate` (a phone's browser installs the web app first); login and what a link shows to
 * someone outside stay outside both. Accounts come from the platform's
 * login; there are no guests.
 */
export const router = createBrowserRouter([
  {
    // Every page: people's pictures for whoever is signed in;
    // web addresses' cards asked in the workspace the page works in (`LinkScope`).
    // React Aria's links (`href`) go the router's way (`AriaRouter`).
    element: (
      <AriaRouter>
        <LinkScope>
          <Outlet />
        </LinkScope>
        <PeoplePicturesSync />
        <InstallationArrival />
      </AriaRouter>
    ),
    errorElement: <RouteError />,
    // Shown while the first lazy route module loads.
    hydrateFallbackElement: <div className="min-h-full" aria-busy />,
    children: [
      { path: 'login', lazy: () => import('@/features/auth/LoginPage') },
      // Cloud: what a link shows to someone outside – no account needed.
      { path: 's/:token', lazy: () => import('@/features/cloud/PublicPage') },
      {
        lazy: () => import('@/features/auth/AccountGate'),
        children: [
          // The desktop and phone apps sign in here, in the browser (BER-201) – so it stays open
          // in a phone's, before `InstallGate`.
          {
            path: 'desktop-anmelden',
            lazy: () => import('@/features/auth/DesktopSignInPage'),
          },
        ],
      },
      {
        // In a phone's browser only the way to install the web app.
        lazy: () => import('@/features/auth/InstallGate'),
        children: [
          {
            lazy: () => import('@/features/auth/AccountGate'),
            children: [
              { index: true, lazy: () => import('@/features/workspaces/HomePage') },
              // Cloud – the one web app, with every app in it – starts here (`cloud.webmanifest`).
              { path: 'workspace', lazy: () => import('@/features/cloud/CloudStart') },
              // Its addresses before (`OLD_STARTS`): installed apps, the desktop app and old links
              // still start there.
              { path: 'cloud', lazy: () => import('@/features/cloud/CloudStart') },
              { path: 'office', lazy: () => import('@/features/cloud/CloudStart') },
              // Sender's desktop app starts here.
              { path: 'sender', lazy: () => import('@/features/sender/SenderStart') },
              {
                path: 'w/:workspaceId',
                lazy: () => import('@/features/workspaces/WorkspaceLayout'),
                children: [
                  // The workspace itself: on to its files.
                  { index: true, element: <Navigate to="dateien" replace /> },
                  {
                    // Cloud – the workspace's files, with a side bar of its own.
                    path: 'dateien',
                    lazy: () => import('@/features/cloud/CloudLayout'),
                    // „Bereiche“'s column beside an area's pages, „Team“'s beside a chat's (the user, 2026-12-21).
                    children: [
                      {
                        lazy: () => import('@/features/cloud/CommunityLayout'),
                        children: cloudPages,
                      },
                    ],
                  },
                  {
                    // Sender: Cloud's pages and side bar, Sender's defaults on them (the user,
                    // 2026-12-16: „eine und dieselbe App“); its old addresses lead on.
                    path: 'nachrichten',
                    lazy: () => import('@/features/cloud/CloudLayout'),
                    // Their columns as in Cloud (the user, 2026-12-22).
                    children: [
                      {
                        lazy: () => import('@/features/cloud/CommunityLayout'),
                        children: [
                          // An area is its chat here: its Startseite, files, to-dos and agents lead to it.
                          ...cloudPages.filter(
                            (page) => !SENDER_AREA_PAGES.includes(page.path ?? ''),
                          ),
                          ...SENDER_AREA_PAGES.map((path) => ({
                            path,
                            lazy: () => import('@/features/sender/OldAddress'),
                          })),
                          {
                            path: 'kanal/:channelId/*',
                            lazy: () => import('@/features/sender/OldAddress'),
                          },
                          {
                            path: 'agent/:agentId/*',
                            lazy: () => import('@/features/sender/OldAddress'),
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', lazy: () => import('./NotFoundPage') },
    ],
  },
]);
