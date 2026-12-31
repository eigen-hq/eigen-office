import { groupName, type CallState } from '@slider/shared';
import { routes } from '@/lib/routes';

/** A call's name as one sees it: the other person, the group, the area or „#channel“. */
export function callTitle(call: CallState, me: string | null): string {
  if (call.kind === 'direct') {
    const other = call.people.find((person) => person.id !== me);
    return other?.name ?? call.startedBy.name;
  }
  if (call.kind !== 'group') return call.title;
  return groupName(
    call.title,
    call.people.filter((person) => person.id !== me),
  );
}

/** Where its conversation opens. */
export function callPath(call: CallState): string {
  return call.areaId
    ? routes.cloudAreaChat(call.workspaceId, call.areaId, call.channelId)
    : routes.cloudChat(call.workspaceId, call.channelId);
}

/** Its own page, one below the conversation. */
export function callPagePath(call: CallState): string {
  return call.areaId
    ? routes.cloudAreaCall(call.workspaceId, call.areaId)
    : routes.cloudChatCall(call.workspaceId, call.channelId);
}

/** `4:07`, `1:02:33` – how long one is in the call. */
export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}
