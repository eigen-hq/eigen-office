import { createHash, createHmac } from 'node:crypto';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CallEvent,
  type CallJoined,
  type CallRecord,
  type CompanionEvent,
  type ChatEvent,
  type ChatHome,
  type ChatMessagePage,
  type CloudAgentDetail,
  type ChatChannel,
  type WorkspaceRole,
} from '@slider/shared';
import { callRecords, chatMembers, chatMessages, workspaceMembers } from '../src/db/schema';
import { anonymiseCalls, callsOf } from '../src/services/call-records';
import { contentSecurityPolicy, sfuOrigins } from '../src/http/csp';
import { chatLive } from '../src/services/chat';
import { createTestContext, signedInUser, type TestContext } from './helpers';
import { CompanionHub } from '../src/services/companion';

let ctx: TestContext;
const open: (() => void)[] = [];
beforeEach(async () => {
  ctx = await createTestContext();
});
afterEach(async () => {
  for (const close of open.splice(0)) close();
  await ctx.cleanup();
});

async function member(name: string, role: WorkspaceRole) {
  const person = await signedInUser(ctx, { name, email: `${name.toLowerCase()}@firma.de` });
  await ctx.deps.db
    .insert(workspaceMembers)
    .values({ workspaceId: ctx.workspaceId, userId: person.user.id, role });
  return person;
}

const send = (method: string, url: string, json?: unknown, cookie?: string) =>
  ctx.request(`/api${url}`, { method, ...(json === undefined ? {} : { json }), cookie });

/** A tab's call stream: what it heard so far, read as it comes. */
async function tab(peer: string, cookie: string) {
  const res = await ctx.request(`/api/calls/live?peer=${peer}`, { cookie });
  expect(res.status).toBe(200);
  const reader = res.body!.getReader();
  open.push(() => void reader.cancel().catch(() => {}));
  const heard: CallEvent[] = [];
  // The phone beside the computer hears on the same stream (event `companion`).
  const companion: CompanionEvent[] = [];
  // What the phone asks of this tab (event `companion-command`).
  const commands: unknown[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const lines = buffer.slice(0, end).split('\n');
        const data = lines.find((line) => line.startsWith('data: '));
        buffer = buffer.slice(end + 2);
        if (!data) continue;
        if (lines.includes('event: companion'))
          companion.push(JSON.parse(data.slice(6)) as CompanionEvent);
        else if (lines.includes('event: companion-command'))
          commands.push(JSON.parse(data.slice(6)));
        else heard.push(JSON.parse(data.slice(6)) as CallEvent);
      }
    }
  })().catch(() => {});
  const last = <T extends CallEvent['type']>(type: T) =>
    vi.waitFor(() => {
      const found = heard.filter((event) => event.type === type).at(-1);
      expect(found).toBeTruthy();
      return found as Extract<CallEvent, { type: T }>;
    });
  const desk = () =>
    vi.waitFor(() => {
      expect(companion.length).toBeGreaterThan(0);
      return companion.at(-1)!.desk;
    });
  return { heard, last, companion, commands, desk };
}

describe('Calls – in a conversation, heard on every page', () => {
  it('rings at the other one of a direct conversation, joins, passes signals between the tabs, ends when one hangs up or declines, keeps others out, takes guests in, keeps the call once over, and goes through LiveKit where there is one', async () => {
    const anna = await member('Anna Lenz', 'member');
    const ben = await member('Ben Krüger', 'member');
    const carl = await member('Carl Ott', 'member');
    const direct = await send(
      'POST',
      `/workspaces/${ctx.workspaceId}/chat/direct`,
      { userId: ben.user.id },
      anna.cookie,
    );
    const channel = (await direct.json()) as ChatChannel;
    const bens = await tab('ben-tab-0001', ben.cookie);
    expect((await bens.last('hello')).calls).toEqual([]);
    const annas = await tab('anna-tab-0001', anna.cookie);
    await annas.last('hello');

    // Anna calls with video: it rings at Ben; nobody to connect to yet.
    const started = await send(
      'POST',
      `/chat/channels/${channel.id}/call`,
      { peerId: 'anna-tab-0001', video: true },
      anna.cookie,
    );
    expect(started.status, await started.clone().text()).toBe(200);
    const call = (await started.json()) as CallJoined;
    expect(call.connectTo).toEqual([]);
    expect(call.call).toMatchObject({
      kind: 'direct',
      video: true,
      ringing: [ben.user.id],
      startedBy: { name: 'Anna Lenz' },
    });
    expect(call.call.peers).toMatchObject([{ peerId: 'anna-tab-0001', camera: true, mic: true }]);
    expect((await bens.last('call')).call.ringing).toEqual([ben.user.id]);

    // Carl does not see the conversation: no call, no signals, nothing heard.
    const carls = await tab('carl-tab-0001', carl.cookie);
    expect((await carls.last('hello')).calls).toEqual([]);
    expect(
      (
        await send(
          'POST',
          `/chat/channels/${channel.id}/call`,
          { peerId: 'carl-tab-0001' },
          carl.cookie,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await send(
          'POST',
          `/calls/${call.call.id}/signal`,
          { from: 'anna-tab-0001', to: 'ben-tab-0001', signal: { type: 'offer', sdp: 'v=0' } },
          carl.cookie,
        )
      ).status,
    ).toBe(404);
    expect(carls.heard.map((event) => event.type)).toEqual(['hello']);

    // The phone beside the computer: Anna's desk tab says it shows a mail – her phone hears it
    // on its call stream, Carl nothing of it; in front or not.
    const annasPhone = await tab('anna-phone-0001', anna.cookie);
    expect(await annasPhone.desk()).toBeNull();
    const view = {
      kind: 'mail' as const,
      workspaceId: ctx.workspaceId,
      id: 'thread-1',
      sub: null,
      title: 'Angebot Müller',
      path: '/x',
    };
    const report = (peerId: string, body: object, cookie = anna.cookie) =>
      send('POST', '/calls/companion', { peerId, ...body }, cookie);
    expect(
      (await report('anna-phone-0001', { device: 'phone', active: true, view: null })).status,
    ).toBe(204);
    expect((await report('anna-tab-0001', { device: 'desk', active: true, view })).status).toBe(
      204,
    );
    await vi.waitFor(() =>
      expect(annasPhone.companion.at(-1)?.desk).toMatchObject({ view, active: true }),
    );
    expect((await annas.desk())?.view.id).toBe('thread-1');
    await report('anna-tab-0001', { device: 'desk', active: false, view });
    await vi.waitFor(() => expect(annasPhone.companion.at(-1)?.desk?.active).toBe(false));
    // A phone's own page is never what the companion shows.
    await report('anna-phone-0001', { device: 'phone', active: true, view: { ...view, id: 'x' } });
    expect((await annasPhone.desk())?.view.id).toBe('thread-1');
    expect(carls.companion.every((event) => event.desk === null)).toBe(true);
    expect(
      (await report('anna-tab-0001', { device: 'desk', active: true, view: { kind: 'nope' } }))
        .status,
    ).toBe(400);
    // A slide show there: in use though nothing is touched; the phone's steps go to that tab alone.
    const show = {
      deckId: 'deck-1',
      slideId: 's2',
      ended: false,
      black: false,
      startedAt: new Date().toISOString(),
    };
    await report('anna-tab-0001', { device: 'desk', active: false, view: { ...view, show } });
    await vi.waitFor(() => expect(annasPhone.companion.at(-1)?.desk?.active).toBe(true));
    const command = (body: object, cookie = anna.cookie) =>
      send('POST', '/calls/companion/command', { command: body }, cookie);
    const step = { type: 'show', deckId: 'deck-1', action: 'next', from: 's2' };
    expect((await command(step)).status).toBe(204);
    await vi.waitFor(() => expect(annas.commands).toEqual([step]));
    expect(annasPhone.commands).toEqual([]);
    expect((await command({ type: 'open', path: '/w/x/dateien' })).status).toBe(204);
    // A page is not opened over the show or a call there (the phone hears why); steps still go.
    await report('anna-tab-0001', {
      device: 'desk',
      active: false,
      busy: true,
      view: { ...view, show },
    });
    expect((await command({ type: 'open', path: '/w/x/dateien' })).status).toBe(409);
    expect((await command(step)).status).toBe(204);
    // Only the app's own addresses, only steps and pages – and only to one's own computer.
    for (const path of ['//evil.example', 'https://evil.example', '/\\evil.example'])
      expect((await command({ type: 'open', path })).status).toBe(400);
    expect((await command({ type: 'delete', id: 'x' })).status).toBe(400);
    expect((await command(step, carl.cookie)).status).toBe(404);
    expect(carls.commands).toEqual([]);
    // A tab gone without its stream noticing says „in use“ (or presenting) no more: once it stops
    // saying it again, the tab really worked at wins.
    let at = 0;
    const hub = new CompanionHub(() => at);
    const answers = () => true;
    const leaveZombie = hub.connect('u', 'zombie', () => {}, answers);
    const leaveReal = hub.connect('u', 'real', () => {}, answers);
    hub.report('u', { peerId: 'zombie', device: 'desk', active: true, view: { ...view, show } });
    at = 1_000;
    hub.report('u', { peerId: 'real', device: 'desk', active: true, view: { ...view, id: 'b' } });
    expect(hub.deskOf('u')?.view.id).toBe('thread-1');
    at = 100_000;
    hub.report('u', { peerId: 'real', device: 'desk', active: true, view: { ...view, id: 'b' } });
    expect(hub.deskOf('u')).toMatchObject({ view: { id: 'b' }, active: true });
    at = 200_000;
    expect(hub.deskOf('u')).toMatchObject({ view: { id: 'b' }, active: false });
    // A tab closed (after it reported) leaves; the last one gone, nothing is asked of anyone.
    leaveReal();
    expect(hub.deskOf('u')?.view.id).toBe('thread-1');
    leaveZombie();
    expect(hub.deskOf('u')).toBeNull();
    expect(hub.command('u', { type: 'open', path: '/w/x' })).toBe('none');
    // A stream that dropped and came back (same tab): the old one's late leave keeps the new.
    const leaveOld = hub.connect('u', 'back', () => {}, answers);
    hub.report('u', { peerId: 'back', device: 'desk', active: true, view });
    hub.connect('u', 'back', () => {}, answers);
    leaveOld();
    expect(hub.deskOf('u')?.view.id).toBe('thread-1');
    expect(hub.command('u', { type: 'open', path: '/w/x' })).toBe('sent');
    // Reports of tabs whose stream never comes: a few kept, the oldest give way; long unheard
    // ones are forgotten, the person with them once none is left.
    const many = new CompanionHub(() => at);
    for (let n = 0; n < 25; n += 1) {
      at += 1;
      many.report('v', { peerId: `tab-${n}`, device: 'desk', active: true, view });
    }
    expect(
      (many as unknown as { people: Map<string, Map<string, unknown>> }).people.get('v')?.size,
    ).toBe(20);
    at += 3 * 60_000;
    expect(many.deskOf('v')).toBeNull();
    expect((many as unknown as { people: Map<string, unknown> }).people.has('v')).toBe(false);

    // Ben answers: he connects to Anna's tab; it rings no more.
    const answered = (await (
      await send(
        'POST',
        `/chat/channels/${channel.id}/call`,
        { peerId: 'ben-tab-0001' },
        ben.cookie,
      )
    ).json()) as CallJoined;
    expect(answered.connectTo).toEqual(['anna-tab-0001']);
    expect(answered.call.ringing).toEqual([]);
    expect(answered.call.peers.map((peer) => peer.peerId)).toEqual([
      'anna-tab-0001',
      'ben-tab-0001',
    ]);

    // What one tab tells the other reaches that tab alone, as it was sent.
    const offer = { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1' } as const;
    expect(
      (
        await send(
          'POST',
          `/calls/${call.call.id}/signal`,
          { from: 'ben-tab-0001', to: 'anna-tab-0001', signal: offer },
          ben.cookie,
        )
      ).status,
    ).toBe(204);
    expect(await annas.last('signal')).toEqual({
      type: 'signal',
      callId: call.call.id,
      from: 'ben-tab-0001',
      signal: offer,
    });
    expect(bens.heard.some((event) => event.type === 'signal')).toBe(false);
    // Nobody speaks for another tab.
    expect(
      (
        await send(
          'POST',
          `/calls/${call.call.id}/signal`,
          { from: 'anna-tab-0001', to: 'ben-tab-0001', signal: offer },
          ben.cookie,
        )
      ).status,
    ).toBe(404);

    // The camera off: everyone's tiles follow.
    await send(
      'POST',
      `/calls/${call.call.id}/media`,
      { peerId: 'anna-tab-0001', mic: false, camera: false, screen: true },
      anna.cookie,
    );
    expect((await bens.last('call')).call.peers[0]).toMatchObject({
      mic: false,
      camera: false,
      screen: true,
    });

    // One of two hangs up: the direct call is over for both.
    expect(
      (await send('POST', `/calls/${call.call.id}/leave`, { peerId: 'ben-tab-0001' }, ben.cookie))
        .status,
    ).toBe(204);
    expect(await annas.last('ended')).toMatchObject({ callId: call.call.id, reason: 'empty' });

    // Called again and declined: over, said as such.
    const again = (await (
      await send(
        'POST',
        `/chat/channels/${channel.id}/call`,
        { peerId: 'anna-tab-0001' },
        anna.cookie,
      )
    ).json()) as CallJoined;
    expect(again.call.id).not.toBe(call.call.id);
    expect((await send('POST', `/calls/${again.call.id}/decline`, {}, ben.cookie)).status).toBe(
      204,
    );
    expect(await annas.last('ended')).toMatchObject({ callId: again.call.id, reason: 'declined' });
    // The answered call is kept – when, how long, who; the declined one, where no two were in it,
    // is not.
    const answeredRow = await vi.waitFor(async () => {
      const [row] = await ctx.deps.db
        .select()
        .from(callRecords)
        .where(eq(callRecords.id, call.call.id));
      expect(row).toBeDefined();
      return row!;
    });
    expect(answeredRow).toMatchObject({ lines: [], orders: [], notes: null, notesState: 'none' });
    expect([...answeredRow.personIds].sort()).toEqual([anna.user.id, ben.user.id].sort());
    expect(
      await ctx.deps.db.select().from(callRecords).where(eq(callRecords.id, again.call.id)),
    ).toEqual([]);
    // A tab that comes later hears of no call.
    const late = await tab('ben-tab-0002', ben.cookie);
    expect((await late.last('hello')).calls).toEqual([]);

    const meeting = (await (
      await send(
        'POST',
        `/chat/channels/${channel.id}/call`,
        { peerId: 'anna-tab-0001' },
        anna.cookie,
      )
    ).json()) as CallJoined;
    // Another window of Anna's takes the call over: the same call goes on – never ended in
    // between, though she was alone in it – and her first tab hears it is no longer in it. Back.
    const annas2 = await tab('anna-tab-0002', anna.cookie);
    await annas2.last('hello');
    const handOver = async (peerId: string) =>
      (await (
        await send('POST', `/chat/channels/${channel.id}/call`, { peerId }, anna.cookie)
      ).json()) as CallJoined;
    const moved = await handOver('anna-tab-0002');
    expect(moved.call.id).toBe(meeting.call.id);
    expect(moved.call.peers.map((peer) => peer.peerId)).toEqual(['anna-tab-0002']);
    expect(moved.connectTo).toEqual([]);
    const movedBack = await handOver('anna-tab-0001');
    expect(movedBack.call.id).toBe(meeting.call.id);
    expect(movedBack.call.peers.map((peer) => peer.peerId)).toEqual(['anna-tab-0001']);
    expect(
      annas.heard.some((event) => event.type === 'ended' && event.callId === meeting.call.id),
    ).toBe(false);
    // A member rung in from the call (Carl does not see the conversation): a guest – he hears of
    // it, joins it, and is out of it again when he hangs up; nobody outside the workspace.
    const rungIn = await send(
      'POST',
      `/calls/${meeting.call.id}/invite`,
      { peerId: 'anna-tab-0001', userId: carl.user.id },
      anna.cookie,
    );
    expect(rungIn.status, await rungIn.clone().text()).toBe(200);
    const carlsCall = await vi.waitFor(() => {
      const event = carls.heard.findLast((each) => each.type === 'call');
      expect(event).toBeTruthy();
      return event as Extract<CallEvent, { type: 'call' }>;
    });
    expect(carlsCall.call.ringing).toContain(carl.user.id);
    expect(carlsCall.call.people.map((person) => person.name)).toContain('Carl Ott');
    expect(
      (
        await send(
          'POST',
          `/calls/${meeting.call.id}/invite`,
          { peerId: 'anna-tab-0001', userId: crypto.randomUUID() },
          anna.cookie,
        )
      ).status,
    ).toBe(404);
    const guestIn = await send(
      'POST',
      `/chat/channels/${channel.id}/call`,
      { peerId: 'carl-tab-0001' },
      carl.cookie,
    );
    expect(guestIn.status, await guestIn.clone().text()).toBe(200);
    expect(((await guestIn.json()) as CallJoined).call.peers.map((peer) => peer.peerId)).toEqual([
      'anna-tab-0001',
      'carl-tab-0001',
    ]);
    expect(
      (
        await send(
          'POST',
          `/calls/${meeting.call.id}/leave`,
          { peerId: 'carl-tab-0001' },
          carl.cookie,
        )
      ).status,
    ).toBe(204);
    await send('POST', `/calls/${meeting.call.id}/leave`, { peerId: 'anna-tab-0001' }, anna.cookie);

    // With a TURN server.
    await ctx.cleanup();
    ctx = await createTestContext({
      config: {
        calls: {
          iceServers: [
            { urls: 'stun:turn.example.org:3478' },
            { urls: 'turn:turn.example.org:3478', username: 'static', credential: 'static-pass' },
          ],
          turnSecret: 'turn-secret-0123456789',
        },
      },
    });
    const vera = await member('Vera Voss', 'member');
    const tom = await member('Tom Berg', 'member');
    const uwe = await member('Uwe Lang', 'member');
    const team = (await (
      await send(
        'POST',
        `/workspaces/${ctx.workspaceId}/chat/groups`,
        { name: 'Team', userIds: [tom.user.id, uwe.user.id] },
        vera.cookie,
      )
    ).json()) as ChatChannel;
    const veraTab = await tab('vera-tab-0001', vera.cookie);
    const uweTab = await tab('uwe-tab-0001', uwe.cookie);
    // Every open page hears the STUN servers only; a TURN password comes with joining.
    expect((await veraTab.last('hello')).iceServers).toEqual([
      { urls: 'stun:turn.example.org:3478' },
    ]);
    const group = (await (
      await send('POST', `/chat/channels/${team.id}/call`, { peerId: 'vera-tab-0001' }, vera.cookie)
    ).json()) as CallJoined;
    // Vera's chat stream – the call's entry comes in on it.
    const veraLive: ChatEvent[] = [];
    const stopVeraLive = chatLive.join(ctx.workspaceId, vera.user.id, (event) =>
      veraLive.push(event),
    );
    // Vera's own one, holding a few hours (coturn's use-auth-secret), not the static one.
    const turn = group.iceServers[1]!;
    const [expires, who] = turn.username!.split(':');
    expect(who).toBe(vera.user.id);
    expect(Number(expires) * 1000 - Date.now()).toBeGreaterThan(11 * 60 * 60_000);
    expect(turn.credential).toBe(
      createHmac('sha1', 'turn-secret-0123456789').update(turn.username!).digest('base64'),
    );
    await send('POST', `/chat/channels/${team.id}/call`, { peerId: 'tom-tab-0001' }, tom.cookie);
    // A tab's id is its own: Vera cannot join (or push out) Tom's tab under his id.
    expect(
      (
        await send(
          'POST',
          `/chat/channels/${team.id}/call`,
          { peerId: 'tom-tab-0001' },
          vera.cookie,
        )
      ).status,
    ).toBe(403);
    expect(
      (await veraTab.last('call')).call.peers.map((peer: { peerId: string }) => peer.peerId).sort(),
    ).toEqual(['tom-tab-0001', 'vera-tab-0001']);
    // Uwe leaves the group: once who sees it is asked anew, he hears no more of its call.
    expect((await uweTab.last('call')).call.ringing).toContain(uwe.user.id);
    expect(
      (await send('DELETE', `/chat/channels/${team.id}/members/me`, undefined, uwe.cookie)).status,
    ).toBeLessThan(300);
    ctx.clock.advance(6_000);
    expect((await uweTab.last('ended')).callId).toBe(group.call.id);
    const heardByUwe = uweTab.heard.length;
    await send(
      'POST',
      `/calls/${group.call.id}/media`,
      { peerId: 'vera-tab-0001', mic: true, camera: true, screen: false },
      vera.cookie,
    );
    await vi.waitFor(async () =>
      expect(
        (await veraTab.last('call')).call.peers.find((peer) => peer.peerId === 'vera-tab-0001'),
      ).toMatchObject({ camera: true }),
    );
    expect(uweTab.heard).toHaveLength(heardByUwe);
    // On to another group's call: the one before is over once Tom left it too.
    const pair = (await (
      await send(
        'POST',
        `/workspaces/${ctx.workspaceId}/chat/groups`,
        { name: 'Zwei', userIds: [tom.user.id] },
        vera.cookie,
      )
    ).json()) as ChatChannel;
    const paired = (await (
      await send('POST', `/chat/channels/${pair.id}/call`, { peerId: 'vera-tab-0001' }, vera.cookie)
    ).json()) as CallJoined;
    await send('POST', `/chat/channels/${pair.id}/call`, { peerId: 'tom-tab-0001' }, tom.cookie);
    const pairState = () =>
      vi.waitFor(() => {
        const found = veraTab.heard
          .filter((event) => event.type === 'call' && event.call.id === paired.call.id)
          .at(-1);
        expect(found).toBeTruthy();
        return (found as Extract<CallEvent, { type: 'call' }>).call;
      });
    // Tom leaves the group while in its call: he is out of it at once, quiet as it is – and his
    // page coming back asks anew who sees it: he hears nothing of the call.
    expect(
      (await send('DELETE', `/chat/channels/${pair.id}/members/me`, undefined, tom.cookie)).status,
    ).toBeLessThan(300);
    await vi.waitFor(async () =>
      expect((await pairState()).peers.map((peer) => peer.peerId)).toEqual(['vera-tab-0001']),
    );
    const tomBack = await tab('tom-tab-0001', tom.cookie);
    expect((await tomBack.last('hello')).calls.map((each) => each.id)).not.toContain(
      paired.call.id,
    );
    await vi.waitFor(async () =>
      expect((await pairState()).peers.map((peer) => peer.peerId)).toEqual(['vera-tab-0001']),
    );
    expect(tomBack.heard.filter((event) => event.type === 'call')).toEqual([]);

    // A call that is over is kept, seen by who sees its conversation (Uwe left the group: 404).
    const record = (callId: string, cookie: string) =>
      send('GET', `/calls/${callId}/record`, undefined, cookie);
    const teamRecord = await vi.waitFor(async () => {
      const res = await record(group.call.id, vera.cookie);
      expect(res.status).toBe(200);
      return (await res.json()) as CallRecord;
    });
    expect(teamRecord).toMatchObject({
      channelId: team.id,
      agentId: null,
      startedBy: { id: vera.user.id },
      lines: [],
      orders: [],
      notes: null,
    });
    expect(teamRecord.people.map((person) => person.id).sort()).toEqual(
      [vera.user.id, tom.user.id].sort(),
    );
    expect((await record(group.call.id, uwe.cookie)).status).toBe(404);
    // Its entry comes into the group without a reload.
    await vi.waitFor(() =>
      expect(veraLive).toContainEqual(
        expect.objectContaining({
          type: 'message',
          channelId: team.id,
          message: expect.objectContaining({
            call: expect.objectContaining({ id: group.call.id, summary: null }),
          }),
        }),
      ),
    );
    stopVeraLive();
    // In the group it stands as one message that opens the call – no news to who was in it.
    const teamPage = (await (
      await send('GET', `/chat/channels/${team.id}/messages`, undefined, tom.cookie)
    ).json()) as ChatMessagePage;
    const entry = teamPage.messages.find((each) => each.call?.id === group.call.id);
    expect(entry).toMatchObject({
      author: { id: vera.user.id },
      text: expect.stringMatching(/^Anruf/),
    });
    await send('POST', `/chat/channels/${team.id}/read`, { seq: entry!.seq - 1 }, tom.cookie);
    const tomHome = (await (
      await send('GET', `/workspaces/${ctx.workspaceId}/chat`, undefined, tom.cookie)
    ).json()) as ChatHome;
    expect([...tomHome.groups, ...tomHome.direct].find((each) => each.id === team.id)?.unread).toBe(
      0,
    );
    // One's own agent: named as the workspace names its AI, the same one each time, each person
    // their own.
    const ownAgent = async (cookie: string) =>
      (await (
        await send('POST', `/workspaces/${ctx.workspaceId}/cloud/agents/own`, {}, cookie)
      ).json()) as CloudAgentDetail;
    const mine = await ownAgent(vera.cookie);
    expect(mine).toMatchObject({ title: 'KI', canWrite: true });
    expect((await ownAgent(vera.cookie)).id).toBe(mine.id);
    expect((await ownAgent(tom.cookie)).id).not.toBe(mine.id);
    // Older calls hold what was said, sent to agents and noted then: read as it was kept, the
    // links only to who may open them.
    const saidAt = ctx.deps.clock.now().toISOString();
    const older = {
      lines: [
        { userId: vera.user.id, name: 'Vera Voss', text: 'Agent, wie spät ist es?', at: saidAt },
        { userId: null, name: 'KI', text: 'Gleich zehn, Vera.', at: saidAt },
        { userId: tom.user.id, name: 'Tom Berg', text: 'Danke.', at: saidAt },
      ],
      orders: [
        { title: 'Wettbewerb Q3', state: 'done' as const, agentId: mine.id, sentBy: 'Vera Voss' },
      ],
      notes: {
        summary: 'Vera prüft das Budget.',
        decisions: ['Vera macht weiter.'],
        todos: [{ text: 'Budget prüfen', who: 'Vera' }],
        open: [],
        links: [{ kind: 'agent' as const, id: mine.id, name: 'KI', why: 'order' as const }],
      },
      notesState: 'done' as const,
    };
    await ctx.deps.db.update(callRecords).set(older).where(eq(callRecords.id, group.call.id));
    const olderFor = async (cookie: string) =>
      (await (await record(group.call.id, cookie)).json()) as CallRecord;
    expect(await olderFor(vera.cookie)).toMatchObject({
      lines: older.lines,
      orders: older.orders,
      notes: older.notes,
    });
    expect((await olderFor(tom.cookie)).notes).toEqual({ ...older.notes, links: [] });
    const olderPage = (await (
      await send('GET', `/chat/channels/${team.id}/messages`, undefined, tom.cookie)
    ).json()) as ChatMessagePage;
    expect(olderPage.messages.find((each) => each.call?.id === group.call.id)?.call?.summary).toBe(
      'Vera prüft das Budget.',
    );
    // One with an agent alone: only who sees the agent sees it (Tom does not see hers).
    const ownId = crypto.randomUUID();
    await ctx.deps.db.insert(callRecords).values({
      ...older,
      id: ownId,
      workspaceId: ctx.workspaceId,
      agentId: mine.id,
      kind: 'agent',
      title: 'KI',
      startedBy: vera.user.id,
      personIds: [vera.user.id],
      people: teamRecord.people.filter((person) => person.id === vera.user.id),
      startedAt: ctx.deps.clock.now(),
      endedAt: ctx.deps.clock.now(),
    });
    expect(await (await record(ownId, vera.cookie)).json()).toMatchObject({
      agentId: mine.id,
      channelId: null,
      lines: older.lines,
    });
    expect((await record(ownId, tom.cookie)).status).toBe(404);
    // In the account export with one's own words only; deleting an account anonymises it there,
    // a call one was alone in with an agent goes.
    const exported = await callsOf(ctx.deps, vera.user.id);
    expect(exported.map((each) => each.id)).toEqual(expect.arrayContaining([group.call.id, ownId]));
    expect(
      exported.find((each) => each.id === group.call.id)?.said.map((each) => each.text),
    ).toEqual(['Agent, wie spät ist es?']);
    await anonymiseCalls(ctx.deps.db, vera.user.id, 'deleted-vera', 'Vera Voss');
    expect((await record(ownId, vera.cookie)).status).toBe(404);
    const [kept] = await ctx.deps.db
      .select()
      .from(callRecords)
      .where(eq(callRecords.id, group.call.id));
    expect(kept?.personIds).not.toContain(vera.user.id);
    expect(kept?.lines.map(({ name, text }) => ({ name, text }))).toEqual([
      { name: 'Gelöschtes Konto', text: 'Agent, wie spät ist es?' },
      { name: 'KI', text: 'Gleich zehn, Gelöschtes Konto.' },
      { name: 'Tom Berg', text: 'Danke.' },
    ]);
    expect(kept?.orders[0]?.sentBy).toBe('Gelöschtes Konto');
    expect(JSON.stringify([kept?.people, kept?.notes?.summary, kept?.notes?.todos])).not.toContain(
      'Vera',
    );
    const [named] = await ctx.deps.db
      .select({ text: chatMessages.text })
      .from(chatMessages)
      .where(eq(chatMessages.callId, group.call.id));
    expect(named?.text).not.toContain('Vera');

    // A guest rung in comes in by the call, nobody else does; one taken out of the workspace is out
    // of it at once, quiet as it is, and does not come back in; the caller and the other guest stay.
    const joinAs = (peerId: string, cookie: string) =>
      send('POST', `/chat/channels/${pair.id}/call`, { peerId }, cookie);
    expect((await joinAs('tom-tab-0001', tom.cookie)).status).toBe(404);
    for (const [guest, peerId] of [
      [tom, 'tom-tab-0001'],
      [uwe, 'uwe-tab-0001'],
    ] as const) {
      const rung = await send(
        'POST',
        `/calls/${paired.call.id}/invite`,
        { peerId: 'vera-tab-0001', userId: guest.user.id },
        vera.cookie,
      );
      expect(rung.status, await rung.clone().text()).toBe(200);
      const came = await joinAs(peerId, guest.cookie);
      expect(came.status, await came.clone().text()).toBe(200);
    }
    expect(
      (await send('DELETE', `/workspaces/${ctx.workspaceId}/members/${uwe.user.id}`)).status,
    ).toBeLessThan(300);
    expect((await joinAs('uwe-tab-0001', uwe.cookie)).status).toBe(404);
    await vi.waitFor(() => {
      expect(
        uweTab.heard.some((event) => event.type === 'ended' && event.callId === paired.call.id),
      ).toBe(true);
      const now = veraTab.heard.findLast(
        (event) => event.type === 'call' && event.call.id === paired.call.id,
      ) as Extract<CallEvent, { type: 'call' }>;
      expect(now.call.peers.map((peer) => peer.peerId).sort()).toEqual([
        'tom-tab-0001',
        'vera-tab-0001',
      ]);
      expect(now.call.people.map((person) => person.id)).not.toContain(uwe.user.id);
    });
    for (const [person, peerId] of [
      [tom, 'tom-tab-0001'],
      [vera, 'vera-tab-0001'],
    ] as const)
      await send('POST', `/calls/${paired.call.id}/leave`, { peerId }, person.cookie);

    // Whoever leaves the group while the call they started goes on is not back in it by its entry.
    const rest = (await (
      await send(
        'POST',
        `/workspaces/${ctx.workspaceId}/chat/groups`,
        { name: 'Rest', userIds: [tom.user.id] },
        vera.cookie,
      )
    ).json()) as ChatChannel;
    const restCall = (await (
      await send('POST', `/chat/channels/${rest.id}/call`, { peerId: 'vera-tab-0001' }, vera.cookie)
    ).json()) as CallJoined;
    await send('POST', `/chat/channels/${rest.id}/call`, { peerId: 'tom-tab-0001' }, tom.cookie);
    await send('DELETE', `/chat/channels/${rest.id}/members/me`, undefined, vera.cookie);
    await send('POST', `/calls/${restCall.call.id}/leave`, { peerId: 'tom-tab-0001' }, tom.cookie);
    await vi.waitFor(async () =>
      expect(
        await ctx.deps.db
          .select({ by: chatMessages.userId })
          .from(chatMessages)
          .where(eq(chatMessages.callId, restCall.call.id)),
      ).toEqual([{ by: vera.user.id }]),
    );
    expect(
      (
        await ctx.deps.db
          .select({ userId: chatMembers.userId })
          .from(chatMembers)
          .where(eq(chatMembers.channelId, rest.id))
      ).map((row) => row.userId),
    ).toEqual([tom.user.id]);

    // Through LiveKit (the server forwards sound and pictures): each tab gets a ticket into its
    // call's room only, as itself; leaving sends the tab out of the room, the end closes it; its
    // webhook counts only when signed – a tab in the room that is not in the call is sent out.
    await ctx.cleanup();
    const lkKey = 'slidertest';
    const lkSecret = 'x'.repeat(40);
    const asked: { method: string; body: Record<string, unknown> }[] = [];
    let lkDown = false;
    const realFetch = globalThis.fetch;
    const lkFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith('http://livekit.test/')) return realFetch(input, init);
      const method = url.split('/').at(-1)!;
      // Asked when a call starts: whether LiveKit answers (else the call goes browser to browser).
      if (method === 'ListRooms') {
        return lkDown ? new Response('down', { status: 502 }) : Response.json({ rooms: [] });
      }
      asked.push({ method, body: JSON.parse(String(init?.body ?? '{}')) });
      return Response.json({});
    });
    ctx = await createTestContext({
      config: {
        calls: {
          iceServers: [],
          sfu: {
            url: 'wss://call.firma.de',
            apiUrl: 'http://livekit.test',
            apiKey: lkKey,
            apiSecret: lkSecret,
          },
        },
      },
    });
    const ada = await member('Ada Lind', 'member');
    const bo = await member('Bo Kranz', 'member');
    const lkPair = (await (
      await send(
        'POST',
        `/workspaces/${ctx.workspaceId}/chat/direct`,
        { userId: bo.user.id },
        ada.cookie,
      )
    ).json()) as ChatChannel;
    await tab('ada-tab-0001', ada.cookie);
    await tab('bo-tab-0001', bo.cookie);
    const adaIn = (await (
      await send(
        'POST',
        `/chat/channels/${lkPair.id}/call`,
        { peerId: 'ada-tab-0001', video: true },
        ada.cookie,
      )
    ).json()) as CallJoined;
    expect(adaIn.sfu?.url).toBe('wss://call.firma.de');
    // The page may connect there (the policy's `connect-src`, report-only and enforced alike).
    expect(contentSecurityPolicy(sfuOrigins(adaIn.sfu?.url))).toContain(
      "connect-src 'self' wss://api.mistral.ai wss://call.firma.de https://call.firma.de;",
    );
    const claims = await new TokenVerifier(lkKey, lkSecret).verify(adaIn.sfu!.token);
    expect(claims).toMatchObject({
      sub: 'ada-tab-0001',
      name: 'Ada Lind',
      video: {
        roomJoin: true,
        room: adaIn.call.id,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
      },
    });
    expect(claims.video?.roomAdmin ?? false).toBe(false);
    expect(claims.exp! - claims.nbf!).toBeLessThanOrEqual(10 * 60);
    await expect(
      new TokenVerifier(lkKey, 'y'.repeat(40)).verify(adaIn.sfu!.token),
    ).rejects.toThrow();
    const boIn = (await (
      await send('POST', `/chat/channels/${lkPair.id}/call`, { peerId: 'bo-tab-0001' }, bo.cookie)
    ).json()) as CallJoined;
    // Nobody to connect to: the server forwards.
    expect(boIn.connectTo).toEqual([]);
    expect(boIn.sfu).not.toBeNull();
    const hook = async (event: object, secret = lkSecret) => {
      const body = JSON.stringify(event);
      const token = new AccessToken(lkKey, secret);
      token.sha256 = createHash('sha256').update(body).digest('base64');
      return ctx.request('/api/calls/livekit', {
        method: 'POST',
        body,
        headers: { Authorization: await token.toJwt(), 'Content-Type': 'application/webhook+json' },
      });
    };
    const stranger = {
      event: 'participant_joined',
      room: { name: adaIn.call.id },
      participant: { identity: 'kept-ticket-0001' },
    };
    expect((await hook(stranger, 'y'.repeat(40))).status).toBe(401);
    expect(asked).toEqual([]);
    expect((await hook(stranger)).status).toBe(204);
    expect((await hook({ ...stranger, participant: { identity: 'bo-tab-0001' } })).status).toBe(
      204,
    );
    await vi.waitFor(() =>
      expect(asked).toEqual([
        {
          method: 'RemoveParticipant',
          body: expect.objectContaining({ room: adaIn.call.id, identity: 'kept-ticket-0001' }),
        },
      ]),
    );
    // Bo hangs up: out of the room; a direct call with one left ends, its room is closed.
    await send('POST', `/calls/${adaIn.call.id}/leave`, { peerId: 'bo-tab-0001' }, bo.cookie);
    await vi.waitFor(() =>
      expect(asked.slice(1)).toEqual([
        {
          method: 'RemoveParticipant',
          body: expect.objectContaining({ room: adaIn.call.id, identity: 'bo-tab-0001' }),
        },
        { method: 'DeleteRoom', body: expect.objectContaining({ room: adaIn.call.id }) },
      ]),
    );
    // LiveKit gone (the profile off, the container down): a new call goes browser to browser.
    lkDown = true;
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 31_000);
    const meshIn = (await (
      await send(
        'POST',
        `/chat/channels/${lkPair.id}/call`,
        { peerId: 'ada-tab-0001', video: false },
        ada.cookie,
      )
    ).json()) as CallJoined;
    clock.mockRestore();
    expect(meshIn.sfu).toBeNull();
    await send('POST', `/calls/${meshIn.call.id}/leave`, { peerId: 'ada-tab-0001' }, ada.cookie);
    // No room for it: nothing to send out or close.
    expect(asked).toHaveLength(3);
    lkFetch.mockRestore();
  });
});
