import { useAgentAvatars } from '@/features/workspaces';
import { Avatar, AvatarImage } from '@/components/ui/avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';

/**
 * An agent's own picture on shadcn's avatar, in its sizes, in the style its workspace picked
 * (`workspaceId`, else the active one). No badge at its corner (the user, 2026-12-19).
 */
export function AgentAvatar({
  id,
  size = 'sm',
  className,
  workspaceId,
}: {
  id: string;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
  workspaceId?: string;
}) {
  const avatarOf = useAgentAvatars(workspaceId);
  const src = avatarOf(id);
  return (
    <Avatar size={size} className={cn(SQUARE_AVATAR, className)}>
      {/* Its load state is the picture's: a new picture starts over. */}
      <AvatarImage key={src} src={src} alt="" draggable={false} />
    </Avatar>
  );
}
