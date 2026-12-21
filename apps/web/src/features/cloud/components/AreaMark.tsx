import type { CloudArea } from '@slider/shared';
import { WorkspaceMark } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { AreaAvatar, AreaDot } from './AreaDot';
import { UserAvatar } from '@/components/user-avatar';

/**
 * What stands before an area's name – the workspace's own area shows the workspace's mark, as the
 * switcher in the header does. Small (beside a name in a line): the area's colour as a square;
 * `bar` (a side bar's row) and `md`: its avatar at shadcn's `sm`, `head` (before a page's title)
 * and `lg` at its `default` – its initials on its colour, as the workspace's mark.
 */
export function AreaMark(props: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'> &
    Partial<Pick<CloudArea, 'personal' | 'members'>>;
  size?: 'sm' | 'bar' | 'md' | 'head' | 'lg';
}) {
  const { workspace } = useCloud();
  return <AreaMarkOf {...props} workspace={workspace} />;
}

const MARK_SIZE = { sm: 'sm', bar: 'sm', md: 'sm', head: 'default', lg: 'default' } as const;

/** `AreaMark` with the workspace given – outside Cloud (Sender's side bar). */
function AreaMarkOf({
  area,
  size = 'sm',
  workspace,
}: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'> &
    Partial<Pick<CloudArea, 'personal' | 'members'>>;
  size?: 'sm' | 'bar' | 'md' | 'head' | 'lg';
  workspace: { name: string; logoUrl?: string | null };
}) {
  // One's own: one's own face, as one's account shows it.
  const owner = area.personal ? area.members?.[0] : undefined;
  if (owner) return <UserAvatar author={owner} size={MARK_SIZE[size]} nativeTitle={false} />;
  if (!area.root)
    return size === 'sm' ? (
      <AreaDot color={area.color} />
    ) : (
      <AreaAvatar area={area} size={MARK_SIZE[size]} />
    );
  return <WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={MARK_SIZE[size]} />;
}
