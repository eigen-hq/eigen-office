import { useAuthProviders, useMe } from '@/lib/api';
import { Icon, MenuHeading, MenuItem } from '@/ui';
import { installationHost } from '../hooks/useInstallations';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { HeaderPopover } from './HeaderPopover';
import { InstallationRows } from './InstallationRows';
import { WorkspaceMark } from './WorkspaceMark';

/**
 * Header: the workspace one is in, by its logo and name – as Slack's top left. Its menu lists it
 * and the other workspaces one goes to, each another Eigen Office (one installation, one
 * workspace: another one lies at its own address), a click away; „Workspace beitreten …“ takes an
 * address or an invitation link and goes there. No „Neuer Workspace“: a new one is a new
 * installation (the user, 2026-12-15).
 */
export function WorkspaceMenu() {
  const { data: me } = useMe();
  const current = useActiveWorkspace();
  // The desktop app's own pages are this computer's, no installation.
  const desktop = useAuthProviders().data?.desktop ?? false;
  if (!me?.user || !current || desktop) return null;
  const host = installationHost(window.location.origin);

  return (
    <HeaderPopover
      label={`Workspace: ${current.name}`}
      triggerClassName="flex h-9 max-w-[240px] items-center gap-2 rounded-control pr-2 pl-1.5 text-fg transition-colors hover:bg-hover aria-expanded:bg-hover"
      trigger={() => (
        <>
          <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
          <span className="truncate text-sm font-medium max-sm:hidden">{current.name}</span>
          <Icon name="expandMore" size={18} className="shrink-0 text-fg-subtle" />
        </>
      )}
    >
      {(close) => (
        <>
          <MenuHeading>Workspaces</MenuHeading>
          <MenuItem
            size="md"
            selected
            icon={<WorkspaceMark name={current.name} logoUrl={current.logoUrl} />}
            onClick={close}
          >
            <span className="truncate">{current.name}</span>
            <span className="ml-auto shrink-0 truncate text-xs text-fg-subtle">{host}</span>
          </MenuItem>
          <InstallationRows close={close} />
        </>
      )}
    </HeaderPopover>
  );
}
