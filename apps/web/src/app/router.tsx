import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router';
import { InstallationArrival } from '@/features/workspaces';
import { routes } from '@/lib/routes';
import { whenIdle } from '@/lib/when-idle';
import { AriaRouter } from './AriaRouter';
import { LinkScope } from './LinkScope';
import { OldAreaFiles } from './OldAreaFiles';
import { installPageMoves } from './page-moves';
import { OfflineSync } from './OfflineSync';
import { PeoplePicturesSync } from './PeoplePicturesSync';
import { RouteError } from './RouteError';

const cloudPages: RouteObject[] = [
  // No start of its own (the user, 2026-12-18: „Aktuell“ gone): the bar's first place.
  { index: true, lazy: () => import('@/features/cloud/StartRedirect') },
  { path: 'meine', lazy: () => import('@/features/cloud/FilesPage') },
  { path: 'bereich/:areaId', lazy: () => import('@/features/cloud/FilesPage') },
  { path: 'bereich/:areaId/seite', lazy: () => import('@/features/cloud/AreaHomePage') },
  // An area's files until 2026-12-23 – still where the bar was last (`useLastPages`).
  { path: 'bereich/:areaId/dateien', element: <OldAreaFiles /> },
  { path: 'seite/:pageId', lazy: () => import('@/features/cloud/PagePage') },
  // One entry: the notes and a note open beside them stay one page (no remount).
  { path: 'notizen/:pageId?', lazy: () => import('@/features/cloud/NotesPage') },
  {
    // Links from before „Notizen“: one's own lead there, an area's to its „Seite“.
    path: 'seiten',
    lazy: async () => ({
      Component: (await import('@/features/cloud/NotesPage')).Redirect,
    }),
  },
  {
    path: 'bereich/:areaId/notizen/:pageId?',
    lazy: () => import('@/features/cloud/AreaNotesPage'),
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
  { path: 'bereich/:areaId/anruf', lazy: () => import('@/features/cloud/CallPage') },
  { path: 'chat/:channelId', lazy: () => import('@/features/cloud/ChatPage') },
  { path: 'chat/:channelId/anruf', lazy: () => import('@/features/cloud/CallPage') },
  { path: 'ordner/:folderId', lazy: () => import('@/features/cloud/FilesPage') },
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
  { path: 'team/neu', lazy: () => import('@/features/cloud/NewGroupPage') },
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
 * The code of Cloud's pages ahead, one after the other: the next page opened does not wait for its
 * own (the user, 2026-12-26). One that fails is asked for again as its page opens.
 */
async function loadPagesAhead(pages: readonly RouteObject[]) {
  for (const { lazy, children } of pages) {
    if (typeof lazy === 'function') await lazy().catch(() => {});
    if (children) await loadPagesAhead(children);
  }
}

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
        <OfflineSync />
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
              // The bare domain: where the app starts (`cloud.webmanifest`).
              { index: true, lazy: () => import('@/features/workspaces/HomePage') },
              {
                path: 'w/:workspaceId',
                lazy: () => import('@/features/workspaces/WorkspaceLayout'),
                children: [
                  // The workspace itself: on to its files.
                  { index: true, element: <Navigate to="dateien" replace /> },
                  {
                    // Cloud – the workspace's files, with a side bar of its own.
                    path: 'dateien',
                    lazy: async () => {
                      const layout = await import('@/features/cloud/CloudLayout');
                      whenIdle(() => void loadPagesAhead(cloudPages));
                      return layout;
                    },
                    // „Bereiche“'s column beside an area's pages, „Team“'s beside a chat's (the user, 2026-12-21).
                    children: [
                      {
                        lazy: () => import('@/features/cloud/CommunityLayout'),
                        children: cloudPages,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      // An address that is none (any more) leads to the start – so do the start's own before
      // (`/workspace`, `/cloud`, `/office`), where installed apps still begin.
      { path: '*', element: <Navigate to={routes.home()} replace /> },
    ],
  },
]);

installPageMoves(router);
