import { createHmac, randomUUID } from 'node:crypto';
import {
  CALL_RING_MS,
  MAX_CALL_PEERS,
  MAX_SFU_CALL_PEERS,
  type AccountAuthor,
  type CallEndReason,
  type CallEvent,
  type CallIceServer,
  type CallJoined,
  type CallPeer,
  type CallSignal,
  type CallState,
  type ChatChannelKind,
} from '@slider/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { ownerAuthor } from '../authors';
import type { AppDeps } from '../deps';
import type { Executor } from '../db/client';
import { users, workspaceMembers } from '../db/schema';
import { badRequest, forbidden, notFound } from '../http/errors';
import { hearAudiences } from './call-audience';
import type { KeptCall } from './call-records';
import { audienceOf, conversationForCall } from './chat';
import type { CallSfu, SfuEvent } from './call-sfu';

/** A tab whose stream broke is kept this long in its call – a short gap is no hanging up. */
const GONE_AFTER_MS = 12_000;

const callNotFound = () => notFound('Dieser Anruf ist schon vorbei.');

interface CallHubOptions {
  goneAfterMs?: number;
  ringMs?: number;
  /** A call two were in is over: it is kept – when, how long, who (`call-records.ts`). */
  keep?: (call: KeptCall) => void;
  /** coturn's `static-auth-secret`: TURN passwords per person and a few hours (`iceFor`). */
  turnSecret?: string | null;
  /**
   * LiveKit, where the server forwards sound and pictures: each tab of a conversation's call gets
   * a ticket into the call's room, a tab out of the call is sent out of it, an ended call's room is
   * closed. `null`: the browsers send to each other (mesh, `MAX_CALL_PEERS`).
   */
  sfu?: CallSfu | null;
  /** The time in ms (the app's clock). */
  now?: () => number;
}

/** Who sees a conversation is asked anew for a call's events at most this often. */
const AUDIENCE_FRESH_MS = 5_000;

/** A tab LiveKit says left its room is looked for again after this before it leaves the call. */
const SFU_LEFT_CHECK_MS = 5_000;

/** How long a TURN password made from `turnSecret` holds – a long call's whole length. */
const TURN_CREDENTIAL_S = 12 * 60 * 60;

interface Tab {
  userId: string;
  peerId: string;
  send: (event: CallEvent) => void;
}

interface Call {
  id: string;
  /** LiveKit forwards its sound and pictures (it answered when the call began); else mesh. */
  viaSfu: boolean;
  workspaceId: string;
  channelId: string;
  areaId: string | null;
  kind: ChatChannelKind;
  title: string;
  people: AccountAuthor[];
  /** Who sees the conversation, and the guests: they hear of the call (user ids). */
  audience: Set<string>;
  /**
   * Members of the workspace rung into the call from it (`invite`) – they need not see its
   * conversation: they hear of the call, may join it and are among its `people`.
   */
  guests: Map<string, AccountAuthor>;
  /** Works out `audience` anew from who is let in now, `audienceAt` when it last did. */
  audienceFrom: (guests: readonly string[]) => Promise<Set<string>>;
  audienceAt: number;
  /** Events held back while `audience` is worked out anew – sent in order after. */
  sending: Promise<void> | null;
  startedBy: AccountAuthor;
  startedAt: Date;
  video: boolean;
  /** By tab. */
  peers: Map<string, Omit<CallPeer, 'joinedAt'> & { userId: string; joinedAt: Date }>;
  /** User id → when its ringing stops. */
  ringing: Map<string, ReturnType<typeof setTimeout>>;
  /** Everyone who came, by user id. */
  joined: Map<string, AccountAuthor>;
}

/**
 * The calls of the server, in memory (a restart ends them – the browsers hang up), and the open
 * call streams, one per tab of a signed-in person, whichever page it shows.
 */
export class CallHub {
  private readonly tabs = new Map<string, Set<Tab>>();
  private readonly calls = new Map<string, Call>();
  /** Conversation → its call. */
  private readonly byChannel = new Map<string, string>();
  /** Tabs whose stream broke while in a call (by person and tab): leave unless they come back. */
  private readonly leaving = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly goneAfterMs: number;
  private readonly now: () => number;
  private readonly ringMs: number;

  constructor(
    private readonly iceServers: CallIceServer[] = [],
    private readonly options: CallHubOptions = {},
  ) {
    this.goneAfterMs = options.goneAfterMs ?? GONE_AFTER_MS;
    this.ringMs = options.ringMs ?? CALL_RING_MS;
    this.now = options.now ?? Date.now;
    hearAudiences(this);
  }

  /** LiveKit, where it forwards the calls' media (its webhook comes in through the routes). */
  get sfu(): CallSfu | null {
    return this.options.sfu ?? null;
  }

  // ── Streams ──────────────────────────────────────────────────────────────

  /** A tab opened its stream: it hears every call its person sees. */
  connect(userId: string, peerId: string, send: Tab['send']): () => void {
    const tab: Tab = { userId, peerId, send };
    const own = this.tabs.get(userId) ?? new Set<Tab>();
    this.tabs.set(userId, own);
    own.add(tab);
    const tabKey = `${userId}:${peerId}`;
    const pending = this.leaving.get(tabKey);
    if (pending) {
      clearTimeout(pending);
      this.leaving.delete(tabKey);
    }
    // Every open page hears this: no TURN password in it – those come with joining (`iceFor`).
    const open = this.iceServers.filter((server) =>
      [server.urls].flat().every((url) => /^stuns?:/.test(url)),
    );
    const hello = () => {
      const seen = [...this.calls.values()].filter((call) => call.audience.has(userId));
      if (own.has(tab))
        this.deliver(tab, { type: 'hello', calls: seen.map(stateOf), iceServers: open });
    };
    // Who sees a conversation is asked anew first: one taken out of it (a page reloaded) hears
    // nothing of its call – and is out of it.
    const asked = [...this.calls.values()].filter((call) => call.audience.has(userId));
    if (asked.length === 0) hello();
    else void Promise.all(asked.map((call) => this.freshen(call))).then(hello);
    let gone = false;
    return () => {
      if (gone) return;
      gone = true;
      own.delete(tab);
      if (own.size === 0) this.tabs.delete(userId);
      const call = this.callOfPeer(userId, peerId);
      if (!call) return;
      this.leaving.set(
        tabKey,
        later(() => {
          this.leaving.delete(tabKey);
          // Back in another stream of the same tab meanwhile: it stays.
          if ([...(this.tabs.get(userId) ?? [])].some((each) => each.peerId === peerId)) return;
          this.leave(call.id, userId, peerId);
        }, this.goneAfterMs),
      );
    };
  }

  // ── Calls ────────────────────────────────────────────────────────────────

  /** The call of a conversation, if one runs. */
  inChannel(channelId: string): CallState | null {
    const id = this.byChannel.get(channelId);
    const call = id ? this.calls.get(id) : undefined;
    return call ? stateOf(call) : null;
  }

  /**
   * Starts a call in a conversation or joins the one running there. The caller's other tab in a
   * call (this one or another) leaves it first: one is in one call at a time.
   */
  async join(
    deps: AppDeps,
    me: AccountAuthor,
    channelId: string,
    input: { peerId: string; video: boolean; mic: boolean },
  ): Promise<CallJoined> {
    let call = this.calls.get(this.byChannel.get(channelId) ?? '');
    // A guest rung into the call joins it without seeing its conversation.
    const guest = call?.guests.has(me.id) ?? false;
    if (guest) await this.guestStill(deps, call!, me.id);
    const place = guest ? null : await conversationForCall(deps, me.id, channelId);
    if (place?.row.kind === 'direct' && place.people.length < 2)
      throw forbidden('Diese Person ist nicht mehr im Workspace.');
    call = this.calls.get(this.byChannel.get(channelId) ?? '');
    if (!place && !call) throw callNotFound();
    this.ownTab(me.id, input.peerId);
    this.leaveOthers(me.id, channelId);
    const now = deps.clock.now();
    const sfuUp = !call && this.options.sfu ? await this.options.sfu.ready() : false;
    call = this.calls.get(this.byChannel.get(channelId) ?? '');
    if (!call && !place) throw callNotFound();
    if (!call && place) {
      call = {
        id: randomUUID(),
        viaSfu: sfuUp,
        workspaceId: place.row.workspaceId,
        channelId,
        areaId: place.row.areaId,
        kind: place.row.kind,
        title: place.title,
        people: place.people,
        audience: place.audience,
        audienceFrom: async (guests) =>
          new Set([
            ...(await audienceOf(deps.db, place.row)),
            ...(await stillMembers(deps.db, place.row.workspaceId, guests)),
          ]),
        audienceAt: this.now(),
        sending: null,
        guests: new Map(),
        startedBy: me,
        startedAt: now,
        video: input.video,
        peers: new Map(),
        ringing: new Map(),
        joined: new Map(),
      };
      this.calls.set(call.id, call);
      this.byChannel.set(channelId, call.id);
      // A direct conversation or a group rings at its people; an area's channel rings at nobody –
      // its people see the meeting and join it.
      if (place.row.kind === 'direct' || place.row.kind === 'group') {
        for (const person of place.people) if (person.id !== me.id) this.ring(call, person.id);
      }
    } else if (call && place) {
      // Who sees the conversation may have changed since it began.
      call.audience = withGuests(call, place.audience);
      call.audienceAt = this.now();
      call.people = peopleWithGuests(call, place.people);
      call.title = place.title;
    }
    if (!call) throw callNotFound();
    return this.withTicket(call, me, input.peerId, this.enter(call, me, input, now));
  }

  /** A guest comes in only while in the workspace still, and while the call goes on. */
  private async guestStill(deps: AppDeps, call: Call, userId: string): Promise<void> {
    const [still] = await stillMembers(deps.db, call.workspaceId, [userId]);
    if (!still || !this.calls.has(call.id)) throw callNotFound();
  }

  /**
   * Rings a member of the workspace into a call from inside it: a guest of the call – they hear of
   * it and may join (`join`), without seeing the conversation.
   */
  async invite(
    deps: AppDeps,
    me: AccountAuthor,
    callId: string,
    input: { peerId: string; userId: string },
  ): Promise<CallState> {
    const call = this.calls.get(callId);
    const peer = call?.peers.get(input.peerId);
    if (!call || !peer || peer.userId !== me.id) throw callNotFound();
    const [row] = await deps.db
      .select({ user: users })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, call.workspaceId),
          eq(workspaceMembers.userId, input.userId),
        ),
      );
    if (!row) throw notFound('Diese Person ist nicht im Workspace.');
    if (!this.calls.has(callId)) throw callNotFound();
    if ([...call.peers.values()].some((each) => each.userId === input.userId)) return stateOf(call);
    const person = ownerAuthor(row.user);
    if (!call.audience.has(person.id)) {
      call.guests.set(person.id, person);
      call.audience.add(person.id);
    }
    if (!call.people.some((each) => each.id === person.id)) call.people = [...call.people, person];
    this.ring(call, person.id);
    this.changed(call);
    return stateOf(call);
  }

  private enter(
    call: Call,
    me: AccountAuthor,
    input: { peerId: string; video: boolean; mic: boolean },
    now: Date,
  ): CallJoined {
    const before = call.peers.get(input.peerId);
    const most = call.viaSfu ? MAX_SFU_CALL_PEERS : MAX_CALL_PEERS;
    // The same person's other tab in this call: this one takes it over (it hears so and tears
    // down) – taken out without `leave`, so a call with one person goes on.
    const handedOver = [...call.peers.values()].filter(
      (peer) => peer.userId === me.id && peer.peerId !== input.peerId,
    );
    if (!before && call.peers.size - handedOver.length >= most)
      throw badRequest(`In einem Anruf sind höchstens ${most} Personen.`);
    for (const peer of handedOver) {
      call.peers.delete(peer.peerId);
      if (call.viaSfu) this.options.sfu?.sendOut(call.id, peer.peerId);
    }
    const connectTo = [...call.peers.keys()].filter((id) => id !== input.peerId);
    call.joined.set(me.id, me);
    call.peers.set(input.peerId, {
      peerId: input.peerId,
      userId: me.id,
      author: me,
      mic: input.mic,
      camera: input.video,
      screen: false,
      joinedAt: before?.joinedAt ?? now,
    });
    this.stopRinging(call, me.id);
    this.changed(call);
    return { call: stateOf(call), connectTo, iceServers: this.iceFor(me.id, now), sfu: null };
  }

  /**
   * Where LiveKit forwards the call's media (`viaSfu`), the tab that just came in gets its ticket
   * into the call's room. Without one it is not in the call either – nobody sees a tile that
   * never connects.
   */
  private async withTicket(
    call: Call,
    me: AccountAuthor,
    peerId: string,
    joined: CallJoined,
  ): Promise<CallJoined> {
    const sfu = this.options.sfu;
    if (!sfu || !call.viaSfu) return joined;
    try {
      const token = await sfu.ticket(call.id, peerId, me.name, me.id);
      // Nobody to connect to: the server forwards.
      return { ...joined, connectTo: [], sfu: { url: sfu.url, token } };
    } catch (error) {
      this.leave(call.id, me.id, peerId);
      throw error;
    }
  }

  /**
   * What LiveKit says of a call's room (its webhook, signature checked): a tab in the room that is
   * not in the call (a ticket kept after leaving, a room of a call that is over) is sent out; a
   * tab that left the room and is not back a moment later leaves the call – before its stream's
   * heartbeat would notice (a closed laptop, a killed browser).
   */
  sfuEvent(event: SfuEvent): void {
    const sfu = this.options.sfu;
    if (!sfu || !event.room) return;
    const call = this.calls.get(event.room);
    if (event.event === 'participant_joined' && event.identity) {
      if (!call) return sfu.close(event.room);
      if (!call.peers.has(event.identity)) sfu.sendOut(call.id, event.identity);
      return;
    }
    if (event.event !== 'participant_left' || !event.identity || !call) return;
    const peerId = event.identity;
    // A tab that reconnects anew comes back under the same name – the old one leaves after it.
    later(() => {
      const peer = this.calls.get(call.id)?.peers.get(peerId);
      if (!peer) return;
      void sfu
        .connected(call.id, peerId)
        .then((back) => {
          if (!back) this.leave(call.id, peer.userId, peerId);
        })
        .catch(() => {});
    }, SFU_LEFT_CHECK_MS);
  }

  /**
   * The STUN/TURN servers for one who joins: with `turnSecret` each TURN server gets a password
   * of their own that holds a few hours (coturn's `use-auth-secret`), else the list's static one.
   */
  private iceFor(userId: string, now: Date): CallIceServer[] {
    const secret = this.options.turnSecret;
    if (!secret) return this.iceServers;
    const username = `${Math.floor(now.getTime() / 1000) + TURN_CREDENTIAL_S}:${userId}`;
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    return this.iceServers.map((server) =>
      [server.urls].flat().some((url) => /^turns?:/.test(url))
        ? { urls: server.urls, username, credential }
        : server,
    );
  }

  /** A tab's id is its own: one someone else is in a call with is not taken over. */
  private ownTab(userId: string, peerId: string) {
    if (this.callOfPeer(null, peerId, userId))
      throw forbidden('Dieser Tab gehört zu jemand anderem.');
  }

  /**
   * Whatever call this person was in, they leave it – also with another tab; no one else's. Their
   * other tab in this conversation's call stays until this one is in (`enter` hands it over): a call
   * moved to another window goes on, never ends empty in between.
   */
  private leaveOthers(userId: string, channelId: string) {
    for (const call of [...this.calls.values()]) {
      if (call.channelId === channelId) continue;
      for (const peer of [...call.peers.values()]) {
        if (peer.userId !== userId) continue;
        this.leave(call.id, peer.userId, peer.peerId);
      }
    }
  }

  /** The tab hangs up. A direct call ends when one of the two goes; any call when nobody is left. */
  leave(callId: string, userId: string, peerId: string): void {
    const call = this.calls.get(callId);
    if (!call) return;
    const peer = call.peers.get(peerId);
    if (!peer || peer.userId !== userId) return;
    call.peers.delete(peerId);
    if (call.viaSfu) this.options.sfu?.sendOut(call.id, peerId);
    if (call.peers.size === 0) return this.end(call, 'empty');
    if (call.kind === 'direct' && call.ringing.size === 0 && call.peers.size < 2)
      return this.end(call, 'empty');
    this.changed(call);
  }

  /** Who is rung says no: it stops ringing there; a call nobody else is in then ends. */
  decline(callId: string, userId: string): void {
    const call = this.calls.get(callId);
    if (!call) throw callNotFound();
    if (!call.ringing.has(userId)) return;
    this.stopRinging(call, userId);
    if (call.ringing.size === 0 && call.peers.size < 2 && rings(call.kind))
      return this.end(call, 'declined');
    this.changed(call);
  }

  /** Microphone, camera or screen of a tab came on or went off: everyone's tiles follow. */
  media(
    callId: string,
    userId: string,
    input: { peerId: string; mic: boolean; camera: boolean; screen: boolean },
  ): CallState {
    const call = this.calls.get(callId);
    const peer = call?.peers.get(input.peerId);
    if (!call || !peer || peer.userId !== userId) throw callNotFound();
    peer.mic = input.mic;
    peer.camera = input.camera;
    peer.screen = input.screen;
    this.changed(call);
    return stateOf(call);
  }

  /** What one tab of a call tells another one to connect – passed on, nothing kept. */
  signal(callId: string, userId: string, from: string, to: string, signal: CallSignal): void {
    const call = this.calls.get(callId);
    const sender = call?.peers.get(from);
    if (!call || !sender || sender.userId !== userId) throw callNotFound();
    const target = call.peers.get(to);
    if (!target) return;
    for (const tab of this.tabs.get(target.userId) ?? []) {
      if (tab.peerId === to) this.deliver(tab, { type: 'signal', callId, from, signal });
    }
  }

  /** Ends every call and timer (tests, shutdown). */
  close(): void {
    for (const call of [...this.calls.values()]) this.end(call, 'empty');
    for (const timer of this.leaving.values()) clearTimeout(timer);
    this.leaving.clear();
  }

  // ── Inside ───────────────────────────────────────────────────────────────

  /** The call a tab is in – as `userId`'s, or (with `notUserId`) as anyone else's. */
  private callOfPeer(userId: string | null, peerId: string, notUserId?: string): Call | undefined {
    return [...this.calls.values()].find((call) => {
      const peer = call.peers.get(peerId);
      return peer && (userId ? peer.userId === userId : peer.userId !== notUserId);
    });
  }

  private ring(call: Call, userId: string) {
    this.stopRinging(call, userId);
    call.ringing.set(
      userId,
      later(() => {
        call.ringing.delete(userId);
        if (!this.calls.has(call.id)) return;
        if (call.ringing.size === 0 && call.peers.size < 2 && rings(call.kind))
          return this.end(call, 'unanswered');
        this.changed(call);
      }, this.ringMs),
    );
  }

  private stopRinging(call: Call, userId: string) {
    const timer = call.ringing.get(userId);
    if (timer) clearTimeout(timer);
    call.ringing.delete(userId);
  }

  private end(call: Call, reason: CallEndReason) {
    for (const timer of call.ringing.values()) clearTimeout(timer);
    call.ringing.clear();
    this.calls.delete(call.id);
    if (this.byChannel.get(call.channelId) === call.id) this.byChannel.delete(call.channelId);
    if (call.viaSfu) this.options.sfu?.close(call.id);
    this.publish(call, { type: 'ended', callId: call.id, channelId: call.channelId, reason });
    const endedAt = new Date();
    // Kept once two were in it: it shows in its conversation – when, how long, who.
    if (call.joined.size > 1 && this.options.keep) {
      this.options.keep({
        id: call.id,
        workspaceId: call.workspaceId,
        channelId: call.channelId,
        areaId: call.areaId,
        kind: call.kind,
        title: call.title,
        startedBy: call.startedBy,
        startedAt: call.startedAt,
        endedAt,
        joined: [...call.joined.values()],
      });
    }
  }

  private changed(call: Call) {
    this.publish(call, { type: 'call', call: stateOf(call) });
  }

  /**
   * To the conversation's people and to who is in the call (one removed from it meanwhile too).
   * Who sees the conversation is asked anew when it is older than a few seconds – one taken out
   * of it hears no more of the call (and that it is gone for them); meanwhile the events wait,
   * in order.
   */
  private publish(call: Call, event: CallEvent) {
    const send = () => {
      const to = new Set(call.audience);
      for (const peer of call.peers.values()) to.add(peer.userId);
      for (const userId of to)
        for (const tab of this.tabs.get(userId) ?? []) this.deliver(tab, event);
    };
    const stale = this.now() - call.audienceAt > AUDIENCE_FRESH_MS;
    if (!call.sending && !stale) return send();
    if (stale) {
      call.audienceAt = this.now();
      this.queue(call, () => this.freshen(call));
    }
    this.queue(call, send);
  }

  /** The call's events go out in order, each after what was queued before it. */
  private queue(call: Call, step: () => void | Promise<void>) {
    const tail = (call.sending ?? Promise.resolve()).then(step);
    call.sending = tail;
    void tail.then(() => {
      if (call.sending === tail) call.sending = null;
    });
  }

  /**
   * Who sees the workspace's conversations may have shrunk (`audienceShrank`): each of its calls
   * asks anew, in order with its events – one taken out is out of it at once, quiet as it may be.
   */
  freshenIn(workspaceId: string): void {
    for (const call of this.calls.values())
      if (call.workspaceId === workspaceId) this.queue(call, () => this.freshen(call));
  }

  /**
   * Who sees the conversation, asked anew: one taken out of it hears that the call is gone for
   * them – and, in it still, is out of it with every tab.
   */
  private async freshen(call: Call): Promise<void> {
    const before = call.audience;
    call.audienceAt = this.now();
    const guests = [...call.guests.keys()];
    let audience: Set<string>;
    try {
      audience = await call.audienceFrom(guests);
    } catch {
      // Not to be asked just now: the known audience a little longer.
      return;
    }
    const left = guests.filter((id) => !audience.has(id));
    for (const id of left) {
      call.guests.delete(id);
      this.stopRinging(call, id);
    }
    if (left.length > 0) call.people = call.people.filter((each) => !left.includes(each.id));
    audience = withGuests(call, audience);
    call.audience = audience;
    const gone: CallEvent = {
      type: 'ended',
      callId: call.id,
      channelId: call.channelId,
      reason: 'empty',
    };
    for (const peer of [...call.peers.values()])
      if (!audience.has(peer.userId)) this.leave(call.id, peer.userId, peer.peerId);
    for (const userId of before)
      if (!audience.has(userId))
        for (const tab of this.tabs.get(userId) ?? []) this.deliver(tab, gone);
    if (left.length > 0 && this.calls.has(call.id)) this.changed(call);
  }

  private deliver(tab: Tab, event: CallEvent) {
    try {
      tab.send(event);
    } catch {
      // A stream that is gone leaves by itself.
    }
  }
}

/** A timer that keeps no process alive (tests, shutdown). */
function later(run: () => void, ms: number): ReturnType<typeof setTimeout> {
  const timer = setTimeout(run, ms);
  (timer as { unref?: () => void }).unref?.();
  return timer;
}

/** A direct conversation or a group rings at its people – and ends when nobody answers. */
const rings = (kind: ChatChannelKind) => kind === 'direct' || kind === 'group';

/** Those of a call's guests who are in the workspace still. */
async function stillMembers(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
      ),
    );
  return rows.map((row) => row.id);
}

/** Who hears of the call: who sees its conversation, and its guests. */
function withGuests(call: Call, audience: Set<string>): Set<string> {
  return new Set([...audience, ...call.guests.keys()]);
}

/** The conversation's people, and the guests rung into its call. */
function peopleWithGuests(call: Call, people: AccountAuthor[]): AccountAuthor[] {
  const known = new Set(people.map((person) => person.id));
  return [...people, ...[...call.guests.values()].filter((guest) => !known.has(guest.id))];
}

function stateOf(call: Call): CallState {
  return {
    id: call.id,
    workspaceId: call.workspaceId,
    channelId: call.channelId,
    areaId: call.areaId,
    kind: call.kind,
    title: call.title,
    people: call.people,
    startedBy: call.startedBy,
    startedAt: call.startedAt.toISOString(),
    video: call.video,
    peers: [...call.peers.values()].map(({ userId: _userId, joinedAt, ...peer }) => ({
      ...peer,
      joinedAt: joinedAt.toISOString(),
    })),
    ringing: [...call.ringing.keys()],
  };
}
