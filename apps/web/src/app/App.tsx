import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router/dom';
import { CallProvider } from '@/features/calls';
import { installEditOutbox } from '@/features/viewer';
import { installViewSwitchWait } from '@/features/workspaces';
import { followAccountSwitches } from '@/lib/api';
import { appOfPath, showAppIcon } from '@/lib/apps';
import { createQueryClient } from './query-client';
import { router } from './router';

const queryClient = createQueryClient();
// The editor's unsent edits go out whichever page is open – also those a closed tab left.
installEditOutbox(queryClient);
// A switch of views waits for the other view's first data, so it never morphs into an empty page.
installViewSwitchWait(queryClient);
// Another tab switched accounts or signed out: this one follows.
followAccountSwitches();

// The tab wears the icon of the page's app – also where no app header stands (a presentation, a
// document, a PDF open; `index.html` names Cloud's). The pages between the apps say theirs.
const showPageApp = (pathname: string) => {
  const app = appOfPath(pathname);
  if (app) showAppIcon(app);
};
showPageApp(router.state.location.pathname);
router.subscribe((state) => showPageApp(state.location.pathname));

const navigate = (to: string) => void router.navigate(to);
const pathname = () => router.state.location.pathname;

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* Calls ring and go on on every page – around the router, not inside a route. */}
      <CallProvider navigate={navigate} pathname={pathname}>
        <RouterProvider router={router} />
      </CallProvider>
      {/* Own pointer (`shell/OwnCursor`) off for now: the system's cursors everywhere. */}
    </QueryClientProvider>
  );
}
