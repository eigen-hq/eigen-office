import type { ReactNode } from 'react';
import { useAgentAvatars } from '@/features/workspaces';
import { Avatar, AvatarBadge, AvatarImage } from '@/components/ui/avatar';

/**
 * An agent's own picture on shadcn's avatar, in its sizes, in the style its workspace picked
 * (`workspaceId`, else the active one). `working`: shadcn's avatar badge at its corner.
 * `children` inside the avatar (`AgentFace`'s badge where it belongs).
 */
export function AgentAvatar({
  id,
  size = 'sm',
  className,
  workspaceId,
  working = false,
  children,
}: {
  id: string;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
  workspaceId?: string;
  working?: boolean;
  children?: ReactNode;
}) {
  const avatarOf = useAgentAvatars(workspaceId);
  const src = avatarOf(id);
  return (
    <Avatar size={size} className={className}>
      {/* Its load state is the picture's: a new picture starts over. */}
      <AvatarImage key={src} src={src} alt="" draggable={false} />
      {working && (
        <AvatarBadge>
          <span className="sr-only">Arbeitet</span>
        </AvatarBadge>
      )}
      {children}
    </Avatar>
  );
}
