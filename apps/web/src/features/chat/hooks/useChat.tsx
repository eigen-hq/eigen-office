import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  type AccountAuthor,
  type Author,
  type ChatChannel,
  type ChatHome,
  type Workspace,
  badgeCount,
} from '@slider/shared';
import { useNavigate } from 'react-router';
import { useWaiting } from '@/hooks/use-waiting';
import { useMe, useChatHome, useChatLive } from '@/lib/api';
import { useDraftSync } from '@/lib/drafts';
import { useNotifyAbout, useNotifyPrefs } from '@/lib/notify-prefs';
import { syncPush } from '@/lib/push';
import { routes } from '@/lib/routes';
import { showBadge, tell, worthTelling } from '../lib/notify';
import { showToast, type ShowToast } from '@/lib/toast';

/** How long „X schreibt …“ stays after the last sign. */
const TYPING_SHOWN_MS = 4500;
interface ChatUi {
  workspace: Workspace;
  me: AccountAuthor;
  home: ChatHome | undefined;
  notify: ShowToast;
  /** Who writes in a conversation right now – people, and the workspace's AI while it answers (⌘↵). */
  typingIn: (channelId: string) => Author[];
  /** The conversation on screen tells the live stream so (new messages there are read). */
  setOpenChannel: (channelId: string | null) => void;
  /** A conversation of the side bar by its id. */
  channel: (channelId: string) => ChatChannel | undefined;
  /** Where a conversation opens. */
  pathOf: (channel: ChannelPlace) => string;
  /** Where an agent's conversation opens – the agent's page. */
  agentPath: (agentId: string) => string;
  /** Where one lands once the open conversation is gone (deleted, left). */
  homePath: string;
  /** „Bereiche“ beside the workspace's own chat: the areas' people – Cloud's page. */
  /** „Post“, a mail conversation, „Postfächer“ – Cloud's page. */
  mailPath: string;
  mailThreadPath: (threadId: string) => string;
  mailAccountsPath: string;
  /** „Neues Postfach“: the add form as a page of its own. */
  newMailboxPath: string;
}

/** What says where a conversation opens. */
export type ChannelPlace = Pick<ChatChannel, 'id' | 'areaId' | 'kind'>;

const Context = createContext<ChatUi | null>(null);

/** The provider's state, `null` until one's own account is known. */
export const useChatOrNull = (): ChatUi | null => use(Context);

export function useChat(): ChatUi {
  const ui = use(Context);
  if (!ui) throw new Error('useChat outside ChatProvider');
  return ui;
}

/** Every conversation of the side bar in one list. */
export const allChannels = (home: ChatHome | undefined): ChatChannel[] =>
  home ? [...home.areas.flatMap((area) => area.channels), ...home.groups, ...home.direct] : [];

/**
 * The count on the app's icon (`badgeCount`) while the app is open; closed, a push brings it
 * (`public/sw.js`). Until all of it is known the last one stays.
 */
function AppBadge({
  workspaceId,
  userId,
  home,
}: {
  workspaceId: string;
  userId: string | undefined;
  home: ChatHome | undefined;
}) {
  const { mails, todos } = useWaiting(workspaceId, userId);
  const count =
    home && mails !== undefined && todos !== undefined ? badgeCount(home, mails, todos) : undefined;
  useEffect(() => {
    if (count !== undefined) showBadge(count);
  }, [count]);
  useEffect(() => () => showBadge(0), []);
  return null;
}

/** The chats' state under Cloud's pages, at their addresses. */
export function ChatProvider({
  workspace,
  children,
}: {
  workspace: Workspace;
  children: ReactNode;
}) {
  const pathOf = useCallback(
    (channel: ChannelPlace) => routes.cloudChatOf(workspace.id, channel),
    [workspace.id],
  );
  const me = useMe().data?.viewer.author ?? null;
  const home = useChatHome(workspace.id);
  const open = useRef<string | null>(null);
  const navigate = useNavigate();
  // Read when an event comes: the newest, not the first render's.
  const [about] = useNotifyAbout();
  const latest = useRef({ me, home: home.data, navigate, pathOf, about });
  useEffect(() => {
    latest.current = { me, home: home.data, navigate, pathOf, about };
  });
  const [typing, setTyping] = useState<Map<string, Map<string, { author: Author; until: number }>>>(
    () => new Map(),
  );
  useChatLive(workspace.id, {
    openChannel: () => open.current,
    me: () => latest.current.me,
    onMessage: (channelId, message, shown) => {
      const { me: self, home: data } = latest.current;
      const channel = allChannels(data).find((each) => each.id === channelId);
      // Looked at right now: nothing to tell.
      if (!self || !channel || (shown && document.hasFocus())) return;
      if (!worthTelling(channel, message, self, latest.current.about)) return;
      void tell(
        channel,
        message,
        () => void latest.current.navigate(latest.current.pathOf(channel)),
        workspace,
      );
    },
    onTyping: (channelId, author) =>
      setTyping((now) => {
        const next = new Map(now);
        const inChannel = new Map(next.get(channelId));
        inChannel.set(author.id, { author, until: Date.now() + TYPING_SHOWN_MS });
        next.set(channelId, inChannel);
        return next;
      }),
  });
  // What is old goes once a second while anyone writes.
  useEffect(() => {
    if (typing.size === 0) return;
    const timer = window.setInterval(() => {
      const at = Date.now();
      setTyping((now) => {
        // Nobody done: the same, or all that read the chats' state were drawn every second.
        if (
          ![...now.values()].some((people) => [...people.values()].some((one) => one.until <= at))
        )
          return now;
        const next = new Map<string, Map<string, { author: Author; until: number }>>();
        for (const [channelId, people] of now) {
          const left = new Map([...people].filter(([, each]) => each.until > at));
          if (left.size > 0) next.set(channelId, left);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [typing.size]);

  // Drafts, the same on every device: the server's list laid over this browser's, and back.
  useDraftSync(workspace.id);

  // Told while no tab is open (Web Push), as long as notifications are allowed and not silenced.
  const prefs = useNotifyPrefs();
  const pushOn = prefs.state === 'on' && !prefs.muted;
  useEffect(() => {
    void syncPush(pushOn);
  }, [pushOn]);

  const typingIn = useCallback(
    (channelId: string) =>
      [...(typing.get(channelId)?.values() ?? [])]
        .map((each) => each.author)
        .filter((author) => author.id !== me?.id),
    [typing, me?.id],
  );
  const setOpenChannel = useCallback((channelId: string | null) => {
    open.current = channelId;
  }, []);
  const data = home.data;
  const channel = useCallback(
    (channelId: string) => allChannels(data).find((each) => each.id === channelId),
    [data],
  );
  // Another one only when something in it is: every page reads it.
  const ui = useMemo<ChatUi | null>(
    () =>
      me && {
        workspace,
        me,
        home: data,
        notify: showToast,
        typingIn,
        setOpenChannel,
        channel,
        pathOf,
        agentPath: (agentId) => routes.cloudAgent(workspace.id, agentId),
        homePath: routes.cloud(workspace.id),
        mailPath: routes.cloudMail(workspace.id),
        mailThreadPath: (threadId) => routes.cloudMailThread(workspace.id, threadId),
        mailAccountsPath: routes.cloudMailAccounts(workspace.id),
        newMailboxPath: routes.cloudNewMailbox(workspace.id),
      },
    [workspace, me, data, typingIn, setOpenChannel, channel, pathOf],
  );
  return (
    <Context value={ui}>
      <AppBadge workspaceId={workspace.id} userId={me?.id} home={home.data} />
      {children}
    </Context>
  );
}
