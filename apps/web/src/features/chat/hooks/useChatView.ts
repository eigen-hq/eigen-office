import { useLocation } from 'react-router';

type ChatView = 'chat' | 'files';

/** The address's mark for a chat's „Dateien“ (`?ansicht=dateien`); without it, the chat. */
const VIEW_PARAM = 'ansicht';

/**
 * Which of a chat's two views is open – the chat or its „Dateien“ – and the address of each.
 * In the address, so back goes back and a reload stays. `enabled: false`: always the chat.
 */
export function useChatView(enabled = true) {
  const { pathname, search } = useLocation();
  const view: ChatView =
    enabled && new URLSearchParams(search).get(VIEW_PARAM) === 'dateien' ? 'files' : 'chat';
  const href = (to: ChatView) => {
    const next = new URLSearchParams(search);
    if (to === 'files') next.set(VIEW_PARAM, 'dateien');
    else next.delete(VIEW_PARAM);
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };
  return { view, href };
}
