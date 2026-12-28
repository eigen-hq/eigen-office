import type { ChatChannel } from '@slider/shared';
import { useMarkChatChannel } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { EnvelopeSimpleIcon, EnvelopeIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The menu's „Als gelesen markieren“ where something is new, else „Als ungelesen markieren“. */
export const unreadAction = (isNew: boolean, mark: (unread: boolean) => void): MenuAction => ({
  label: isNew ? t('Als gelesen markieren') : t('Als ungelesen markieren'),
  key: 'unread',
  icon: isNew ? <EnvelopeSimpleIcon /> : <EnvelopeIcon />,
  onSelect: () => mark(!isNew),
});

/**
 * The menu's „Als ungelesen markieren“ / „Als gelesen markieren“ for a conversation.
 * Open, it stays open and new (`useReadChatChannel`). No toast: the row shows it.
 */
export function useUnreadAction(workspaceId: string, notify: ShowToast) {
  const mark = useMarkChatChannel(workspaceId);
  return (channel: Pick<ChatChannel, 'id' | 'unread' | 'mentioned' | 'muted'>) =>
    unreadAction((channel.unread > 0 && !channel.muted) || channel.mentioned, (unread) =>
      mark.mutate(
        { id: channel.id, unread },
        { onError: (error) => notify(error.message, 'danger') },
      ),
    );
}
