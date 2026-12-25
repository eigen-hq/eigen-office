import { type ReactNode, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { bringsIntoCall, type CallState } from '@slider/shared';
import { useWorkspaceAgentAvatars } from '@/features/workspaces';
import { AgentAsks } from '@/features/cloud';
import { cloudAgentKeys, useCloudAgent, useCloudAgents, useMe, useMembers } from '@/lib/api';
import { overlayOpen } from '@/lib/overlays';
import { cn } from '@/lib/utils';
import { useCalls } from '../CallProvider';
import { callTitle, duration } from '../lib/names';
import { CallOrders } from './CallOrders';
import { AgentTile, CallTile, StreamVideo } from './CallTile';
import { NotesBadge } from './NotesBadge';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import {
  ArrowsInIcon,
  ArrowsOutIcon,
  ArrowSquareInIcon,
  CaretLeftIcon,
  CaretRightIcon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
  PhoneDisconnectIcon,
  PictureInPictureIcon,
  ScreencastIcon,
  SparkleIcon,
  UserPlusIcon,
  UsersIcon,
  VideoCameraIcon,
  VideoCameraSlashIcon,
} from '@phosphor-icons/react';

/** Ticks once a second while shown – the call's clock. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Most tiles shown at once when large: 4 × 4, the rest on further pages. */
const PAGE = 16;
/** Small, up to this many tiles side by side; more and it shows who speaks and how many are there. */
const SMALL_MOST = 4;

/**
 * In which turn each one in the call last spoke (tab id, `agent` for the agent; higher is later) –
 * who comes first. Counted while rendering, when the voices that speak change.
 */
function useSpokeAt(speaking: ReadonlySet<string>): ReadonlyMap<string, number> {
  const [seen, setSeen] = useState(speaking);
  const [spoke, setSpoke] = useState<{ turn: number; at: ReadonlyMap<string, number> }>(() => ({
    turn: 0,
    at: new Map(),
  }));
  if (seen !== speaking) {
    setSeen(speaking);
    if (speaking.size > 0) {
      const turn = spoke.turn + 1;
      const at = new Map(spoke.at);
      for (const id of speaking) at.set(id, turn);
      setSpoke({ turn, at });
    }
  }
  return spoke.at;
}

interface Entry {
  key: string;
  /** `bare`: without its name (oneself in the corner of the other's picture). */
  render: (className: string, bare?: boolean) => ReactNode;
}

/**
 * Large with more than a page: the first page has oneself and those who spoke last (in the order
 * they joined, so nobody jumps around while two talk), the others follow page by page – in an
 * order held while one looks at a later page (`heldSpoke`).
 */
function pagesOf(entries: Entry[], me: string, spoke: ReadonlyMap<string, number>): Entry[][] {
  if (entries.length <= PAGE) return [entries];
  const order = new Map(entries.map((entry, index) => [entry.key, index]));
  const recent = entries
    .filter((entry) => entry.key !== me)
    .sort(
      (a, b) =>
        (spoke.get(b.key) ?? 0) - (spoke.get(a.key) ?? 0) || order.get(a.key)! - order.get(b.key)!,
    );
  const firstKeys = new Set(
    [...(order.has(me) ? [me] : []), ...recent.map((entry) => entry.key)].slice(0, PAGE),
  );
  const rest = entries.filter((entry) => !firstKeys.has(entry.key));
  const pages = [entries.filter((entry) => firstKeys.has(entry.key))];
  for (let i = 0; i < rest.length; i += PAGE) pages.push(rest.slice(i, i + PAGE));
  return pages;
}

/** Who to show small when many are there: who spoke last but oneself, else the first who came. */
function speakerOf(entries: Entry[], me: string, spoke: ReadonlyMap<string, number>): Entry {
  const others = entries.filter((entry) => entry.key !== me);
  return (
    others.reduce<Entry | null>(
      (best, entry) =>
        !best || (spoke.get(entry.key) ?? 0) > (spoke.get(best.key) ?? 0) ? entry : best,
      null,
    ) ?? entries[0]!
  );
}

/** How it shows: `small` (in the page or floating), `large` (over the content), `window` (its own). */
type CallLook = 'small' | 'large' | 'window';

/**
 * The call one is in. Small: its head, the pictures and the buttons in eight rows of the list it
 * stands in – with two one sees the other and oneself in the corner, a shared screen takes the
 * whole picture. Large: over the page's content, Esc makes it small. Its title opens the
 * conversation (or the called agent's chat). Where an agent writes along, a mark in its head says
 * so; what the agent proposed for other agents waits below the tiles for a yes, what was sent shows
 * how far it got. Many people: small it shows who speaks and how many are there, large up to 4 × 4
 * at once – who spoke last on the first page, the others on further pages.
 */
export function CallDock({ call, look }: { call: CallState; look: CallLook }) {
  const { snap, client, open, openAgent, setExpanded, float, dock } = useCalls();
  const expanded = look === 'large';
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (!expanded || event.key !== 'Escape' || event.defaultPrevented || overlayOpen()) return;
    // Taken: the page under it keeps what is picked or open there.
    event.preventDefault();
    setExpanded(false);
  });
  useEffect(() => {
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, []);
  const now = useNow();
  const voices = useMemo(
    () => (snap.saying ? new Set([...snap.speaking, 'agent']) : snap.speaking),
    [snap.speaking, snap.saying],
  );
  const spoke = useSpokeAt(voices);
  const [page, setPage] = useState(0);
  // Away from the first page the order holds still: who speaks does not pull a tile off the page
  // one is looking at.
  const [heldSpoke, setHeldSpoke] = useState<ReadonlyMap<string, number> | null>(null);
  const turnTo = (next: number) => {
    setPage(next);
    setHeldSpoke(next === 0 ? null : (heldSpoke ?? spoke));
  };
  const me = snap.peerId;
  const self = call.peers.find((peer) => peer.peerId === me);
  const others = call.peers.filter((peer) => peer.peerId !== me);
  const buttonSize = expanded ? 'icon-lg' : 'icon';
  const title = callTitle(call, snap.me);
  const since = snap.active?.since ?? now;
  const waitingFor = others.length === 0 ? call.ringing : [];
  const rung = waitingFor
    .map((id) => call.people.find((person) => person.id === id))
    .filter((person) => !!person);

  // Who shows a screen: theirs comes first and large.
  const sharer = snap.local.screen
    ? { peerId: me, stream: snap.own.screen, attach: undefined, name: 'Dein Bildschirm' }
    : others
        .filter((peer) => peer.screen)
        .map((peer) => {
          const media = snap.remote.get(peer.peerId);
          return {
            peerId: peer.peerId,
            stream: media?.screen ?? null,
            attach: media?.attach?.screen,
            name: `Bildschirm von ${peer.author.name.split(' ')[0]}`,
          };
        })[0];

  const entries: Entry[] = [
    ...(self
      ? [
          {
            key: me,
            render: (className: string, bare?: boolean) => (
              <CallTile
                bare={bare}
                key={me}
                author={self.author}
                label="Du"
                stream={snap.local.camera ? snap.own.camera : null}
                mirrored
                mic={snap.local.mic}
                speaking={snap.speaking.has(me)}
                big={expanded}
                className={className}
              />
            ),
          },
        ]
      : []),
    ...others.map((peer) => ({
      key: peer.peerId,
      render: (className: string) => {
        const media = snap.remote.get(peer.peerId);
        return (
          <CallTile
            key={peer.peerId}
            author={peer.author}
            label={peer.author.name}
            stream={peer.camera ? (media?.camera ?? null) : null}
            attach={peer.camera ? media?.attach?.camera : undefined}
            mic={peer.mic}
            speaking={snap.speaking.has(peer.peerId)}
            connecting={!media || (media.state !== 'connected' && media.state !== 'closed')}
            big={expanded}
            className={className}
          />
        );
      },
    })),
    ...(call.agent
      ? [
          {
            key: 'agent',
            render: (className: string) => (
              <AgentTile
                key="agent"
                agent={call.agent!}
                workspaceId={call.workspaceId}
                saying={snap.saying}
                onSendAway={call.agent?.invitedBy ? () => client.sendAgentAway() : undefined}
                big={expanded}
                className={className}
              />
            ),
          },
        ]
      : []),
  ];
  // Small with many: who speaks, and how many are there (a click shows everyone).
  const many = !expanded && entries.length > SMALL_MOST;
  const pages = expanded ? pagesOf(entries, me, heldSpoke ?? spoke) : [entries];
  const at = Math.min(page, pages.length - 1);
  // Back to one page (people left, the dock small): the next pages start at the first, live.
  if (pages.length === 1 && (page !== 0 || heldSpoke)) {
    setPage(0);
    setHeldSpoke(null);
  }
  const shown = many ? [speakerOf(entries, me, spoke)] : pages[at]!;
  const tiles = shown.map((entry) => entry.render(tileClass(expanded, !!sharer)));
  // Small with one other: them, and oneself in the corner.
  const other = !expanded && entries.length === 2 && self ? entries[1] : undefined;
  /** Small with several pictures side by side. */
  const split = !sharer && rung.length === 0 && !many && !other && tiles.length > 1;
  const count = (className: string) => (
    <Button
      variant="secondary"
      size="xs"
      onPress={() => setExpanded(true)}
      title="Alle zeigen"
      className={className}
    >
      <UsersIcon data-icon="inline-start" />
      {entries.length} im Anruf
    </Button>
  );

  return (
    <Card
      role="region"
      aria-label={`Anruf: ${title}`}
      size="sm"
      className={cn('pointer-events-auto flex-1', expanded && 'min-h-0')}
    >
      <CardContent className={cn('flex flex-1 flex-col gap-2', expanded && 'min-h-0')}>
        <header className="flex items-center gap-2">
          <span className="size-2 shrink-0 rounded-full bg-green-600" aria-hidden />
          <InlineButton
            onPress={() => open(call)}
            title={call.channelId ? 'Zur Unterhaltung' : 'Zum Chat'}
            className="min-w-0 flex-1 truncate text-left"
          >
            {title}
          </InlineButton>
          {expanded && <NotesBadge call={call} />}
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {duration(now - since)}
          </span>
          {look !== 'window' && (
            <Button
              size="icon-xs"
              aria-label={dock ? 'Andocken' : 'Frei schweben lassen'}
              onPress={dock ?? float}
              variant="ghost"
              title={dock ? 'Andocken' : 'Frei schweben lassen'}
            >
              {dock ? <ArrowSquareInIcon /> : <PictureInPictureIcon />}
            </Button>
          )}
          <Button
            size="icon-xs"
            aria-label={expanded ? 'Verkleinern' : 'Vergrößern'}
            onPress={() => setExpanded(!expanded)}
            variant="ghost"
            title={expanded ? 'Verkleinern' : 'Vergrößern'}
          >
            {expanded ? <ArrowsInIcon /> : <ArrowsOutIcon />}
          </Button>
        </header>

        {/* In words small too, so nobody speaks unaware: the head has no room, so over the picture, or
            above several. */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          {!expanded && (
            <div
              className={cn('flex', split ? 'justify-center pb-1.5' : 'absolute top-1 left-1 z-10')}
            >
              <NotesBadge call={call} align="start" />
            </div>
          )}
          {sharer ? (
            <div className={cn('flex min-h-0 flex-1 gap-2', expanded && 'flex-col lg:flex-row')}>
              <div
                className={cn(
                  'relative min-h-40 flex-1 overflow-hidden rounded-lg bg-background ring-1 ring-border',
                  expanded && 'min-h-0',
                )}
              >
                {sharer.stream && (
                  <StreamVideo stream={sharer.stream} attach={sharer.attach} fit="contain" />
                )}
                <Badge variant="secondary" className="absolute bottom-1 left-1">
                  {sharer.name}
                </Badge>
              </div>
              {expanded && (
                <div className="flex shrink-0 gap-1.5 overflow-auto lg:w-56 lg:flex-col">
                  {tiles}
                </div>
              )}
            </div>
          ) : rung.length > 0 ? (
            <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2 rounded-lg bg-muted ring-1 ring-border">
              <div className="flex -space-x-2">
                {rung.map((person) => (
                  <UserAvatar key={person.id} author={person} size={expanded ? 'lg' : 'default'} />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Klingelt …</p>
            </div>
          ) : many ? (
            <div className="relative flex min-h-40 flex-1 flex-col">
              {tiles}
              {count('absolute right-1 bottom-1')}
            </div>
          ) : other ? (
            <div className="relative flex min-h-40 flex-1 flex-col">
              {other.render('flex-1')}
              {entries[0]!.render('absolute right-1 bottom-1 aspect-video w-1/3 bg-card', true)}
            </div>
          ) : (
            <div
              className={cn(
                'grid flex-1 auto-rows-fr gap-1.5',
                expanded ? 'min-h-0' : 'min-h-40',
                gridOf(tiles.length, expanded),
              )}
            >
              {tiles}
            </div>
          )}
        </div>

        {pages.length > 1 && (
          <div className="flex items-center justify-center gap-1">
            <Button
              size="icon"
              aria-label="Vorherige Seite"
              isDisabled={at === 0}
              onPress={() => turnTo(at - 1)}
              variant="ghost"
              title="Vorherige Seite"
            >
              <CaretLeftIcon />
            </Button>
            <span role="status" className="px-1 text-xs text-muted-foreground tabular-nums">
              {at + 1} / {pages.length}
            </span>
            <Button
              size="icon"
              aria-label="Nächste Seite"
              isDisabled={at === pages.length - 1}
              onPress={() => turnTo(at + 1)}
              variant="ghost"
              title="Nächste Seite"
            >
              <CaretRightIcon />
            </Button>
          </div>
        )}

        {call.agent && <CallAsks workspaceId={call.workspaceId} agentId={call.agent.id} />}

        <CallOrders
          orders={call.orders}
          onAnswer={(orderId, send) => client.answerOrder(orderId, send)}
          onOpen={(agentId, orderId) => openAgent(call.workspaceId, agentId, orderId)}
        />

        <div
          className={cn('flex items-center', expanded ? 'justify-center gap-2' : 'justify-between')}
        >
          <Button
            size={buttonSize}
            variant={snap.local.mic ? 'outline' : 'destructive'}
            aria-label={snap.local.mic ? 'Stummschalten' : 'Mikrofon an'}
            onPress={() => client.toggleMic()}
            title={snap.local.mic ? 'Stummschalten' : 'Mikrofon an'}
          >
            {snap.local.mic ? <MicrophoneIcon /> : <MicrophoneSlashIcon />}
          </Button>
          <Button
            size={buttonSize}
            variant={snap.local.camera ? 'outline' : 'destructive'}
            aria-label={snap.local.camera ? 'Kamera aus' : 'Kamera an'}
            onPress={() => void client.toggleCamera()}
            title={snap.local.camera ? 'Kamera aus' : 'Kamera an'}
          >
            {snap.local.camera ? <VideoCameraIcon /> : <VideoCameraSlashIcon />}
          </Button>
          <Button
            size={buttonSize}
            variant={snap.local.screen ? 'default' : 'outline'}
            aria-label={snap.local.screen ? 'Teilen beenden' : 'Bildschirm teilen'}
            onPress={() => void client.toggleScreen()}
            title={snap.local.screen ? 'Teilen beenden' : 'Bildschirm teilen'}
          >
            {snap.local.screen ? <ScreencastIcon /> : <ScreencastIcon />}
          </Button>
          {/* Its menu opens in the page, not in the call's own window. */}
          {look !== 'window' && <AddToCall call={call} me={snap.me} size={buttonSize} />}
          {expanded ? (
            <Button variant="destructive" size="lg" onPress={() => void client.leave()}>
              <PhoneDisconnectIcon data-icon="inline-start" />
              Auflegen
            </Button>
          ) : (
            <Button
              variant="destructive"
              size={buttonSize}
              aria-label="Auflegen"
              onPress={() => void client.leave()}
              title="Auflegen"
            >
              <PhoneDisconnectIcon />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * „Hinzufügen“: first a new agent, made for the call (picked on open – ↵ brings it), then one's own
 * private agents and the area's ones one may write to (`bringsIntoCall`), newest first – while no
 * agent is in the call – and below them the workspace's other members, who are rung into it.
 */
function AddToCall({
  call,
  me,
  size,
}: {
  call: CallState;
  me: string | null;
  size: 'icon' | 'icon-lg';
}) {
  const { client } = useCalls();
  const queryClient = useQueryClient();
  const agents = useCloudAgents(call.workspaceId);
  const members = useMembers(call.workspaceId);
  const avatarOf = useWorkspaceAgentAvatars(call.workspaceId);
  const bring = (agentId: string | null) =>
    void client.bringAgent(agentId).then((brought) => {
      if (brought && !agentId)
        void queryClient.invalidateQueries({ queryKey: cloudAgentKeys.list(call.workspaceId) });
    });
  // Not the active workspace's: the dock stands outside the router (`useWorkspaceAgentAvatars`).
  const agentsOn = useMe()
    .data?.workspaces?.find((each) => each.id === call.workspaceId)
    ?.ai.includes('agents');
  const agentActions: MenuAction[] =
    call.agent || !agentsOn
      ? []
      : [
          {
            label: 'Neuer Agent',
            key: 'new-agent',
            icon: <SparkleIcon />,
            onSelect: () => bring(null),
          },
          ...(agents.data ?? [])
            .filter((agent) => agent.canWrite && bringsIntoCall(agent, call.areaId))
            .slice(0, 10)
            .map((agent) => ({
              label: agent.title,
              key: agent.id,
              icon: (
                <img src={avatarOf(agent.id)} alt="" className="size-5 rounded-lg object-cover" />
              ),
              onSelect: () => bring(agent.id),
            })),
        ];
  const inCall = new Set(call.peers.map((peer) => peer.author.id));
  const people: MenuAction[] = (members.data ?? [])
    .filter((member) => member.userId !== me && !inCall.has(member.userId))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((member, index) => {
      const ringing = call.ringing.includes(member.userId);
      return {
        label: member.name,
        key: member.userId,
        icon: (
          <UserAvatar
            author={{ name: member.name, color: member.color, type: 'owner' }}
            size="sm"
          />
        ),
        onSelect: () => void client.invite(member.userId),
        disabled: ringing,
        title: ringing ? 'Klingelt gerade' : undefined,
        divider: index === 0 && agentActions.length > 0,
      };
    });
  const actions = [...agentActions, ...people];
  if (actions.length === 0) return null;
  return (
    <ActionMenu
      label={call.agent ? 'Person dazuholen' : 'Hinzufügen'}
      triggerIcon={UserPlusIcon}
      triggerVariant="outline"
      triggerSize={size}
      pickFirst={!call.agent}
      actions={actions}
    />
  );
}

function tileClass(expanded: boolean, beside: boolean): string {
  if (beside) return 'aspect-video w-40 shrink-0 lg:w-full';
  return expanded ? 'min-h-0' : 'flex-1';
}

/** Columns: alone one, two side by side, then a square-ish grid. */
function gridOf(count: number, expanded: boolean): string {
  if (count <= 1) return 'grid-cols-1';
  if (!expanded) return 'grid-cols-2';
  if (count <= 2) return 'grid-cols-1 md:grid-cols-2';
  if (count <= 4) return 'grid-cols-2';
  if (count <= 9) return 'grid-cols-2 md:grid-cols-3';
  return 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
}

/**
 * What the agent in the call wants done that waits for a click (deleting, sending, …): its open
 * cards, under the tiles – said in the call, clicked here, without opening its chat. Decided, a
 * card goes; the agent says what came of it.
 */
function CallAsks({ workspaceId, agentId }: { workspaceId: string; agentId: string }) {
  const agent = useCloudAgent(workspaceId, agentId).data;
  const open = (agent?.chats ?? []).flatMap((chat) =>
    chat.messages.flatMap((message) => (message.asks ?? []).filter((ask) => ask.state === 'open')),
  );
  if (open.length === 0) return null;
  return (
    <AgentAsks
      workspaceId={workspaceId}
      agentId={agentId}
      asks={open}
      className="mt-0 max-h-44 overflow-y-auto"
    />
  );
}
