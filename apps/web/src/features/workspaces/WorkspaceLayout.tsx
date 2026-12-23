import { useEffect, type CSSProperties } from 'react';
import { Navigate, Outlet, useParams } from 'react-router';
import { useAccount } from '@/features/auth';
import { AppHeader } from '@/shell/AppHeader';
import { useHeadInBar } from '@/shell/SideBarHead';
import { BlockedWorkspace } from './components/BlockedWorkspace';
import { WorkspaceEmojiSync } from './components/WorkspaceEmojiSync';
import { routes } from '@/lib/routes';
import { rememberWorkspace } from './lib/last-workspace';

/**
 * `/w/:workspaceId/*`: remembers the workspace for `/`. Workspaces the account doesn't belong
 * to – a foreign or old link – go to `/`, which opens its own.
 * Blocked by the instance admin (BER-167): only that.
 */
export function Component() {
  const { workspaceId = '' } = useParams();
  const { workspaces } = useAccount();
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId);
  // Cloud and Sender: no header – its things stand in their side bar (`SideBarHead`), on a phone in
  // the bar at the lower edge (`PlacesBar`).
  const headInBar = useHeadInBar();

  useEffect(() => {
    if (workspace) rememberWorkspace(workspace.id);
  }, [workspace]);

  if (!workspace) return <Navigate to={routes.home()} replace />;
  if (workspace.blocked) return <BlockedWorkspace workspace={workspace} />;
  // A fresh page per workspace: /w/A → /w/B matches the same route, and without the key its
  // pages keep A's state (running bulk re-render, search, tab) – see WorkspaceLayout.test.tsx.
  // The header is the layout's, not each page's: switching views (Projekte ⇄ Bibliothek, a master)
  // keeps it as it is – logo, switcher and avatar aren't built again, so they don't flash.
  return (
    // `--app-header`: how high the header is – what a page's height leaves for it.
    <div
      className="flex min-h-full flex-col bg-background"
      style={{ '--app-header': headInBar ? '0px' : '60px' } as CSSProperties}
    >
      <WorkspaceEmojiSync workspace={workspace} />
      {!headInBar && <AppHeader />}
      {/* The page fills what is left below the header (its drop zone, marquee). */}
      <div className="flex flex-1 flex-col *:flex-1">
        <Outlet key={workspace.id} />
      </div>
    </div>
  );
}
