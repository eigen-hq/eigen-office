import type { ReactNode } from 'react';
import { useAgentAvatars } from '@/features/workspaces';
import { Avatar, AvatarImage } from '@/components/ui/avatar';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';

/**
 * An agent's picture on shadcn's avatar, in its sizes: the one its owner gave it, else drawn by its
 * id in the style its workspace picked (`workspaceId`, else the active one). `children` in its
 * place: one still being cut (`CropPanel`'s preview). No badge at its corner (the user, 2026-12-19).
 */
export function AgentAvatar({
  id,
  size = 'sm',
  className,
  workspaceId,
  children,
}: {
  id: string;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
  workspaceId?: string;
  children?: ReactNode;
}) {
  const avatarOf = useAgentAvatars(workspaceId);
  const src = avatarOf(id);
  return (
    <Avatar size={size} className={cn(SQUARE_AVATAR, className)}>
      {children ? (
        <span className="size-full overflow-hidden rounded-[25%]">{children}</span>
      ) : (
        // Its load state is the picture's: a new picture starts over. On a layer of its own: a drawn
        // face was drawn anew in each frame of what moves around it, half of a glide's were lost.
        <AvatarImage
          key={src}
          src={src}
          alt=""
          draggable={false}
          className="will-change-transform"
        />
      )}
    </Avatar>
  );
}
