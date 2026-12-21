import type { CloudArea } from '@slider/shared';
import { WorkspaceMark } from '@/features/workspaces';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import { AreaAvatar, AreaDot } from './AreaDot';
import { UserAvatar } from '@/components/user-avatar';

/**
 * What stands before an area's name – the workspace's own area shows the workspace's mark, as the
 * switcher in the header does; one's own area one's face. Any other area has no colour of its own
 * (the user, 2026-12-21): the mark of the area it lies under – one's face under one's own area,
 * else the workspace's mark.
 */
export function AreaMark(props: {
  area: Pick<CloudArea, 'name' | 'color' | 'root'> &
    Partial<Pick<CloudArea, 'id' | 'personal' | 'members' | 'parentId'>>;
  size?: 'sm' | 'bar' | 'md' | 'head' | 'lg';
}) {
  const { workspace, home } = useCloud();
  return (
    <AreaMarkOf
      {...props}
      area={markedBy(props.area, withOwnArea(home) ?? [])}
      workspace={workspace}
    />
  );
}

/**
 * No colour of its own (the user, 2026-12-21): an area under another shows that one's mark, by
 * default – under one's own area one's face, else the workspace's mark.
 */
function markedBy<A extends Parameters<typeof AreaMark>[0]['area']>(
  area: A,
  areas: readonly CloudArea[],
): A | CloudArea | (A & { root: true }) {
  if (area.root || area.personal) return area;
  const seen = new Set<string>();
  let parentId =
    area.parentId ?? (area.id ? areas.find((each) => each.id === area.id)?.parentId : null);
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = areas.find((each) => each.id === parentId);
    if (!parent) break;
    if (parent.root || parent.personal) return parent;
    parentId = parent.parentId;
  }
  return { ...area, root: true };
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
