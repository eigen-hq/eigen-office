import type { CloudAreaColor } from '@slider/shared';
import { AgentAvatar } from './AgentAvatar';
import { areaColor } from './AreaDot';
import { AvatarBadge } from '@/components/ui/avatar';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { BoxesIcon, LockIcon } from 'lucide-react';

/**
 * An agent's picture – with where it belongs at its corner, shadcn's avatar badge: the
 * workspace's (plain), its area's colour, a lock for one's own in an area's own list. An area's
 * colour also on one's own agent that stands in an area – but not inside that area, where every
 * agent is of it and the badge tells those given to its people. So a list of all of them tells
 * them apart at a glance, by the same marks they are picked by beside the order's field.
 * `working`: the badge says that instead (`AgentAvatar`) – one badge at the corner. Areas and
 * workspace come from the page (Cloud's or Sender's).
 */
export function AgentFace({
  agent,
  size,
  showArea,
  areas,
  working = false,
}: {
  agent: { id: string; areaId: string | null; shared: boolean };
  areas: readonly { id: string; name: string; color: CloudAreaColor }[] | undefined;
  size: 'sm' | 'default' | 'lg';
  /** The list is not one area's own: an agent's area is news. */
  showArea: boolean;
  working?: boolean;
}) {
  const area = agent.areaId ? areas?.find((each) => each.id === agent.areaId) : null;
  const inArea = agent.areaId ? `im Bereich „${area?.name ?? ''}“`.replace(' „“', '') : '';
  // One's own among the area's, in the area's own list: only its owner sees it there.
  const secret = Boolean(agent.areaId) && !agent.shared && !showArea;
  const label = secret
    ? 'Nur du siehst ihn'
    : agent.areaId
      ? agent.shared
        ? `Agent des Bereichs${area ? ` „${area.name}“` : ''}`
        : showArea
          ? `Dein Agent ${inArea}`
          : null
      : agent.shared
        ? 'Agent des Workspace'
        : null;
  return (
    <AgentAvatar id={agent.id} size={size} working={working}>
      {label && !working && (
        <TooltipTrigger>
          <AvatarBadge
            role="img"
            aria-label={label}
            style={area && !secret ? { backgroundColor: areaColor(area.color) } : undefined}
          >
            {secret ? <LockIcon /> : !area && agent.areaId ? <BoxesIcon /> : null}
          </AvatarBadge>
          <Tooltip placement="top start">{label}</Tooltip>
        </TooltipTrigger>
      )}
    </AgentAvatar>
  );
}
