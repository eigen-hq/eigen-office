import { useAgentAvatars } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { markRadius } from '@/lib/mark-radius';

/**
 * An agent's own picture – a rounded square, as a person's and an area's (`markRadius`) – in
 * the style its workspace picked (`workspaceId`, else the active one). `working`: ringed in
 * shadcn's primary.
 */
export function AgentAvatar({
  id,
  size = 36,
  className,
  workspaceId,
  working = false,
}: {
  id: string;
  size?: number;
  className?: string;
  workspaceId?: string;
  working?: boolean;
}) {
  const avatarOf = useAgentAvatars(workspaceId);
  if (!working) {
    return (
      <img
        src={avatarOf(id)}
        alt=""
        draggable={false}
        data-mark=""
        className={cn('shrink-0 bg-muted object-cover', className)}
        style={{ width: size, height: size, borderRadius: markRadius(size) }}
      />
    );
  }
  return (
    <span
      data-mark=""
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: size, height: size, borderRadius: markRadius(size) }}
    >
      <img
        src={avatarOf(id)}
        alt=""
        draggable={false}
        className="relative size-full rounded-[inherit] bg-muted object-cover ring-2 ring-primary"
      />
      <span className="sr-only">Arbeitet</span>
    </span>
  );
}
