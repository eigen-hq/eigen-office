import { type ReactNode, useState } from 'react';
import type { CallState } from '@slider/shared';
import { cn } from '@/lib/utils';
import { useCalls } from '../CallProvider';
import { movingPart } from '../lib/moving';
import { callTitle } from '../lib/names';
import { CallClock, CallControls, EnlargeCall, FloatCall } from './CallControls';
import { CallTile, StreamVideo } from './CallTile';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { UserAvatar } from '@/components/user-avatar';
import { CaretLeftIcon, CaretRightIcon, UsersIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** Most tiles shown at once when large: 4 × 4, the rest on further pages. */
const PAGE = 16;
/** Small, up to this many tiles side by side; more and it shows who speaks and how many are there. */
const SMALL_MOST = 4;

/**
 * In which turn each one in the call last spoke (tab id; higher is later) – who comes first.
 * Counted while rendering, when the voices that speak change.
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

/**
 * How it shows: `head` (in the head of its conversation), `small` (in the list's column or floating),
 * `page` (its own page, one below the conversation), `window` (its own).
 */
type CallLook = 'head' | 'small' | 'page' | 'window';

/**
 * The call one is in. Small: its head, the pictures and the buttons in eight rows of the list it
 * stands in – with two one sees the other and oneself in the corner, a shared screen takes the
 * whole picture. Its title opens the conversation. In the head: the pictures side by side over the
 * page's tabs, with more than four those who spoke last. On its page (`CallPage`): the pictures as
 * large as they fit, up to 4 × 4 at once – who spoke last first, the others on further pages. Many
 * people: small and in the head how many are there, too. Its buttons stand in the page's head in
 * both (`CallControls`).
 */
export function CallDock({ call, look }: { call: CallState; look: CallLook }) {
  const { snap, open, enlarge } = useCalls();
  const large = look === 'page';
  const inHead = look === 'head';
  const spoke = useSpokeAt(snap.speaking);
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
  const title = callTitle(call, snap.me);
  const waitingFor = others.length === 0 ? call.ringing : [];
  const rung = waitingFor
    .map((id) => call.people.find((person) => person.id === id))
    .filter((person) => !!person);

  // Who shows a screen: theirs comes first and large.
  const sharer = snap.local.screen
    ? { peerId: me, stream: snap.own.screen, attach: undefined, name: t('Dein Bildschirm') }
    : others
        .filter((peer) => peer.screen)
        .map((peer) => {
          const media = snap.remote.get(peer.peerId);
          return {
            peerId: peer.peerId,
            stream: media?.screen ?? null,
            attach: media?.attach?.screen,
            name: t('Bildschirm von {{split}}', { split: peer.author.name.split(' ')[0] }),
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
                id={me}
                author={self.author}
                label={t('Du')}
                stream={snap.local.camera ? snap.own.camera : null}
                mirrored
                mic={snap.local.mic}
                speaking={snap.speaking.has(me)}
                big={large}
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
            id={peer.peerId}
            author={peer.author}
            label={peer.author.name}
            stream={peer.camera ? (media?.camera ?? null) : null}
            attach={peer.camera ? media?.attach?.camera : undefined}
            mic={peer.mic}
            speaking={snap.speaking.has(peer.peerId)}
            connecting={!media || (media.state !== 'connected' && media.state !== 'closed')}
            big={large}
            className={className}
          />
        );
      },
    })),
  ];
  // Small with many: who speaks, and how many are there (a click shows everyone).
  const many = !large && entries.length > SMALL_MOST;
  const pages = large ? pagesOf(entries, me, heldSpoke ?? spoke) : [entries];
  const at = Math.min(page, pages.length - 1);
  // Back to one page (people left, the dock small): the next pages start at the first, live.
  if (pages.length === 1 && (page !== 0 || heldSpoke)) {
    setPage(0);
    setHeldSpoke(null);
  }
  const shown = many ? [speakerOf(entries, me, spoke)] : pages[at]!;
  const tiles = shown.map((entry) => entry.render(tileClass(large, !!sharer)));
  // Small with one other: them, and oneself in the corner.
  const other = !large && entries.length === 2 && self ? entries[1] : undefined;

  const screen = sharer && (
    <>
      {sharer.stream && <StreamVideo stream={sharer.stream} attach={sharer.attach} fit="contain" />}
      <Badge variant="secondary" className="absolute bottom-1 left-1">
        {sharer.name}
      </Badge>
    </>
  );
  const ringing = (
    <>
      <div className="flex -space-x-2">
        {rung.map((person) => (
          <UserAvatar key={person.id} author={person} size={large ? 'lg' : 'default'} nativeTitle />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t('Klingelt …')}</p>
    </>
  );

  if (inHead) {
    // As many as fit side by side; of more those who spoke last, in the order they came.
    const recent = new Set(
      others
        .map((peer) => peer.peerId)
        .sort((a, b) => (spoke.get(b) ?? 0) - (spoke.get(a) ?? 0))
        .slice(0, sharer ? 2 : SMALL_MOST),
    );
    const most = sharer ? 2 : SMALL_MOST;
    const side = entries.length > most ? entries.filter((entry) => recent.has(entry.key)) : entries;
    // Never wider than a camera's picture is; the page's own picture stands to both sides – always as
    // wide as the buttons on it, which have no ground of their own –, not between them: there it showed
    // as a bright line.
    const tile = 'min-w-0 flex-1';
    const across = side.length + (rung.length > 0 ? 1 : 0);
    return (
      <section
        aria-label={t('Anruf: {{title}}', { title })}
        className="pointer-events-auto relative min-h-0 flex-1 [container-type:size]"
      >
        <div
          data-call-ground
          className="mx-auto flex h-[100cqh] max-w-[calc(100%-5rem)] gap-1 rounded-lg bg-background @2xl:max-w-[calc(100%-15rem)]"
          style={{
            width: sharer
              ? 'calc(100cqh * 16 / 9 + 14rem)'
              : `calc(${across} * 100cqh * 16 / 9 + ${across - 1} * 0.25rem)`,
          }}
        >
          {sharer ? (
            <>
              <div
                {...movingPart('screen')}
                className={cn('relative overflow-hidden rounded-lg bg-muted', tile)}
              >
                {screen}
              </div>
              <div className="flex w-1/4 max-w-56 shrink-0 flex-col gap-1">
                {side.map((entry) => entry.render('min-h-0 flex-1'))}
              </div>
            </>
          ) : (
            <>
              {side.map((entry) => entry.render(tile))}
              {rung.length > 0 && (
                <div
                  {...movingPart('ringing')}
                  className={cn(
                    'flex flex-col items-center justify-center gap-2 rounded-lg bg-muted',
                    tile,
                  )}
                >
                  {ringing}
                </div>
              )}
            </>
          )}
        </div>
        {/* Where the page's own buttons stand in this corner, and as they look. */}
        <div className="absolute top-0 right-0 flex flex-col items-end [--muted-foreground:var(--foreground)]">
          <div className="flex flex-col-reverse items-center @2xl:flex-row">
            <div className="hidden px-1 @2xl:block">
              <CallClock />
            </div>
            <FloatCall size="icon" />
            <EnlargeCall size="icon" />
          </div>
          {entries.length > side.length && (
            <Button
              variant="ghost"
              size="xs"
              aria-label={`${entries.length} ${t('im Anruf')}`}
              onPress={enlarge}
              title={t('Alle zeigen')}
            >
              <UsersIcon data-icon="inline-start" />
              {entries.length}
              <span className="hidden @2xl:inline">{t('im Anruf')}</span>
            </Button>
          )}
        </div>
      </section>
    );
  }

  const pictures = (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {sharer ? (
        <div className={cn('flex min-h-0 flex-1 gap-2', large && 'flex-col lg:flex-row')}>
          <div
            {...movingPart('screen')}
            className={cn(
              'relative flex-1 overflow-hidden rounded-lg bg-muted',
              large ? 'min-h-0' : 'min-h-40',
            )}
          >
            {screen}
          </div>
          {large && (
            <div className="flex shrink-0 gap-1.5 overflow-auto lg:w-56 lg:flex-col">{tiles}</div>
          )}
        </div>
      ) : rung.length > 0 && !large ? (
        <div
          {...movingPart('ringing')}
          className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2 rounded-lg bg-muted"
        >
          {ringing}
        </div>
      ) : many ? (
        <div className="relative flex min-h-40 flex-1 flex-col">
          {tiles}
          <Button
            variant="secondary"
            size="xs"
            onPress={enlarge}
            title={t('Alle zeigen')}
            className="absolute right-1 bottom-1"
          >
            <UsersIcon data-icon="inline-start" />
            {entries.length} {t('im Anruf')}
          </Button>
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
            large ? 'min-h-0' : 'min-h-40',
            gridOf(tiles.length + (rung.length > 0 ? 1 : 0), large),
          )}
        >
          {tiles}
          {rung.length > 0 && (
            <div
              {...movingPart('ringing')}
              className="flex min-h-0 flex-col items-center justify-center gap-2 rounded-lg bg-muted"
            >
              {ringing}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (large) {
    return (
      <section
        aria-label={t('Anruf: {{title}}', { title })}
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-1"
      >
        {pictures}
        {pages.length > 1 && (
          <div className="flex items-center justify-center gap-1">
            <Button
              size="icon"
              aria-label={t('Vorherige Seite')}
              isDisabled={at === 0}
              onPress={() => turnTo(at - 1)}
              variant="ghost"
              title={t('Vorherige Seite')}
            >
              <CaretLeftIcon />
            </Button>
            <span role="status" className="px-1 text-xs text-muted-foreground tabular-nums">
              {at + 1} / {pages.length}
            </span>
            <Button
              size="icon"
              aria-label={t('Nächste Seite')}
              isDisabled={at === pages.length - 1}
              onPress={() => turnTo(at + 1)}
              variant="ghost"
              title={t('Nächste Seite')}
            >
              <CaretRightIcon />
            </Button>
          </div>
        )}
      </section>
    );
  }

  return (
    <Card
      role="region"
      aria-label={t('Anruf: {{title}}', { title })}
      size="sm"
      className="pointer-events-auto flex-1"
    >
      <CardContent className="flex flex-1 flex-col gap-2">
        <header className="flex items-center gap-2">
          <InlineButton
            onPress={() => open(call)}
            title={t('Zur Unterhaltung')}
            className="min-w-0 flex-1 truncate text-left"
          >
            {title}
          </InlineButton>
          <CallClock />
          {look !== 'window' && <FloatCall />}
          <EnlargeCall />
        </header>
        {pictures}
        {/* Its menu opens in the page, not in the call's own window. */}
        <CallControls add={look !== 'window'} className="justify-between" />
      </CardContent>
    </Card>
  );
}

function tileClass(large: boolean, beside: boolean): string {
  if (beside) return 'aspect-video w-40 shrink-0 lg:w-full';
  return large ? 'min-h-0' : 'flex-1';
}

/** Columns: alone one, two side by side, then a square-ish grid. */
function gridOf(count: number, large: boolean): string {
  if (count <= 1) return 'grid-cols-1';
  if (!large) return 'grid-cols-2';
  if (count <= 2) return 'grid-cols-1 md:grid-cols-2';
  if (count <= 4) return 'grid-cols-2';
  if (count <= 9) return 'grid-cols-2 md:grid-cols-3';
  return 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
}
