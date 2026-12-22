import { useEffect } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { useAccount } from '@/features/auth';
import { WorkspaceMark } from './components/WorkspaceMark';
import { WorkspaceRows } from './components/WorkspaceRows';
import { useWorkspace } from './hooks/useWorkspace';
import { workspaceGroups } from './workspace-groups';

/**
 * `/w/:workspaceId/einstellungen` – usage (BER-151), name and logo, Cloud's files, the agents'
 * look, the AI's name and call notes, members and their roles. Who belongs and who is admin is
 * the company login's to say – nobody invites, leaves or deletes the workspace here. What the AI,
 * speech and pictures run on is the platform's: no keys or models here. `#<section>` scrolls to
 * that section. The same opens as a side panel behind the workspace's logo (`WorkspacePanel`).
 */
export function Component() {
  const workspace = useWorkspace();
  const { platform } = useAccount();
  const { hash } = useLocation();
  const { tab } = useParams();

  // `#dateien` and the like: React Router doesn't scroll to anchors by itself.
  useEffect(() => {
    if (!hash) return;
    try {
      document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    } catch {
      // A malformed `#%…` from a hand-edited link: nothing to scroll to, not a crashed page.
    }
  }, [hash]);

  // Tabs there were once – Cloud's files, the integrations (keys gone, the AI's name here): the
  // section that took their place, else the page.
  if (tab !== undefined) {
    const section = tab === 'office' ? 'dateien' : tab === 'integrationen' ? 'ki' : null;
    return (
      <Navigate
        to={`${routes.workspaceSettings(workspace.id)}${section ? `#${section}` : ''}`}
        replace
      />
    );
  }

  return (
    <SettingsLayout
      docTitle={`Einstellungen | ${workspace.name} | Slider`}
      title={workspace.name}
      leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size="lg" />}
      back="app"
      header="none"
      nav={workspaceGroups(platform)}
    >
      <WorkspaceRows workspace={workspace} />
    </SettingsLayout>
  );
}
