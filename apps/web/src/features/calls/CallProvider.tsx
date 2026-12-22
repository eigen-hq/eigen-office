import {
  Component,
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CallState, MeResponse } from '@slider/shared';
import { queryKeys } from '@/lib/api/keys';
import { holdReload } from '@/lib/app-version';
import {
  HAND_OVER_EVENT,
  setCallStays,
  setCallToHandOver,
  takeHandOver,
} from '@/lib/call-handover';
import { personIcon } from '@/lib/notification-icon';
import { mayNotify } from '@/lib/notify-prefs';
import { CallDock } from './components/CallDock';
import { IncomingCall } from './components/IncomingCall';
import { CallClient, type CallsSnapshot } from './lib/call-client';
import { agentPath, callPath, callTitle } from './lib/names';
import { ring, ringBack } from './lib/sounds';
import { wakeVoice } from './lib/speaker';
import { showToast } from '@/lib/toast';

interface CallsUi {
  snap: CallsSnapshot;
  client: CallClient;
  /** Opens a call's conversation (Sender, or Cloud while one is there). */
  open: (call: CallState) => void;
  /** Opens an agent (one sent off from the call) – in Cloud while one is there, else in Sender. */
  /** An agent – at one of its orders (`orderId`), else at its chat. */
  openAgent: (workspaceId: string, agentId: string, orderId?: string | null) => void;
  /** The dock fills the window. */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
}

const Context = createContext<CallsUi | null>(null);

/** The calls – `null` outside the provider (tests of single pages). */
export const useCallsOrNull = (): CallsUi | null => use(Context);

/** The calls that ring at oneself right now, the newest first. */
const ringingAt = (snap: CallsSnapshot): CallState[] =>
  [...snap.calls.values()]
    .filter(
      (call) => !!snap.me && call.ringing.includes(snap.me) && call.id !== snap.active?.callId,
    )
    .reverse();

/** One request to take a call over – the same call handed back later is a new one. */
interface HandOver {
  callId: string;
}

const toHandOver = (callId: string | null): HandOver | null => (callId ? { callId } : null);

/** A window opened by a page (presenting): it neither rings nor calls – its opener does. */
const isPopup = () => typeof window !== 'undefined' && !!window.opener;

/**
 * Calls everywhere: around the whole app (all routes, every app of the family), so a call rings
 * on whatever page is open and goes on while one moves through Cloud or Sender.
 * It reads who is signed in from the `/me` already asked for by the page – it asks for nothing
 * itself, so pages without a login stay without a stream.
 */
export function CallProvider({
  navigate,
  children,
}: {
  navigate: (to: string) => void;
  children: ReactNode;
}) {
  const [client] = useState(() => new CallClient());
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  // Read from the cache, not observed as a query: an observer without a fetch of its own (a
  // `skipToken` one) became the query's options, and every refetch of /me then failed.
  const queryClient = useQueryClient();
  const meChanged = useCallback(
    (changed: () => void) => queryClient.getQueryCache().subscribe(changed),
    [queryClient],
  );
  const me = useSyncExternalStore(meChanged, () =>
    queryClient.getQueryData<MeResponse>(queryKeys.me),
  );
  const userId = isPopup() ? null : (me?.user?.id ?? null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => client.setTell(showToast), [client]);
  useEffect(() => client.signedIn(userId), [client, userId]);
  useEffect(() => () => client.signedIn(null), [client]);
  useEffect(() => {
    const away = () => client.goingAway();
    window.addEventListener('pagehide', away);
    return () => window.removeEventListener('pagehide', away);
  }, [client]);
  // A new call opens small.
  const callId = snap.active?.callId ?? null;
  // A new release waits for the call to end – a reload would leave it.
  useEffect(() => (callId ? holdReload() : undefined), [callId]);
  // A window opened for another app from here takes this call over (`windowForApp`).
  useEffect(() => {
    setCallToHandOver(callId);
    return () => setCallToHandOver(null);
  }, [callId]);
  // The desktop app leaves the call in this tab while it would lose something taken over.
  const stays = !callId
    ? null
    : !snap.local.mic
      ? 'muted'
      : snap.local.screen || snap.local.camera
        ? 'sharing'
        : null;
  useEffect(() => {
    setCallStays(stays);
    return () => setCallStays(null);
  }, [stays]);
  // Opened to take over a call (a desktop app opened the other app's page): once this window
  // hears of it, it is joined here and the other window steps out. The desktop app names its tab
  // in front later, and again each time it comes in front – each naming is one handover.
  const [handOver, setHandOver] = useState(() => toHandOver(takeHandOver()));
  // In the task of the first render: a naming comes before it (read above) or is heard.
  useLayoutEffect(() => {
    const named = () => {
      const next = toHandOver(takeHandOver());
      if (next) setHandOver(next);
    };
    window.addEventListener(HAND_OVER_EVENT, named);
    return () => window.removeEventListener(HAND_OVER_EVENT, named);
  }, []);
  const takenOver = useRef<HandOver | null>(null);
  const toTake = handOver ? snap.calls.get(handOver.callId) : undefined;
  useEffect(() => {
    if (!toTake || takenOver.current === handOver) return;
    takenOver.current = handOver;
    void client.takeOver(toTake);
    // No click here started the sound: the first one (or a key) wakes the voices that wait.
    const wake = () => {
      wakeVoice();
      for (const audio of document.querySelectorAll<HTMLAudioElement>('audio[data-call-audio]'))
        if (audio.paused) void audio.play().catch(() => {});
    };
    window.addEventListener('pointerdown', wake, { capture: true, once: true });
    window.addEventListener('keydown', wake, { capture: true, once: true });
  }, [client, toTake, handOver]);
  const [shownCall, setShownCall] = useState(callId);
  if (shownCall !== callId) {
    setShownCall(callId);
    setExpanded(false);
  }

  const incoming = ringingAt(snap);
  const ringingHere = incoming.length > 0;
  useEffect(() => (ringingHere ? ring() : undefined), [ringingHere]);
  const active = snap.active ? snap.calls.get(snap.active.callId) : undefined;
  const waiting = !!active && active.ringing.length > 0 && active.peers.length < 2;
  useEffect(() => (waiting ? ringBack() : undefined), [waiting]);

  // Not looked at: the system says who calls (once per call, if allowed already).
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const call of incoming) {
      if (told.current.has(call.id)) continue;
      told.current.add(call.id);
      if (document.hasFocus() || typeof Notification === 'undefined') continue;
      if (!mayNotify()) continue;
      void personIcon(call.startedBy).then((icon) => {
        const note = new Notification(`${call.startedBy.name} ruft an`, {
          body:
            call.kind === 'direct'
              ? call.video
                ? 'Videoanruf'
                : 'Anruf'
              : callTitle(call, snap.me),
          icon,
          tag: `call:${call.id}`,
          requireInteraction: true,
        });
        note.addEventListener('click', () => {
          window.focus();
          note.close();
        });
      });
    }
  }, [incoming, snap.me]);

  // The call's own parts broke: hung up and said – never a call going on unseen, never one ringing
  // where it cannot be answered (declined, so its caller is not left waiting).
  const activeId = active?.id ?? null;
  const shown = [...(activeId ? [activeId] : []), ...incoming.map((call) => call.id)];
  const crashed = useCallback(
    (callIds: readonly string[]) => {
      if (callIds.length === 0) return;
      if (activeId && callIds.includes(activeId)) void client.leave();
      for (const id of callIds) if (id !== activeId) client.decline(id);
      showToast(
        activeId
          ? 'Der Anruf wurde wegen eines Fehlers beendet.'
          : 'Ein Anruf ließ sich wegen eines Fehlers nicht zeigen und wurde abgelehnt.',
        'danger',
      );
    },
    [activeId, client],
  );

  const ui = useMemo<CallsUi>(
    () => ({
      snap,
      client,
      expanded,
      setExpanded,
      open: (call) => navigate(callPath(call)),
      openAgent: (workspaceId, agentId, orderId) =>
        navigate(agentPath(workspaceId, agentId, orderId)),
    }),
    [snap, client, expanded, navigate],
  );

  return (
    <Context value={ui}>
      {children}
      <CallGuard calls={shown} onCrash={crashed}>
        {(incoming.length > 0 || active) && (
          <div className="pointer-events-none fixed right-4 bottom-18 z-50 flex w-[min(360px,calc(100vw-32px))] flex-col gap-2">
            {incoming.map((call) => (
              <IncomingCall key={call.id} call={call} />
            ))}
            {active && !expanded && <CallDock call={active} />}
          </div>
        )}
        {active && expanded && (
          <div className="fixed inset-3 z-50 flex sm:inset-6">
            <CallDock call={active} />
          </div>
        )}
      </CallGuard>
    </Context>
  );
}

/**
 * Catches what breaks in the dock or the ringing cards: the page goes on, the calls shown are hung
 * up or declined (`onCrash`). Once the calls shown change, they show again.
 */
class CallGuard extends Component<
  { calls: readonly string[]; onCrash: (callIds: readonly string[]) => void; children: ReactNode },
  { broken: boolean; key: string }
> {
  override state = { broken: false, key: this.props.calls.join(' ') };

  /** Broken stays broken for the calls it showed; any other set (or none) is shown again. */
  static getDerivedStateFromProps(
    props: { calls: readonly string[] },
    state: { broken: boolean; key: string },
  ) {
    const key = props.calls.join(' ');
    if (key === state.key) return null;
    return { broken: false, key };
  }

  static getDerivedStateFromError() {
    return { broken: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Calls: the call broke', error, info.componentStack);
    this.props.onCrash(this.props.calls);
  }

  override render() {
    return this.state.broken ? null : this.props.children;
  }
}

/** The calls of the provider around (inside it only). */
export function useCalls(): CallsUi {
  const ui = use(Context);
  if (!ui) throw new Error('useCalls outside CallProvider');
  return ui;
}
