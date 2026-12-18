import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { AppTabs } from '@/shell/AppTabs';
import type { IconName } from '@/components/icon';
import { useAccount } from '@/features/auth';
import { useIntegrations } from '@/lib/api';
import {
  hearsCallsOf,
  INTEGRATION_GROUPS,
  IntegrationsPanel,
  workspaceIntegrationsNav,
  type IntegrationGroup,
} from '@/features/integrations';
import { AgentAvatarsSection } from './components/AgentAvatarsSection';
import { CloudUsage } from './components/CloudUsage';
import { MembersSection } from './components/MembersSection';
import { UsageSection } from './components/UsageSection';
import { GeneralSection } from './components/WorkspaceSections';
import { Part } from './components/SettingsPart';
import { WorkspaceMark } from './components/WorkspaceMark';
import { canManageIntegrations } from './lib/roles';
import { useWorkspace } from './hooks/useWorkspace';
import { showToast } from '@/components/ui/sonner';

/** The page's sections, in order – each wrapped by `Part`, listed in the nav at the side. */
const SECTIONS = {
  usage: { id: 'nutzung', title: 'Nutzung', icon: 'cloud' },
  general: { id: 'allgemein', title: 'Allgemein', icon: 'settings' },
  files: { id: 'dateien', title: 'Dateien', icon: 'folder' },
  agents: { id: 'agenten', title: 'Agenten', icon: 'autoAwesome' },
  members: { id: 'mitglieder', title: 'Mitglieder', icon: 'manageAccounts' },
} as const satisfies Record<string, { id: string; title: string; icon: IconName }>;
type SectionKey = keyof typeof SECTIONS;
/**
 * On eigen-platform the cell gives what these are about – its usage, keys in its console – and its
 * one workspace's members are its people: none of them here.
 */
const NOT_ON_PLATFORM: readonly SectionKey[] = ['usage', 'members'];
/**
 * The page's tabs, by what they are about – never by app, since what the AI, speech and pictures
 * run on serves every app: the workspace itself, then the three parts of its integrations
 * (admins only). The path keeps `integrationen` for the first of them, the header's button.
 */
type SettingsTab = 'workspace' | IntegrationGroup;
const TAB_PATHS = {
  integrationen: 'ki',
  sprache: 'sprache',
  bilder: 'bilder',
} as const satisfies Record<string, IntegrationGroup>;
const pathOf = (tab: IntegrationGroup) =>
  (Object.keys(TAB_PATHS) as (keyof typeof TAB_PATHS)[]).find((key) => TAB_PATHS[key] === tab)!;
const TABS: readonly { value: SettingsTab; label: string; icon: IconName }[] = [
  { value: 'workspace', label: 'Workspace', icon: 'settings' },
  ...(Object.keys(INTEGRATION_GROUPS) as IntegrationGroup[]).map((value) => ({
    value,
    label: INTEGRATION_GROUPS[value].label,
    icon: INTEGRATION_GROUPS[value].icon,
  })),
];
const titleOf = (tab: SettingsTab) =>
  tab === 'workspace' ? 'Einstellungen' : INTEGRATION_GROUPS[tab].label;

/**
 * `/w/:workspaceId/einstellungen` – usage (BER-151), name and logo, members and their roles. Who
 * belongs and who is admin is the company login's to say – nobody invites, leaves or deletes the
 * workspace here. `#<section>` scrolls to that section.
 * Cloud's files stand among them, marked as Cloud's. Admins get the integrations beside it, a
 * tab per subject – „KI“ (`/einstellungen/integrationen`), „Sprache“, „Bilder“: the services the workspace works with, within what the instance
 * allows.
 */
export function Component() {
  const workspace = useWorkspace();
  const { user, platform } = useAccount();
  // What this page shows, in order – the side nav lists the same.
  const shown = (Object.keys(SECTIONS) as SectionKey[]).filter(
    (key) => !(platform && NOT_ON_PLATFORM.includes(key)),
  );
  const show = (key: SectionKey) => shown.includes(key);
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { tab: tabParam } = useParams();
  // On a platform the AI, speech and pictures are the cell's (its gateway and console): no tabs.
  const integrations = canManageIntegrations(workspace.role) && !platform;
  const tab: SettingsTab =
    tabParam && tabParam in TAB_PATHS ? TAB_PATHS[tabParam as keyof typeof TAB_PATHS] : 'workspace';
  // The same query the panel reads: whether its call notes are there to list.
  const loaded = useIntegrations(workspace.id, integrations && tab !== 'workspace');

  // `#dateien` and the like: React Router doesn't scroll to anchors by itself.
  useEffect(() => {
    if (!hash) return;
    try {
      document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    } catch {
      // A malformed `#%…` from a hand-edited link: nothing to scroll to, not a crashed page.
    }
  }, [hash]);

  // Cloud's files were a tab of their own once: now a section of the workspace's.
  if (tabParam === 'office')
    return (
      <Navigate to={`${routes.workspaceSettings(workspace.id)}#${SECTIONS.files.id}`} replace />
    );
  // An unknown tab, or the integrations for a member who isn't admin: the workspace tab.
  if ((tabParam !== undefined && tab === 'workspace') || (tab !== 'workspace' && !integrations))
    return <Navigate to={routes.workspaceSettings(workspace.id)} replace />;

  return (
    <SettingsLayout
      docTitle={`${titleOf(tab)} | ${workspace.name} | Slider`}
      title={workspace.name}
      leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={40} />}
      back="app"
      header="none"
      nav={
        tab === 'workspace'
          ? shown.map((key) => SECTIONS[key])
          : workspaceIntegrationsNav(tab, !loaded.data || hearsCallsOf(loaded.data))
      }
    >
      {integrations && (
        <AppTabs<SettingsTab>
          label="Workspace oder seine Integrationen"
          value={tab}
          onChange={(next) =>
            void navigate(
              next === 'workspace'
                ? routes.workspaceSettings(workspace.id)
                : `${routes.workspaceSettings(workspace.id)}/${pathOf(next)}`,
            )
          }
          segments={TABS}
        />
      )}
      {tab !== 'workspace' ? (
        <IntegrationsPanel workspaceId={workspace.id} group={tab} onNotify={showToast} />
      ) : (
        <>
          {show('usage') && (
            <Part section={SECTIONS.usage}>
              <UsageSection workspace={workspace} />
            </Part>
          )}
          <Part section={SECTIONS.general}>
            <GeneralSection key={workspace.id} workspace={workspace} onNotify={showToast} />
          </Part>
          <Part section={SECTIONS.files}>
            {/* Two cards of its own (files, areas): spaced like the page's sections. */}
            <div className="flex flex-col gap-6">
              <CloudUsage workspaceId={workspace.id} admin={workspace.role === 'admin'} />
            </div>
          </Part>
          <Part section={SECTIONS.agents}>
            <AgentAvatarsSection workspace={workspace} onNotify={showToast} />
          </Part>
          {show('members') && (
            <Part section={SECTIONS.members}>
              <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />
            </Part>
          )}
        </>
      )}
    </SettingsLayout>
  );
}
