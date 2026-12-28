import type { MailboxCover } from '@slider/shared';
import { useCoverActions } from '@/components/cover-actions';
import { usePeopleCovers, useSetOwnCover } from '@/lib/api';
import type { ShowToast } from '@/lib/toast';
import { DEFAULT_COVER } from '../components/mail/MailboxCover';

/**
 * One's own picture over the chat with one, as the others see it, and what changes it – in
 * „Einstellungen › Profil“ and in the chat with oneself. `cover`: the banner the menu is on, else
 * the picked one, else the default; `null` while it loads.
 */
export function useOwnCover(workspaceId: string, userId: string, notify: ShowToast) {
  const { data: covers, isPending } = usePeopleCovers(workspaceId);
  const set = useSetOwnCover(workspaceId, userId);
  const { preview, ...menu } = useCoverActions(!!covers?.[userId], (choice) =>
    set.mutate(
      {
        file: choice && 'file' in choice ? choice.file : null,
        ...(choice && 'preset' in choice && { preset: choice.preset }),
      },
      { onError: (error) => notify(error.message, 'danger') },
    ),
  );
  const cover: MailboxCover | null =
    preview ?? (isPending ? null : (covers?.[userId] ?? DEFAULT_COVER));
  // A banner shows at once, an upload once the server has drawn it.
  return { ...menu, cover, uploading: set.isPending && !!set.variables.file };
}
