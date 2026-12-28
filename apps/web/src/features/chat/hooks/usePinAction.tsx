import type { ChatPinKind } from '@slider/shared';
import { usePinChat } from '@/lib/api';
import { type MenuAction } from '@/components/action-menu';
import type { ShowToast } from '@/lib/toast';
import { PushPinIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * The menu's „Anpinnen“ / „Lösen“ for a chat or a mail – label and icon as a Cloud folder's;
 * no toast, the row moves. A refusal toasts.
 */
export function usePinAction(workspaceId: string, notify: ShowToast) {
  const pin = usePinChat(workspaceId);
  return (kind: ChatPinKind, id: string, pinnedAt: string | null | undefined): MenuAction => ({
    label: pinnedAt ? t('Lösen') : t('Anpinnen'),
    icon: <PushPinIcon />,
    onSelect: () =>
      pin.mutate(
        { kind, id, pinned: !pinnedAt },
        { onError: (error) => notify(error.message, 'danger') },
      ),
  });
}
