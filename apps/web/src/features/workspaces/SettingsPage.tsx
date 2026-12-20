import { useEffect } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';
import { routes } from '@/lib/routes';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { useAccount } from '@/features/auth';
import { AgentAvatarsSection } from './components/AgentAvatarsSection';
import { AiSection } from './components/AiSection';
import { CloudUsage } from './components/CloudUsage';
import { MembersSection } from './components/MembersSection';
import { UsageSection } from './components/UsageSection';
import { GeneralSection } from './components/WorkspaceSections';
import { Part } from './components/SettingsPart';
import { WorkspaceMark } from './components/WorkspaceMark';
import { useWorkspace } from './hooks/useWorkspace';
import { showToast } from '@/lib/toast';
import {
  CloudIcon,
  FolderIcon,
  GearSixIcon,
  RobotIcon,
  SparkleIcon,
  UserGearIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/** The page's sections, in order – each wrapped by `Part`, listed in the nav at the side. */
const SECTIONS = {
  usage: { id: 'nutzung', title: 'Nutzung', icon: CloudIcon },
  general: { id: 'allgemein', title: 'Allgemein', icon: GearSixIcon },
  files: { id: 'dateien', title: 'Dateien', icon: FolderIcon },
  agents: { id: 'agenten', title: 'Agenten', icon: RobotIcon },
  ai: { id: 'ki', title: 'KI', icon: SparkleIcon },
  members: { id: 'mitglieder', title: 'Mitglieder', icon: UserGearIcon },
} as const satisfies Record<string, { id: string; title: string; icon: PhosphorIcon }>;
type SectionKey = keyof typeof SECTIONS;
/**
 * On eigen-platform the cell gives what these are about – its usage – and its one workspace's
 * members are its people: none of them here.
 */
const NOT_ON_PLATFORM: readonly SectionKey[] = ['usage', 'members'];
/**
 * `/w/:workspaceId/einstellungen` – usage (BER-151), name and logo, Cloud's files, the agents'
 * look, the AI's name and call notes, members and their roles. Who belongs and who is admin is
 * the company login's to say – nobody invites, leaves or deletes the workspace here. What the AI,
 * speech and pictures run on is the platform's: no keys or models here. `#<section>` scrolls to
 * that section.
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
    const section =
      tab === 'office' ? SECTIONS.files : tab === 'integrationen' ? SECTIONS.ai : null;
    return (
      <Navigate
        to={`${routes.workspaceSettings(workspace.id)}${section ? `#${section.id}` : ''}`}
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
      nav={shown.map((key) => SECTIONS[key])}
    >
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
      <Part section={SECTIONS.ai}>
        <AiSection workspace={workspace} onNotify={showToast} />
      </Part>
      {show('members') && (
        <Part section={SECTIONS.members}>
          <MembersSection workspace={workspace} userId={user.id} onNotify={showToast} />
        </Part>
      )}
    </SettingsLayout>
  );
}
