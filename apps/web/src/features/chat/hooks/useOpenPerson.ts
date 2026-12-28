import { useNavigate } from 'react-router';
import { useOpenChatDirect } from '@/lib/api';
import { useChat } from './useChat';

/**
 * A colleague: their chat. Made at first use where there is none yet.
 */
export function useOpenPerson() {
  const ui = useChat();
  const navigate = useNavigate();
  const openDirect = useOpenChatDirect(ui.workspace.id);
  return (userId: string) => {
    const go = (path: string) => void navigate(path);
    const known = ui.home?.direct.find((each) => each.person?.id === userId);
    if (known) return go(ui.pathOf(known));
    if (openDirect.isPending) return;
    openDirect.mutate(userId, {
      onSuccess: (channel) => go(ui.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
    });
  };
}
