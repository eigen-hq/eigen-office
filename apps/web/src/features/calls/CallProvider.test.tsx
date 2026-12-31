import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountAuthor, CallState, MeResponse } from '@slider/shared';
import { api } from '@/lib/api-client';
import { HAND_OVER_EVENT } from '@/lib/call-handover';
import { queryKeys } from '@/lib/api/keys';
import { CallProvider } from './CallProvider';
import { CallHeadPlace, CallPagePlace, CallPlace } from './components/CallPlace';
import type { CallsSnapshot } from './lib/call-client';
import { Toaster } from '@/components/ui/sonner';

const me: AccountAuthor = { id: 'u1', name: 'Robert Hofmann', type: 'owner', color: 'red' };
const anna: AccountAuthor = { id: 'u2', name: 'Anna Beck', type: 'owner', color: 'blue' };

const call: CallState = {
  id: 'c1',
  workspaceId: 'w1',
  channelId: 'ch1',
  areaId: null,
  kind: 'direct',
  title: '',
  people: [me, anna],
  startedBy: me,
  startedAt: '2026-11-23T10:00:00.000Z',
  video: true,
  peers: [
    { peerId: 'p1', author: me, mic: true, camera: false, screen: false, joinedAt: '' },
    { peerId: 'p2', author: anna, mic: true, camera: false, screen: false, joinedAt: '' },
  ],
  ringing: [],
};

const snapshot = (state: CallState): CallsSnapshot => ({
  me: me.id,
  peerId: 'p1',
  calls: new Map([[state.id, state]]),
  active: {
    callId: state.id,
    channelId: state.channelId,
    workspaceId: 'w1',
    since: 0,
  },
  joining: null,
  local: { mic: true, camera: false, screen: false },
  own: { camera: null, screen: null },
  remote: new Map(),
  speaking: new Set(),
});

// The client's stream, microphone and connections stay out: only what the dock is shown matters.
const fake = vi.hoisted(() => ({
  snap: null as unknown,
  listeners: new Set<() => void>(),
  declined: [] as string[],
  taken: [] as string[],
}));
vi.mock('./lib/call-client', () => ({
  CallClient: class {
    subscribe = (listener: () => void) => {
      fake.listeners.add(listener);
      return () => fake.listeners.delete(listener);
    };
    getSnapshot = () => fake.snap;
    setTell() {}
    signedIn() {}
    goingAway() {}
    decline(callId: string) {
      fake.declined.push(callId);
    }
    takeOver(state: CallState) {
      fake.taken.push(state.id);
    }
  },
}));
// A ringing card that breaks on one call („kaputt“), to see the guard around it; no ring tone.
vi.mock('./components/IncomingCall', () => ({
  IncomingCall: ({ call }: { call: CallState }) => {
    if (call.id === 'kaputt') throw new Error('broken card');
    return <p>Klingelt {call.id}</p>;
  },
}));
vi.mock('./lib/sounds', () => ({ ring: () => () => {}, ringBack: () => () => {} }));

afterEach(() => vi.restoreAllMocks());

describe('CallProvider', () => {
  it('shows the call one is in around the router – no router hook in the dock (it blanked the app)', async () => {
    // The workspace's members: oneself, Anna (in the call) and Ben – only Ben can be rung in.
    const member = (person: AccountAuthor) => ({
      userId: person.id,
      name: person.name,
      color: person.color,
    });
    vi.spyOn(api, 'get').mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/members')
          ? [member(me), member(anna), member({ ...anna, id: 'u9', name: 'Ben Wolf' })]
          : [],
      ),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData<Partial<MeResponse>>(queryKeys.me, {
      user: {
        ...me,
        email: 'r@example.test',
        showExtensions: false,
        phone: null,
        birthday: null,
      },
    } as Partial<MeResponse>);
    fake.snap = snapshot(call);
    // Named by the desktop app to take a call over from its other tab (`desktop/tabs.mjs`).
    window.name = 'slider-call:c1';
    const navigate = vi.fn();
    // No <Router> on purpose: the provider sits around it in `App.tsx`.
    const app = (page: ReactNode) => (
      <QueryClientProvider client={queryClient}>
        <CallProvider navigate={navigate}>{page}</CallProvider>
        {/* Toasts show where the app mounts them (`App`). */}
        <Toaster />
      </QueryClientProvider>
    );
    const { rerender } = render(app(<p>Seite</p>));
    expect(screen.getByText('Seite')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Anruf: Anna Beck' })).toBeTruthy();
    // Taken over once it is heard of, the name read once.
    expect(fake.taken).toEqual(['c1']);
    expect(window.name).toBe('');
    // The desktop app reads it off the page and names its tab in front later, again and again
    // (`desktop/tabs.mjs`): each naming is one more takeover; unmuted, nothing shared, it may move.
    expect(document.documentElement.dataset.call).toBe('c1');
    expect('callStays' in document.documentElement.dataset).toBe(false);
    act(() => {
      window.name = 'slider-call:c1';
      window.dispatchEvent(new Event(HAND_OVER_EVENT));
    });
    expect(fake.taken).toEqual(['c1', 'c1']);
    expect(window.name).toBe('');
    expect(screen.getByRole('button', { name: 'Auflegen' })).toBeTruthy();
    // „Hinzufügen“ (there once the members are loaded): the members not in the call.
    fireEvent.click(await screen.findByRole('button', { name: 'Hinzufügen' }));
    // By their names: a member's row also holds the avatar's initials, hidden from screen readers.
    await waitFor(() =>
      expect(screen.getAllByRole('menuitem')).toEqual([
        screen.getByRole('menuitem', { name: 'Ben Wolf' }),
      ]),
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

    // Twenty in the call (through the server): small, who speaks and how many; on its page, 4 × 4 at once.
    const guests = Array.from({ length: 18 }, (_, i) => ({
      peerId: `p${i + 3}`,
      author: {
        id: `u${i + 3}`,
        name: `Gast ${i + 3}`,
        type: 'owner' as const,
        color: 'green' as const,
      },
      mic: true,
      camera: false,
      screen: false,
      joinedAt: '',
    }));
    fake.snap = snapshot({ ...call, kind: 'group', peers: [...call.peers, ...guests] });
    act(() => fake.listeners.forEach((listener) => listener()));
    expect(screen.queryAllByText(/^Gast \d+$/)).toHaveLength(0);
    // Large it is a page of its own, one below the conversation.
    fireEvent.click(screen.getByRole('button', { name: /20 im Anruf/ }));
    expect(navigate).toHaveBeenLastCalledWith('/w/w1/dateien/chat/ch1/anruf');
    rerender(app(<CallPagePlace />));
    expect(screen.getByText('1 / 2')).toBeTruthy();
    expect(screen.queryAllByText(/^Gast \d+$/)).toHaveLength(14);
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    expect(screen.getByText('2 / 2')).toBeTruthy();
    expect(screen.queryAllByText(/^Gast \d+$/).map((label) => label.textContent)).toEqual([
      'Gast 17',
      'Gast 18',
      'Gast 19',
      'Gast 20',
    ]);

    // Small again: the dock in the corner plays who is heard (Anna).
    rerender(app(<p>Seite</p>));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    fake.snap = {
      ...snapshot(call),
      remote: new Map([
        [
          'p2',
          { audio: new MediaStream(), camera: null, screen: null, state: 'connected' as const },
        ],
      ]),
    };
    act(() => fake.listeners.forEach((listener) => listener()));
    const dock = () => screen.queryByRole('region', { name: 'Anruf: Anna Beck' });
    expect(dock()).toBeTruthy();
    expect(document.querySelectorAll('audio[data-call-audio]')).toHaveLength(1);

    // Where it stands: the list's column before the side bar, large over the page, neither: it
    // floats. The voice's element stays the same one all the way.
    const voice = document.querySelector('audio[data-call-audio]');
    const inPlace = (id: string) => !!screen.queryByTestId(id)?.contains(dock());
    const bar = (
      <div data-testid="bar">
        <CallPlace name="bar" />
      </div>
    );
    const page = (
      <div data-testid="page">
        <CallPagePlace />
      </div>
    );
    const head = (
      <div data-testid="head">
        <CallHeadPlace />
      </div>
    );
    const column = (
      <div data-testid="column">
        <CallPlace name="column" />
      </div>
    );
    const show = (...places: ReactNode[]) => rerender(app(<>{places}</>));
    const keyed = { bar: <div key="bar">{bar}</div>, column: <div key="column">{column}</div> };
    show(keyed.bar, keyed.column);
    expect(inPlace('column')).toBe(true);
    show(keyed.bar, keyed.column, <div key="head">{head}</div>);
    expect(inPlace('head')).toBe(true);
    show(keyed.bar, keyed.column, <div key="page">{page}</div>);
    expect(inPlace('page')).toBe(true);
    show(keyed.bar);
    expect(inPlace('bar')).toBe(true);
    // No browser window of its own here: it floats over the page, and back.
    fireEvent.click(screen.getByRole('button', { name: 'Frei schweben lassen' }));
    expect(inPlace('bar')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Andocken' }));
    expect(inPlace('bar')).toBe(true);
    rerender(app(<p>Seite</p>));
    expect(dock()).toBeTruthy();
    expect(document.querySelector('audio[data-call-audio]')).toBe(voice);

    // A ringing card that breaks with no call going on: declined and said – and the next call
    // that rings shows again (the guard once stayed blank for good).
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ringing = (id: string): CallsSnapshot => ({
      ...snapshot({ ...call, id, peers: [call.peers[1]!], ringing: [me.id] }),
      active: null,
    });
    fake.snap = ringing('kaputt');
    act(() => fake.listeners.forEach((listener) => listener()));
    expect(fake.declined).toEqual(['kaputt']);
    // sonner draws on its next tick.
    expect(
      await screen.findByText(
        'Ein Anruf ließ sich wegen eines Fehlers nicht zeigen und wurde abgelehnt.',
      ),
    ).toBeTruthy();
    fake.snap = ringing('c2');
    act(() => fake.listeners.forEach((listener) => listener()));
    expect(screen.getByText('Klingelt c2')).toBeTruthy();
  });
});
