import type { CloudArea } from '@slider/shared';
import { WorkspaceMark } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { AreaAvatar, AreaDot } from './AreaDot';

/**
 * What stands before an area's name – the workspace's own area shows the workspace's mark, as the
 * switcher in the header does. Small (beside a name in a line): the area's colour as a square;
 * `md` (the side bar's, open or folded the same) and `lg`: its avatar, its initials on its
 * colour, as large as the workspace's mark.
 */
export function AreaMark(props: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { workspace } = useCloud();
  return <AreaMarkOf {...props} workspace={workspace} />;
}

/** `AreaMark` with the workspace given – outside Cloud (Sender's side bar). */
export function AreaMarkOf({
  area,
  size = 'sm',
  workspace,
}: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'>;
  size?: 'sm' | 'md' | 'lg';
  workspace: { name: string; logoUrl?: string | null };
}) {
  if (!area.root)
    return size === 'sm' ? (
      <AreaDot color={area.color} />
    ) : (
      <AreaAvatar area={area} size={size === 'lg' ? 32 : 24} />
    );
  return (
    <WorkspaceMark
      name={workspace.name}
      logoUrl={workspace.logoUrl}
      size={size === 'lg' ? 32 : size === 'md' ? 24 : 18}
    />
  );
}
