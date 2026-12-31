import {
  Component,
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { UNSAFE_PortalProvider } from 'react-aria';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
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
import { mayNotify, useNotifyAbout } from '@/lib/notify-prefs';
import { CallDock } from './components/CallDock';
import { CallAudio } from './components/CallTile';
import { FloatingCall } from './components/FloatingCall';
import { IncomingCall } from './components/IncomingCall';
import { hasCallWindow, useCallWindow } from './hooks/useCallWindow';
import { CallClient, type CallsSnapshot } from './lib/call-client';
import { callPagePath, callPath, callTitle } from './lib/names';
import { CallPlacesContext, useCallPlaces } from './lib/places';
import { ring, ringBack } from './lib/sounds';
import { showToast } from '@/lib/toast';
import { t } from '@/lib/i18n';

interface CallsUi {
  snap: CallsSnapshot;
  client: CallClient;
  /** Opens a call's conversation (in Cloud). */
  open: (call: CallState) => void;
  /** Opens the page of the call one is in: there it is large. */
  enlarge: () => void;
  /** The call one is in while it stands in the page – not floating, not in a window of its own. */
  docked: CallState | null;
  /** Whether it stands in the head of its conversation, its buttons there too. */
  inHead: boolean;
  /** Lets it float freely: in a window of its own, else (no such browser) over the page. */
  float: () => void;
  /** Back to its place in the page; `null` where it has none or stands there. */
  dock: (() => void) | null;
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

/** How long a call has no place in the page before it floats, in ms. */
const PLACE_GONE_MS = 100;

/** One request to take a call over – the same call handed back later is a new one. */
interface HandOver {
  callId: string;
}

const toHandOver = (callId: string | null): HandOver | null => (callId ? { callId } : null);

/** A window opened by a page: it neither rings nor calls – its opener does. */
const isPopup = () => typeof window !== 'undefined' && !!window.opener;

/**
 * Calls everywhere: around the whole app (all routes), so a call rings
 * on whatever page is open and goes on while one moves through Cloud.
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
  // Told after the render, not in it: a page making its queries as it renders tells the cache too.
  const meChanged = useCallback(
    (changed: () => void) =>
      queryClient.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
    [queryClient],
  );
  const me = useSyncExternalStore(meChanged, () =>
    queryClient.getQueryData<MeResponse>(queryKeys.me),
  );
  const userId = isPopup() ? null : (me?.user?.id ?? null);
  const [places, setPlace] = useCallPlaces();
  const { own, open: openWindow } = useCallWindow();
  /** Let float over the page by hand, though it has a place there. */
  const [loose, setLoose] = useState(false);
  /** Its window opened by itself, for want of a place – and goes once there is one. */
  const [byItself, setByItself] = useState(false);
  /** That window closed by hand: it does not come again until the call had a place. */
  const [turnedDown, setTurnedDown] = useState(false);

  useEffect(() => client.setTell(showToast), [client]);
  useEffect(() => client.signedIn(userId), [client, userId]);
  useEffect(() => () => client.signedIn(null), [client]);
  useEffect(() => {
    const away = () => client.goingAway();
    window.addEventListener('pagehide', away);
    return () => window.removeEventListener('pagehide', away);
  }, [client]);
  const callId = snap.active?.callId ?? null;
  // A new release waits for the call to end – a reload would leave it.
  useEffect(() => (callId ? holdReload() : undefined), [callId]);
  // The desktop app reads here which call this page is in, to hand it to another of its tabs
  // (`desktop/tabs.mjs`).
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
      for (const audio of document.querySelectorAll<HTMLAudioElement>('audio[data-call-audio]'))
        if (audio.paused) void audio.play().catch(() => {});
    };
    window.addEventListener('pointerdown', wake, { capture: true, once: true });
    window.addEventListener('keydown', wake, { capture: true, once: true });
  }, [client, toTake, handOver]);
  const [shownCall, setShownCall] = useState(callId);
  if (shownCall !== callId) {
    setShownCall(callId);
    setLoose(false);
    setTurnedDown(false);
  }

  const incoming = ringingAt(snap);
  const ringingHere = incoming.length > 0;
  useEffect(() => (ringingHere ? ring() : undefined), [ringingHere]);
  const active = snap.active ? snap.calls.get(snap.active.callId) : undefined;
  const waiting = !!active && active.ringing.length > 0 && active.peers.length < 2;
  useEffect(() => (waiting ? ringBack() : undefined), [waiting]);

  // Not looked at: the system says who calls (once per call, if allowed already).
  const [{ calls: callsRing }] = useNotifyAbout();
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const call of incoming) {
      if (told.current.has(call.id)) continue;
      told.current.add(call.id);
      if (document.hasFocus() || typeof Notification === 'undefined') continue;
      if (!callsRing || !mayNotify()) continue;
      void personIcon(call.startedBy).then((icon) => {
        const note = new Notification(t('{{name}} ruft an', { name: call.startedBy.name }), {
          body:
            call.kind === 'direct'
              ? call.video
                ? t('Videoanruf')
                : t('Anruf')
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
  }, [incoming, snap.me, callsRing]);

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
          ? t('Der Anruf wurde wegen eines Fehlers beendet.')
          : t('Ein Anruf ließ sich wegen eines Fehlers nicht zeigen und wurde abgelehnt.'),
        'danger',
      );
    },
    [activeId, client],
  );

  // Small it stands in the page: in the head of its own conversation (the user, 2026-12-31), else over
  // „Neue Gruppe“ in the list's column, on a page without one at the side bar's foot. Neither there
  // (the bar folded): it floats, in a window of its own where the browser has them (the user,
  // 2026-12-22). Large it is a page of its own, one below the conversation (the user, 2026-12-31).
  const listPlace = places.column ?? places.bar;
  const placed = !!(places.head ?? places.page ?? listPlace);
  if (placed && turnedDown) setTurnedDown(false);
  const [had, setHad] = useState(own);
  if (had !== own) {
    setHad(own);
    if (!own && byItself) {
      setByItself(false);
      if (!placed) setTurnedDown(true);
    }
  }
  const homeless = !!callId && !placed && !own && !turnedDown;
  useEffect(() => {
    if (!homeless || !hasCallWindow()) return;
    // From one page to the next the places go and come: only what stays away counts.
    const timer = window.setTimeout(() => {
      // Only right after a click (folding the bar, a link) does the browser open one.
      if (!navigator.userActivation?.isActive) return;
      setByItself(true);
      void openWindow();
    }, PLACE_GONE_MS);
    return () => window.clearTimeout(timer);
  }, [homeless, openWindow]);
  const windowDone = !!own && (!callId || (byItself && placed));
  useEffect(() => {
    if (windowDone) own?.close();
  }, [windowDone, own]);

  // Its page opened: it stands there, wherever it floated.
  const { page } = places;
  const [hadPage, setHadPage] = useState(page);
  if (hadPage !== page) {
    setHadPage(page);
    if (page) setLoose(false);
  }
  const closeWindow = useEffectEvent(() => own?.close());
  useEffect(() => {
    if (page) closeWindow();
  }, [page]);

  const inPage = active && !own && !loose ? active : null;
  const docked = page ? null : inPage;
  const inHead = !!docked && !!places.head;
  const ui = useMemo<CallsUi>(
    () => ({
      snap,
      client,
      // Also while its own page still goes: the head of the next one stands grown from the start.
      docked: inPage,
      inHead,
      enlarge: () => {
        if (active) navigate(callPagePath(active));
      },
      float: () => {
        // From its page back to the conversation: there is nothing left on it.
        if (page && active) navigate(callPath(active));
        if (hasCallWindow()) {
          setByItself(false);
          void openWindow();
        } else setLoose(true);
      },
      dock: loose && placed ? () => setLoose(false) : null,
      open: (call) => navigate(callPath(call)),
    }),
    [snap, client, inPage, inHead, active, page, navigate, openWindow, loose, placed],
  );

  const ringingCards = incoming.map((call) => <IncomingCall key={call.id} call={call} />);
  const inPlace = !!docked && placed;
  const floats = !!active && !own && (loose || !placed);
  return (
    <Context value={ui}>
      <CallPlacesContext value={setPlace}>{children}</CallPlacesContext>
      <CallGuard calls={shown} onCrash={crashed}>
        {/* Apart from where the call shows: the voices go on as it moves. */}
        {active &&
          [...snap.remote].map(([peerId, media]) =>
            media.audio ? <CallAudio key={peerId} stream={media.audio} /> : null,
          )}
        {inPage && page && createPortal(<CallDock call={inPage} look="page" />, page)}
        {docked && places.head && createPortal(<CallDock call={docked} look="head" />, places.head)}
        {listPlace &&
          ((inPlace && !inHead) || ringingCards.length > 0) &&
          createPortal(
            <>
              {ringingCards}
              {active && inPlace && !inHead && (
                // Eight of the list's rows high (the user, 2026-12-22).
                <div className="flex min-h-71 flex-col">
                  <CallDock call={active} look="small" />
                </div>
              )}
            </>,
            listPlace,
          )}
        {(floats || (!listPlace && ringingCards.length > 0)) && (
          <div className="pointer-events-none fixed right-4 bottom-[calc(4.5rem+var(--app-foot))] z-50 flex w-[min(320px,calc(100vw-32px))] flex-col gap-2">
            {!listPlace && ringingCards}
            {floats && (
              <FloatingCall>
                <CallDock call={active} look="small" />
              </FloatingCall>
            )}
          </div>
        )}
        {active &&
          own &&
          createPortal(
            // What its parts open (a tooltip) opens there too, not in the page.
            <UNSAFE_PortalProvider getContainer={() => own.document.body}>
              <div className="flex h-dvh flex-col">
                <CallDock call={active} look="window" />
              </div>
            </UNSAFE_PortalProvider>,
            own.document.body,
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
