import type { CloudArea } from '@slider/shared';
import { WorkspaceMark } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import { UserAvatar } from '@/components/user-avatar';

/** What `AreaMark` needs of an area: its name, and its id or what is known of its place. */
type MarkedArea = Pick<CloudArea, 'name'> &
  Partial<Pick<CloudArea, 'id' | 'root' | 'personal' | 'members' | 'parentId'>>;

const MARK_SIZE = { sm: 'sm', md: 'sm', head: 'default' } as const;

/**
 * What stands before an area's name – the workspace's own area shows the workspace's mark, as the
 * switcher in the header does; one's own area one's face. Any other area has no colour of its own
 * (the user, 2026-12-21): the mark of the area it lies under – one's face under one's own area,
 * else the workspace's mark.
 */
export function AreaMark({
  area,
  size = 'sm',
}: {
  area: MarkedArea;
  size?: keyof typeof MARK_SIZE;
}) {
  const { workspace, home } = useCloud();
  const marked = markedBy(area, withOwnArea(home) ?? []);
  // One's own: one's own face, as one's account shows it.
  const owner = marked.personal ? marked.members?.[0] : undefined;
  if (owner) return <UserAvatar author={owner} size={MARK_SIZE[size]} />;
  return <WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={MARK_SIZE[size]} />;
}

function markedBy(area: MarkedArea, areas: readonly CloudArea[]): MarkedArea {
  const known = area.id ? areas.find((each) => each.id === area.id) : undefined;
  if (area.root || area.personal || known?.root || known?.personal) return known ?? area;
  const seen = new Set<string>();
  let parentId = area.parentId ?? known?.parentId ?? null;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = areas.find((each) => each.id === parentId);
    if (!parent) break;
    if (parent.root || parent.personal) return parent;
    parentId = parent.parentId;
  }
  return { ...area, root: true };
}
