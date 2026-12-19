import { useOnlineMembers } from '@/lib/api';
import { useActiveWorkspace } from '../hooks/useWorkspace';
import { AvatarStack } from '@/components/user-avatar';

/**
 * Who else of the active workspace is online right now: their avatars right of the workspace
 * switcher in the header, at most four and then „+n“. Nothing while you're alone.
 */
export function OnlineMembers() {
  const workspace = useActiveWorkspace();
  // A blocked workspace answers 403 to everything but leaving: nobody to ask about.
  const { data: people = [] } = useOnlineMembers(
    workspace && !workspace.blocked ? workspace.id : null,
  );
  if (people.length === 0) return null;
  return (
    <AvatarStack
      authors={people}
      size="default"
      max={4}
      interactive
      className="shrink-0 max-sm:hidden"
    />
  );
}
