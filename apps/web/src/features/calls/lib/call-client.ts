import {
  API_PREFIX,
  type CallEndReason,
  type CallEvent,
  type CallIceServer,
  type CallJoined,
  type CallSignal,
  type CallState,
} from '@slider/shared';
import { api, ApiError, apiRequest } from '@/lib/api-client';
import { Levels } from './levels';
import { camera, MediaRefused, microphone, screen } from './media';
import { Mesh, type RemoteMedia, type Slot, type Transport } from './mesh';
import { Sfu } from './sfu';
import { chime } from './sounds';

const RECONNECT_MS = 4000;

export interface LocalMedia {
  mic: boolean;
  camera: boolean;
  screen: boolean;
}

/** The call this tab is in. */
export interface ActiveCall {
  callId: string;
  /** Its conversation. */
  channelId: string;
  workspaceId: string;
  /** When this tab came in – the dock's clock. */
  since: number;
}

export interface CallsSnapshot {
  /** One's own user id; `null` until signed in (then there is no stream). */
  me: string | null;
  /** This tab's id in calls. */
  peerId: string;
  /** Every call one sees, by id. */
  calls: ReadonlyMap<string, CallState>;
  active: ActiveCall | null;
  /** The conversation a call is being started or joined in. */
  joining: string | null;
  local: LocalMedia;
  /** One's own camera and screen, to show oneself. */
  own: { camera: MediaStream | null; screen: MediaStream | null };
  /** What comes from each other tab of the call. */
  remote: ReadonlyMap<string, RemoteMedia>;
  /** Tabs that speak right now (one's own `peerId` too). */
  speaking: ReadonlySet<string>;
}

type Tell = (text: string, tone: 'danger') => void;

/** Why a call came to nothing; one that was simply over says nothing. */
const ENDED: Partial<Record<CallEndReason, string>> = {
  declined: 'Anruf abgelehnt',
  unanswered: 'Niemand hat abgenommen',
};

const newPeerId = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * The calls of this tab: the stream that says who calls where (open on every page while signed
 * in), the call this tab is in with its microphone, camera and screen, and the connections to
 * the others (`Mesh`). React reads it through `useSyncExternalStore`.
 */
export class CallClient {
  private snap: CallsSnapshot;
  private readonly listeners = new Set<() => void>();
  private source: EventSource | null = null;
  private timer = 0;
  private iceServers: CallIceServer[] = [];
  /** How sound and pictures travel: to each other tab, or through the server (`CallJoined.sfu`). */
  private transport: Transport | null = null;
  private readonly tracks: Record<Slot, MediaStreamTrack | null> = {
    audio: null,
    camera: null,
    screen: null,
  };
  private readonly levels = new Levels((speaking) => this.set({ speaking }));
  private tell: Tell = () => {};

  constructor(peerId = newPeerId()) {
    this.snap = {
      me: null,
      peerId,
      calls: new Map(),
      active: null,
      joining: null,
      local: { mic: false, camera: false, screen: false },
      own: { camera: null, screen: null },
      remote: new Map(),
      speaking: new Set(),
    };
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = () => this.snap;

  /** Where refusals are said, and why a call came to nothing. */
  setTell(tell: Tell) {
    this.tell = tell;
  }

  // ── Stream ─────────────────────────────────────────────────────────────

  /** Signed in as `userId` (or out: `null`): the stream follows. */
  signedIn(userId: string | null) {
    if (userId === this.snap.me) return;
    // Hung up, not only dropped here: the server would keep this tab in the call otherwise.
    this.goingAway();
    this.closeStream();
    this.set({ me: userId, calls: new Map() });
    if (userId) this.openStream();
  }

  private openStream() {
    const stream = new EventSource(
      `${API_PREFIX}/calls/live?peer=${encodeURIComponent(this.snap.peerId)}`,
      { withCredentials: true },
    );
    this.source = stream;
    stream.addEventListener('call', (message) => {
      // One event that breaks must not stop the stream – the calls after it still come.
      try {
        this.onEvent(JSON.parse((message as MessageEvent<string>).data) as CallEvent);
      } catch (error) {
        console.error('Calls: an event could not be handled', error);
      }
    });
    stream.addEventListener('error', () => {
      if (stream.readyState !== EventSource.CLOSED || this.source !== stream) return;
      this.timer = window.setTimeout(() => this.openStream(), RECONNECT_MS);
    });
  }

  private closeStream() {
    window.clearTimeout(this.timer);
    this.source?.close();
    this.source = null;
  }

  private onEvent(event: CallEvent) {
    switch (event.type) {
      case 'hello': {
        this.iceServers = event.iceServers;
        const calls = new Map(event.calls.map((call) => [call.id, call]));
        this.set({ calls });
        for (const call of calls.values()) this.leaveIfLeftBehind(call);
        const active = this.snap.active;
        // The server forgot the call (it restarted): this tab is no longer in it.
        if (active && !calls.get(active.callId)?.peers.some((p) => p.peerId === this.snap.peerId)) {
          this.teardown();
          this.tell('Die Verbindung zum Anruf ist abgerissen.', 'danger');
        }
        break;
      }
      case 'call': {
        const before = this.snap.calls.get(event.call.id);
        const calls = new Map(this.snap.calls);
        calls.set(event.call.id, event.call);
        this.set({ calls });
        this.leaveIfLeftBehind(event.call);
        const active = this.snap.active;
        if (active?.callId !== event.call.id) break;
        const here = new Set(event.call.peers.map((peer) => peer.peerId));
        if (!here.has(this.snap.peerId)) {
          // Answered elsewhere – another tab or device of one's own took the call over.
          this.teardown();
          break;
        }
        for (const peer of before?.peers ?? []) {
          if (here.has(peer.peerId)) continue;
          this.transport?.drop(peer.peerId);
          chime(false);
        }
        const came = event.call.peers.filter(
          (peer) =>
            peer.peerId !== this.snap.peerId &&
            !before?.peers.some((old) => old.peerId === peer.peerId),
        );
        if (came.length > 0) chime(true);
        this.listen();
        break;
      }
      case 'ended': {
        const calls = new Map(this.snap.calls);
        calls.delete(event.callId);
        this.set({ calls });
        if (this.snap.active?.callId === event.callId) {
          this.teardown();
          const why = ENDED[event.reason];
          if (why) this.tell(why, 'danger');
        }
        break;
      }
      case 'signal':
        if (this.snap.active?.callId === event.callId && this.transport instanceof Mesh)
          void this.transport.handle(event.from, event.signal);
        break;
    }
  }

  // ── A call ─────────────────────────────────────────────────────────────

  /** Starts a call in a conversation or joins the one running there (with the camera: `video`). */
  join(channelId: string, { video }: { video: boolean }) {
    if (this.snap.active?.channelId === channelId) return;
    return this.enter(channelId, `/chat/channels/${channelId}/call`, { video });
  }

  /** Answers a call that rings here. */
  answer(call: CallState, { video }: { video: boolean }) {
    return this.join(call.channelId, { video });
  }

  /**
   * Takes over a call one is in with another window (one opened for another app): joined here by
   * its conversation; the server hands the other window's place over, the call goes on.
   */
  takeOver(call: CallState) {
    if (this.snap.active?.callId === call.id) return;
    return this.answer(call, { video: false });
  }

  private async enter(key: string, path: string, { video }: { video: boolean }) {
    if (this.snap.joining) return;
    this.set({ joining: key });
    try {
      if (this.snap.active) await this.leave();
      const mic = await microphone().catch((error: unknown) => {
        // Without a microphone one still hears and sees the others.
        if (error instanceof MediaRefused && error.message) this.tell(error.message, 'danger');
        return null;
      });
      const cam = video
        ? await camera().catch((error: unknown) => {
            if (error instanceof MediaRefused && error.message) this.tell(error.message, 'danger');
            return null;
          })
        : null;
      let joined: CallJoined;
      try {
        joined = await api.post<CallJoined>(path, {
          peerId: this.snap.peerId,
          video: !!cam,
          mic: !!mic,
        });
      } catch (error) {
        mic?.stop();
        cam?.stop();
        throw error;
      }
      this.iceServers = joined.iceServers;
      this.tracks.audio = mic;
      this.tracks.camera = cam;
      const sfu = joined.sfu
        ? new Sfu({ onChange: () => this.onMedia(), onLost: () => this.lost(joined.call.id) })
        : null;
      const mesh = sfu
        ? null
        : new Mesh({
            iceServers: this.iceServers,
            send: (to, signal) => this.signal(to, signal),
            onChange: () => this.onMedia(),
          });
      this.transport = sfu ?? mesh;
      this.transport?.setTrack('audio', mic);
      this.transport?.setTrack('camera', cam);
      const calls = new Map(this.snap.calls);
      calls.set(joined.call.id, joined.call);
      this.set({
        calls,
        active: {
          callId: joined.call.id,
          channelId: joined.call.channelId,
          workspaceId: joined.call.workspaceId,
          since: Date.now(),
        },
        local: { mic: !!mic, camera: !!cam, screen: false },
        own: { camera: cam ? new MediaStream([cam]) : null, screen: null },
      });
      for (const peerId of mesh ? joined.connectTo : []) mesh?.connect(peerId);
      if (sfu && joined.sfu) {
        sfu.start(joined.sfu).catch(() => {
          if (this.transport !== sfu) return;
          this.tell('Die Verbindung zum Anruf ließ sich nicht aufbauen.', 'danger');
          void this.leave();
        });
      }
      this.listen();
    } catch (error) {
      this.tell(
        error instanceof ApiError ? error.message : 'Der Anruf ließ sich nicht starten.',
        'danger',
      );
    } finally {
      this.set({ joining: null });
    }
  }

  /** Rings a member of the workspace into this conversation's call. */
  async invite(userId: string) {
    const active = this.snap.active;
    if (!active) return;
    try {
      const call = await api.post<CallState>(`/calls/${active.callId}/invite`, {
        peerId: this.snap.peerId,
        userId,
      });
      const calls = new Map(this.snap.calls);
      calls.set(call.id, call);
      this.set({ calls });
    } catch (error) {
      this.tell(
        error instanceof ApiError ? error.message : 'Die Person ließ sich nicht dazuholen.',
        'danger',
      );
    }
  }

  /**
   * The server still has this tab in a call this tab is not in (its call was dropped here – an
   * error, a page part loaded anew – without hanging up): it hangs up there too, so no call goes
   * on with nobody in it.
   */
  private leaveIfLeftBehind(call: CallState) {
    if (!call.peers.some((peer) => peer.peerId === this.snap.peerId)) return;
    if (this.snap.active?.callId === call.id || this.snap.joining) return;
    void api.post(`/calls/${call.id}/leave`, { peerId: this.snap.peerId }).catch(() => {});
  }

  /** Hangs up. */
  async leave() {
    const active = this.snap.active;
    if (!active) return;
    this.teardown();
    await api.post(`/calls/${active.callId}/leave`, { peerId: this.snap.peerId }).catch(() => {});
  }

  /**
   * The tab closes or loads anew: it leaves at once, so the others do not wait for a stream the
   * server only notices gone at its next heartbeat. `keepalive` lets the request outlive the page.
   */
  goingAway() {
    const callId = this.snap.active?.callId;
    if (!callId) return;
    void apiRequest(`/calls/${callId}/leave`, {
      method: 'POST',
      body: { peerId: this.snap.peerId },
      keepalive: true,
    }).catch(() => {});
    this.teardown();
  }

  /** Says no to a call that rings here. */
  decline(callId: string) {
    // At once on screen; the server tells everyone else.
    const call = this.snap.calls.get(callId);
    if (call && this.snap.me) {
      const calls = new Map(this.snap.calls);
      calls.set(callId, { ...call, ringing: call.ringing.filter((id) => id !== this.snap.me) });
      this.set({ calls });
    }
    void api.post(`/calls/${callId}/decline`, {}).catch(() => {});
  }

  toggleMic() {
    const track = this.tracks.audio;
    if (!this.snap.active) return;
    if (!track) {
      void microphone()
        .then((mic) => {
          if (!this.snap.active) return mic.stop();
          this.tracks.audio = mic;
          this.transport?.setTrack('audio', mic);
          this.media({ mic: true });
          this.listen();
        })
        .catch((error: unknown) => {
          if (error instanceof MediaRefused && error.message) this.tell(error.message, 'danger');
        });
      return;
    }
    track.enabled = !this.snap.local.mic;
    this.media({ mic: track.enabled });
  }

  async toggleCamera() {
    if (!this.snap.active) return;
    if (this.snap.local.camera) {
      this.tracks.camera?.stop();
      this.tracks.camera = null;
      this.transport?.setTrack('camera', null);
      this.set({ own: { ...this.snap.own, camera: null } });
      this.media({ camera: false });
      return;
    }
    try {
      const track = await camera();
      if (!this.snap.active) return track.stop();
      this.tracks.camera = track;
      this.transport?.setTrack('camera', track);
      this.set({ own: { ...this.snap.own, camera: new MediaStream([track]) } });
      this.media({ camera: true });
    } catch (error) {
      if (error instanceof MediaRefused && error.message) this.tell(error.message, 'danger');
    }
  }

  async toggleScreen() {
    if (!this.snap.active) return;
    if (this.snap.local.screen) return this.stopScreen();
    try {
      const track = await screen();
      if (!this.snap.active) return track.stop();
      this.tracks.screen = track;
      // Stopped from the browser's own bar („Freigabe beenden“).
      track.addEventListener('ended', () => {
        if (this.tracks.screen === track) this.stopScreen();
      });
      this.transport?.setTrack('screen', track);
      this.set({ own: { ...this.snap.own, screen: new MediaStream([track]) } });
      this.media({ screen: true });
    } catch (error) {
      if (error instanceof MediaRefused && error.message) this.tell(error.message, 'danger');
    }
  }

  private stopScreen() {
    this.tracks.screen?.stop();
    this.tracks.screen = null;
    this.transport?.setTrack('screen', null);
    this.set({ own: { ...this.snap.own, screen: null } });
    this.media({ screen: false });
  }

  /** Tells everyone what is on (their tiles follow) – at once here. */
  private media(change: Partial<LocalMedia>) {
    const active = this.snap.active;
    if (!active) return;
    const local = { ...this.snap.local, ...change };
    this.set({ local });
    void api
      .post<CallState>(`/calls/${active.callId}/media`, { peerId: this.snap.peerId, ...local })
      .catch(() => {});
  }

  private signal(to: string, signal: CallSignal) {
    const active = this.snap.active;
    if (!active) return;
    void api
      .post(`/calls/${active.callId}/signal`, { from: this.snap.peerId, to, signal })
      .catch(() => {});
  }

  private onMedia() {
    if (!this.transport) return;
    this.set({ remote: this.transport.media() });
    this.listen();
  }

  /** The way to the server's forwarding broke for good: out of the call, said once. */
  private lost(callId: string) {
    if (this.snap.active?.callId !== callId) return;
    this.tell('Die Verbindung zum Anruf ist abgerissen.', 'danger');
    void this.leave();
  }

  /** Whose voices to listen to for „speaks“. */
  private listen() {
    const voices = new Map<string, MediaStream | null>();
    for (const [peerId, media] of this.snap.remote) voices.set(peerId, media.audio);
    this.levels.set(this.reuseOwnVoice(voices));
  }

  private ownVoice: MediaStream | null = null;
  /** The own voice keeps its stream object while the track stays – heard once, not anew. */
  private reuseOwnVoice(voices: Map<string, MediaStream | null>) {
    const track = this.tracks.audio;
    if (!track) {
      this.ownVoice = null;
      return voices;
    }
    if (this.ownVoice?.getAudioTracks()[0] !== track) this.ownVoice = new MediaStream([track]);
    voices.set(this.snap.peerId, this.ownVoice);
    return voices;
  }

  /** Everything of this tab's call goes: tracks stop, connections close. */
  private teardown() {
    this.transport?.close();
    this.transport = null;
    for (const slot of ['audio', 'camera', 'screen'] as const) {
      this.tracks[slot]?.stop();
      this.tracks[slot] = null;
    }
    this.levels.close();
    this.ownVoice = null;
    this.set({
      active: null,
      local: { mic: false, camera: false, screen: false },
      own: { camera: null, screen: null },
      remote: new Map(),
      speaking: new Set(),
    });
  }

  private set(change: Partial<CallsSnapshot>) {
    this.snap = { ...this.snap, ...change };
    for (const listener of this.listeners) listener();
  }
}
