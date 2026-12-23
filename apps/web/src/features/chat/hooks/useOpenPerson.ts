import { useNavigate } from 'react-router';
import { useOpenChatDirect } from '@/lib/api';
import { CLOUD_PROFILE_PARAM } from '@/lib/routes';
import { useChat } from './useChat';

/**
 * A colleague: their chat – with their profile beside it (`ProfilePanel`) where `profile` – as the
 * people's page opens them (`PeopleDirectory`). Made at first use where there is none yet.
 */
export function useOpenPerson() {
  const ui = useChat();
  const navigate = useNavigate();
  const openDirect = useOpenChatDirect(ui.workspace.id);
  return (userId: string, profile: boolean) => {
    const go = (path: string) =>
      void navigate(profile ? `${path}?${CLOUD_PROFILE_PARAM}=person:${userId}` : path);
    const known = ui.home?.direct.find((each) => each.person?.id === userId);
    if (known) return go(ui.pathOf(known));
    if (openDirect.isPending) return;
    openDirect.mutate(userId, {
      onSuccess: (channel) => go(ui.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
}
