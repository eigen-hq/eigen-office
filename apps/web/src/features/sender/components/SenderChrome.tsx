import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useMailThreads } from '@/lib/api';
import { allChannels, useSenderOrNull } from '../hooks/useSender';
import { isNewKind } from '../lib/new';

/** „(3) “ before a tab's title. */
const COUNT_PREFIX = /^\(\d+\) /;

/**
 * The tab says how much is unread, as long as Sender is open: „(3) “ before the page's own title,
 * kept there as pages set theirs.
 */
function useUnreadTitle(count: number) {
  useEffect(() => {
    const put = () => {
      const bare = document.title.replace(COUNT_PREFIX, '');
      const next = count > 0 ? `(${count}) ${bare}` : bare;
      if (document.title !== next) document.title = next;
    };
    put();
    // The head, not one <title>: pages put their own in (React's `<title>`), one in place of another.
    const watch = new MutationObserver(put);
    watch.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => {
      watch.disconnect();
      document.title = document.title.replace(COUNT_PREFIX, '');
    };
  }, [count]);
}

/** What Sender's desktop app's menu says (`desktop/sender/main.mjs`): „Neue Gruppe …“ and the like. */
const DESKTOP_EVENT = 'sender:desktop';

/** The app's menu opens what „Neu“ opens – a new channel in the area of the one open. */
function useDesktopMenu() {
  const ui = useSenderOrNull();
  const navigate = useNavigate();
  const location = useLocation();
  const latest = useRef({ ui, location, navigate });
  useEffect(() => {
    latest.current = { ui, location, navigate };
  });
  useEffect(() => {
    const onAction = (event: Event) => {
      const kind = (event as CustomEvent<unknown>).detail;
      const { ui: now, navigate: go } = latest.current;
      if (!now || typeof kind !== 'string' || !isNewKind(kind)) return;
      void go(now.newPath(kind));
    };
    window.addEventListener(DESKTOP_EVENT, onAction);
    return () => window.removeEventListener(DESKTOP_EVENT, onAction);
  }, []);
}

const unreadOf = (home: Parameters<typeof allChannels>[0]) =>
  allChannels(home).reduce((sum, channel) => sum + channel.unread, 0) +
  (home?.agents.reduce((sum, agent) => sum + agent.unread, 0) ?? 0);

/**
 * What Sender has on top of Cloud's pages (`CloudLayout` under `/nachrichten`): the tab's title
 * with what is unread – the chats' and the mails' (spam aside) – and its desktop app's menu.
 */
export function SenderChrome() {
  const ui = useSenderOrNull();
  useDesktopMenu();
  return ui ? <Unread workspaceId={ui.workspace.id} chats={unreadOf(ui.home)} /> : null;
}

function Unread({ workspaceId, chats }: { workspaceId: string; chats: number }) {
  const threads = useMailThreads(workspaceId).data ?? [];
  useUnreadTitle(chats + threads.reduce((sum, each) => sum + (each.spam ? 0 : each.unread), 0));
  return null;
}
