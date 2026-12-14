import type { ChannelPlace } from '@/features/sender';
import { routes } from '@/lib/routes';

/** Where a conversation opens in Cloud: an area's channels are its „Chat“, people and groups under the areas. */
export const cloudChatPath = (workspaceId: string, channel: ChannelPlace) =>
  channel.areaId
    ? routes.cloudAreaChat(
        workspaceId,
        channel.areaId,
        channel.kind === 'area' ? undefined : channel.id,
      )
    : routes.cloudChat(workspaceId, channel.id);
