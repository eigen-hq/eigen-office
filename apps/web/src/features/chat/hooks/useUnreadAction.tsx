import type { ChatChannel } from '@slider/shared';
import { useMarkChatChannel } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import { EnvelopeSimpleIcon, EnvelopeIcon } from '@phosphor-icons/react';

/**
 * The menu's „Als ungelesen markieren“ / „Als gelesen markieren“ for a conversation – as a mail's.
 * Open, it stays open and new (`useReadChatChannel`). No toast: the row shows it.
 */
export function useUnreadAction(
  workspaceId: string,
  notify: (message: string, tone: 'danger') => void,
) {
  const mark = useMarkChatChannel(workspaceId);
  return (channel: Pick<ChatChannel, 'id' | 'unread' | 'mentioned' | 'muted'>): MenuAction => {
    const fail = (error: Error) => notify(error.message, 'danger');
    return (channel.unread > 0 && !channel.muted) || channel.mentioned
      ? {
          label: 'Als gelesen markieren',
          key: 'unread',
          icon: <EnvelopeSimpleIcon />,
          onSelect: () => mark.mutate({ id: channel.id, unread: false }, { onError: fail }),
        }
      : {
          label: 'Als ungelesen markieren',
          key: 'unread',
          icon: <EnvelopeIcon />,
          onSelect: () => mark.mutate({ id: channel.id, unread: true }, { onError: fail }),
        };
  };
}
