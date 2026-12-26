import type { AccountAuthor } from '@slider/shared';
import { useOnlineMembers } from '@/lib/api';
import { AvatarBadge } from '@/components/ui/avatar';
import { UserAvatar, type AvatarSize } from '@/components/user-avatar';

/**
 * Someone one writes with, and whether they are in the workspace right now: shadcn's avatar badge
 * on the face (the header's heartbeat, `useOnlineMembers` – nothing asked twice).
 */
export function PersonFace({
  person,
  size,
  workspaceId,
}: {
  person: AccountAuthor;
  size: AvatarSize;
  workspaceId: string;
}) {
  const online = useOnlineMembers(workspaceId).data?.some((each) => each.id === person.id);
  return (
    <UserAvatar author={person} size={size}>
      {online && <AvatarBadge role="img" aria-label="Online" title="Online" />}
    </UserAvatar>
  );
}
