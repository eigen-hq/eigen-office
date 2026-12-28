import type { ChatChannel } from '@slider/shared';
import { useMuteChatChannel } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { BellIcon, BellSlashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * The menu's „Stummschalten“ / „Laut schalten“ for a conversation, beside „Anpinnen“: no count
 * on the app's icon, no notification – „@“ with one's name still tells. No toast: the row dims.
 */
export function useMuteAction(workspaceId: string, notify: ShowToast) {
  const mute = useMuteChatChannel(workspaceId);
  return (channel: Pick<ChatChannel, 'id' | 'muted'>): MenuAction => ({
    label: channel.muted ? t('Laut schalten') : t('Stummschalten'),
    key: 'mute',
    icon: channel.muted ? <BellIcon /> : <BellSlashIcon />,
    onSelect: () =>
      mute.mutate(
        { id: channel.id, muted: !channel.muted },
        { onError: (error) => notify(error.message, 'danger') },
      ),
  });
}
