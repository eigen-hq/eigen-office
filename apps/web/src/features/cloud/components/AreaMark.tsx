import type { CloudArea } from '@slider/shared';
import { WorkspaceMark } from '@/features/workspaces';
import { SIDEBAR_MARK } from '@/shell/SideBar';
import { useCloud } from '../hooks/useCloud';
import { AreaAvatar, AreaDot } from './AreaDot';

/**
 * What stands before an area's name – the workspace's own area shows the workspace's mark, as the
 * switcher in the header does. Small (beside a name in a line): the area's colour as a square;
 * `bar` (the side bar's, as large as its icons), `md`, `head` (before a page's title, as high as
 * its words) and `lg`: its avatar, its initials on its colour, as large as the workspace's mark.
 */
export function AreaMark(props: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'>;
  size?: 'sm' | 'bar' | 'md' | 'head' | 'lg';
}) {
  const { workspace } = useCloud();
  return <AreaMarkOf {...props} workspace={workspace} />;
}

const MARK_SIZE = { sm: 18, bar: SIDEBAR_MARK, md: 24, head: 28, lg: 32 } as const;

/** `AreaMark` with the workspace given – outside Cloud (Sender's side bar). */
function AreaMarkOf({
  area,
  size = 'sm',
  workspace,
}: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'>;
  size?: 'sm' | 'bar' | 'md' | 'head' | 'lg';
  workspace: { name: string; logoUrl?: string | null };
}) {
  if (!area.root)
    return size === 'sm' ? (
      <AreaDot color={area.color} />
    ) : (
      <AreaAvatar area={area} size={MARK_SIZE[size]} />
    );
  return <WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={MARK_SIZE[size]} />;
}
