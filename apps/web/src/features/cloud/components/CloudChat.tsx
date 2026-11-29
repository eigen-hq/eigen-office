import { aiInSentence, aiNameOf, CLOUD_TRASH_DAYS } from '@slider/shared';
import { useEffect, useEffectEvent, useMemo, useState, type ComponentProps } from 'react';
import { useCallInBackground, usePanelForCalls } from '@/features/calls';
import { ChatPanel } from '@/features/viewer';
import { useMe } from '@/lib/api';
import { AiButton } from '@/ui';
import { useCloudChat, type ChatPlace } from '../hooks/cloud-chat';
import { OPEN_CHAT_EVENT, onCloudChatClosed, type ChatAsk as Ask } from '../lib/chat-open';
import { useCloud } from '../hooks/useCloud';
import { useAiSessions } from '../hooks/ai-sessions';
import { AiSessions } from './AiSessions';

/*
 * The AI in Cloud: ✨ in the header opens a chat in a side panel over the whole height, as
 * beside a presentation's material. It finds things, names them, makes folders and tidies –
 * with the person's own rights (`services/cloud-chat.ts`); the lists follow while it works.
 * Sender has the same chat (`WorkspaceChat`): one workspace, one AI, one conversation.
 */

/** Ways in while the chat is empty – each sent as it reads. */
const STARTERS = [
  'Räum diesen Ordner auf',
  'Gib den Dateien hier passende Namen',
  'Hilf mir, eine Datei zu finden',
];
/** Where no folder is open (Sender): about the whole workspace. */
const WORKSPACE_STARTERS = [
  'Hilf mir, eine Datei zu finden',
  'Räum „Meine Dateien“ auf',
  'Erstell eine Präsentation aus meinen Dateien',
];

/** On the phone beside the computer: about what the computer shows. */
const COMPANION_STARTERS = [
  'Fass zusammen, was ich am Computer offen habe',
  'Was sollte ich hier als Nächstes tun?',
  'Finde passende Dateien dazu',
];

/**
 * ✨ in the app's header, in Cloud, Sender and Writer's and Reader's lists – and beside a document
 * or PDF that is open (`size` `sm`, as its pill's buttons) – lit while something of one's own works.
 * On Slider's start it opens that page's own chat (`onClick`, `HomeChatButton`).
 */
export function CloudChatButton({
  workspaceId,
  name,
  size,
  onClick = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT)),
}: {
  workspaceId: string;
  name?: string | undefined;
  size?: 'sm' | undefined;
  onClick?: () => void;
}) {
  const sessions = useAiSessions(workspaceId);
  return (
    <AiButton
      name={name}
      size={size}
      calling={useCallInBackground()}
      working={sessions.working}
      waiting={sessions.waiting}
      onClick={onClick}
    />
  );
}

/** The workspace of a file open in Writer or Reader, where one is among its people. */
const useMemberWorkspace = (workspaceId: string) =>
  useMe().data?.workspaces?.find((each) => each.id === workspaceId && !each.blocked) ?? null;

/**
 * ✨ beside a document or PDF that is open – no header there: in its pill, the size of the pill's
 * buttons. Its chat: `FileChat`.
 */
export function FileChatButton({ workspaceId }: { workspaceId: string }) {
  const workspace = useMemberWorkspace(workspaceId);
  if (!workspace) return null;
  return <CloudChatButton workspaceId={workspace.id} name={workspace.aiName} size="sm" />;
}

/** The same chat beside a document or PDF that is open: about that file (`fileId`). */
export function FileChat({
  workspaceId,
  ...props
}: { workspaceId: string } & Omit<ComponentProps<typeof WorkspaceChat>, 'workspace'>) {
  const workspace = useMemberWorkspace(workspaceId);
  if (!workspace) return null;
  return <WorkspaceChat workspace={workspace} {...props} />;
}

/**
 * Open while ✨ says so; an ask (from a menu) opens it and is sent. Another side panel taking its
 * place closes it (`closeCloudChat`); it opening tells that panel to close (`onOpen`).
 */
function useChatOpen(onOpen?: () => void) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    const toggle = (event: Event) => {
      const asked = event instanceof CustomEvent ? (event.detail as Ask | null) : null;
      if (!asked) return setOpen((now) => !now);
      setAsk(asked);
      setOpen(true);
    };
    window.addEventListener(OPEN_CHAT_EVENT, toggle);
    const offClosed = onCloudChatClosed(() => setOpen(false));
    return () => {
      window.removeEventListener(OPEN_CHAT_EVENT, toggle);
      offClosed();
    };
  }, []);
  const opened = useEffectEvent(() => onOpen?.());
  useEffect(() => {
    if (open) opened();
  }, [open]);
  return { open, ask, asked: () => setAsk(null), close: () => setOpen(false) };
}

type Notify = ComponentProps<typeof ChatPanel>['toast'];

/** The chat's panel, shown once ✨ was pressed; closed with ✕ or Esc, the chat stays. */
export function CloudChat() {
  const ui = useCloud();
  const { open, ask, asked, close } = useChatOpen();
  usePanelForCalls();
  if (!open) return null;
  // Asked from a menu, the chat is about that place – else about where the person is.
  const place = ask
    ? { folderId: ask.folderId ?? null, areaId: ask.areaId ?? null }
    : { folderId: ui.place.parentId ?? null, areaId: ui.place.areaId ?? null };
  return (
    <Panel
      workspace={ui.workspace}
      place={place}
      notify={(message, tone) => ui.notify(message, tone)}
      ask={ask}
      onAsked={asked}
      onClose={close}
    />
  );
}

/**
 * The same chat where no folder is open – Sender, Writer's and Reader's lists: about the whole
 * workspace; beside a document or PDF that is open (`fileId`), about that file.
 */
export function WorkspaceChat({
  workspace,
  fileId = null,
  starters = WORKSPACE_STARTERS,
  notify,
  onOpen,
}: {
  workspace: { id: string; aiName?: string | undefined };
  fileId?: string | null;
  starters?: readonly string[];
  notify: Notify;
  /** It opened: another side panel beside it closes (Writer's „Material“). */
  onOpen?: () => void;
}) {
  const { open, ask, asked, close } = useChatOpen(onOpen);
  usePanelForCalls();
  if (!open) return null;
  return (
    <Panel
      workspace={workspace}
      place={{ folderId: null, areaId: null, fileId }}
      starters={starters}
      notify={notify}
      ask={ask}
      onAsked={asked}
      onClose={close}
    />
  );
}

/**
 * The same chat on the phone beside the computer (`features/companion`): about what the
 * computer shows (`here`), opened by the companion's own field – which sends `ask` at once.
 */
export function CompanionChat({
  workspace,
  here,
  ask,
  onAsked,
  notify,
  onClose,
}: {
  workspace: { id: string; aiName?: string | undefined };
  here: string;
  ask: string | null;
  onAsked: () => void;
  notify: Notify;
  onClose: () => void;
}) {
  usePanelForCalls();
  // One object per question: the panel sends each `ask` it is given once.
  const asked = useMemo(() => (ask ? { text: ask } : null), [ask]);
  return (
    <Panel
      workspace={workspace}
      place={{ folderId: null, areaId: null, here }}
      starters={COMPANION_STARTERS}
      notify={notify}
      ask={asked}
      onAsked={onAsked}
      onClose={onClose}
    />
  );
}

function Panel({
  workspace,
  place,
  starters = STARTERS,
  notify,
  ask,
  onAsked,
  onClose,
}: {
  workspace: { id: string; aiName?: string | undefined };
  place: ChatPlace;
  starters?: readonly string[];
  notify: Notify;
  ask: Ask | null;
  onAsked: () => void;
  onClose: () => void;
}) {
  const chat = useCloudChat(workspace.id, place, (message) => notify(message, 'danger'));
  const { send, busy } = chat;
  useEffect(() => {
    if (!ask) return;
    if (busy) {
      notify('Die KI arbeitet noch. Warte, bis sie fertig ist.', 'danger');
      onAsked();
    } else void send(ask.text).finally(onAsked);
    // Once per ask.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);
  return (
    <ChatPanel
      title={aiNameOf(workspace.aiName)}
      chat={chat}
      workspaceId={workspace.id}
      keep={`cloud:${workspace.id}`}
      panel={{ 'data-cloud-panel': true }}
      intro={`${aiInSentence(workspace.aiName, true)} findet Dateien, liest hinein, benennt sie passend und räumt Ordner auf, baut und ändert Präsentationen in Slider, sieht und ändert dabei nur, was du darfst. Gelöschtes liegt ${CLOUD_TRASH_DAYS} Tage unter „Gelöscht“.`}
      starters={starters}
      sessions={<AiSessions workspaceId={workspace.id} onPicked={onClose} />}
      toast={notify}
      onClose={onClose}
    />
  );
}
