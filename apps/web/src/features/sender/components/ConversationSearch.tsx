import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import {
  DELETED_ACCOUNT_NAME,
  type AccountAuthor,
  type SenderAgent,
  type SenderChannel,
  type SenderMessageHit,
} from '@slider/shared';
import { useOpenSenderDirect, useSenderMessageSearch } from '@/lib/api';
import { isSearchKey } from '@/lib/keyboard';
import { searchKeyLabel } from '@/lib/platform';
import { AgentAvatar, AreaDot } from '@/features/cloud';
import { WorkspaceMark } from '@/features/workspaces';
import {
  Avatar,
  cn,
  Icon,
  IconButton,
  Kbd,
  PopoverPanel,
  TextField,
  useDebounced,
  useDismiss,
  useFocusLoop,
} from '@/ui';
import { useSender } from '../hooks/useSender';
import { searchConversations } from '../lib/search';
import { MailHitRows, useMailHits } from './mail/MailHits';
import { markupPlain } from '../lib/markup';

/** A hit of the header's search – ↑↓ step through them all, files and chats alike. */
export const HIT = 'data-bar-hit';
/** The search: its field and the panel of its hits under it. */
const FIELD = 'data-bar-search';

export const hitClass =
  'flex h-8 w-full shrink-0 items-center gap-2.5 rounded-chip px-2.5 text-left text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg focus-visible:-outline-offset-2';

/**
 * Where a page shows the header's hits itself (Cloud's „Suche“): ↓ in the field goes to its first.
 * Its hits are those marked `HIT` and the files' names (`[data-name]`), in the order they stand.
 */
export const PAGE_HITS = 'data-page-hits';
export const PAGE_HIT = `[${HIT}], [data-name]`;

/** The hits of the search something stands in – in its panel, else on the page. */
const hitsIn = (element: Element) => {
  const own = element.closest(`[${FIELD}]`)?.querySelectorAll<HTMLElement>(`[${HIT}]`);
  if (own?.length) return [...own];
  return [
    ...(document.querySelector(`[${PAGE_HITS}]`)?.querySelectorAll<HTMLElement>(PAGE_HIT) ?? []),
  ];
};

/** The header's field, back from its hits (↑ on the first). */
export const toSearchField = () =>
  document.querySelector<HTMLInputElement>(`[${FIELD}] input`)?.focus();

/** On the hits' list: ↑↓ step through them; ↑ on the first goes back to the field. */
function stepHits(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const all = hitsIn(event.currentTarget);
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  const next = all[at + (event.key === 'ArrowDown' ? 1 : -1)];
  if (next) next.focus();
  else if (event.key === 'ArrowUp')
    event.currentTarget.closest(`[${FIELD}]`)?.querySelector<HTMLInputElement>('input')?.focus();
}

/** Narrower than this, the header's middle shows a magnifier instead of the field. */
const FIELD_MIN_PX = 200;

/**
 * The app's search, in the middle of the header (Cloud, Sender – `HeaderCenter`). With `hits`
 * (Sender), found while one types, in a panel right under the field; without (Cloud), the page
 * shows what it finds and nothing opens under the field. ↓ steps into the hits, ↑↓ through them,
 * Enter opens the one stepped to – Enter in the field opens nothing (the user, 2026-12-15: „mindestens
 * einmal mit der Pfeiltaste nach unten“). Tab goes round field and hits, Esc empties the field and then
 * leaves it, a click elsewhere closes the hits. ⇧⌘F types here, always – a page's own field is
 * ⌘F's (`ViewSearch`). Where the header has no room for it (a phone), a magnifier lays it over
 * the header's row. It lies quiet until one points at it, is in it or has typed (the user, 2026-12-15: „ohne Rahmen und schmaler und
 * erst on Hover wird die breit oder halt wenn ich ⌘⇧F drücke“).
 */
export function HeaderSearch({
  query,
  onQuery,
  label,
  hits,
  inBar = false,
  autoFocus = false,
}: {
  query: string;
  onQuery: (query: string) => void;
  label: string;
  /**
   * In a side bar's row (Cloud, Sender wide – no header): from its left, never the magnifier, its
   * hits wider than the bar.
   */
  inBar?: boolean;
  /** Typed into at once: the folded bar's magnifier unfolded it for this. */
  autoFocus?: boolean;
  /**
   * What `query` finds, in a panel under the field; a pick calls `onPicked`. Without it, no
   * panel: the page shows what the query finds (Cloud's `SearchResults`).
   */
  hits?: (onPicked: () => void) => ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // The hits show while one is at the field – typing, focused, clicked –, not for a query that
  // came with the address (a step back, a reload).
  const [open, setOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  // Narrow: the field over the header's row, from the magnifier or ⇧⌘F.
  const [over, setOver] = useState(false);
  const covering = narrow && over;
  const shown = hits !== undefined && open && query.trim() !== '';
  // Not at it, not pointed at and nothing typed, it lies quiet: no glass, its sign, word and key
  // close together in the middle (`compact` wide, as measured from `ghost`). At it or under the
  // pointer, it grows to its full width from there and its glass fades in.
  const [at, setAt] = useState(false);
  const [pointed, setPointed] = useState(false);
  const quiet = !at && !pointed && query === '';
  const ghost = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ghost.current;
    if (!element) return;
    // A pixel or two over, so the word is never cut.
    const measure = () => setCompact(Math.ceil(element.getBoundingClientRect().width) + 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [narrow, over]);
  useLayoutEffect(() => {
    const middle = root.current?.parentElement;
    if (!middle || inBar) return;
    const observer = new ResizeObserver(() => {
      const now = middle.clientWidth < FIELD_MIN_PX;
      setNarrow(now);
      // Wide again: the field stands in its place, the row's sides come back.
      if (!now) setOver(false);
    });
    observer.observe(middle);
    return () => observer.disconnect();
  }, [inBar]);
  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);
  const leave = () => {
    setOpen(false);
    setOver(false);
  };
  // A press elsewhere closes it; its Esc is its own (below) – taken anywhere on the page, it would
  // keep a dialog opened over the hits (⌘K's panel) from closing.
  useDismiss({ open: shown || covering, onDismiss: leave, refs: [root], escape: false });
  useFocusLoop(root, shown);
  // Laid over the row, it takes the typing.
  useEffect(() => {
    if (covering) field.current?.focus();
  }, [covering]);
  const onKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!isSearchKey(event, 'main')) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (narrow && !over) setOver(true);
    else {
      field.current?.focus();
      field.current?.select();
    }
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const picked = () => {
    onQuery('');
    leave();
  };
  return (
    <search
      ref={root}
      {...{ [FIELD]: '' }}
      data-header-search={covering ? 'over' : shown ? 'open' : undefined}
      className={cn(
        'flex w-full',
        inBar ? 'min-w-0 justify-start' : 'justify-center',
        covering && 'absolute inset-0 z-(--z-raised) items-center px-4',
      )}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        // Taken here: nothing behind the search (a panel, the page) takes the same Esc.
        event.preventDefault();
        event.stopPropagation();
        if (query !== '') {
          onQuery('');
          field.current?.focus();
        } else {
          leave();
          field.current?.blur();
        }
      }}
    >
      {narrow && !over ? (
        <IconButton
          icon="search"
          label={label}
          title={`Suchen (${searchKeyLabel('main')})`}
          variant="glass"
          size="lg"
          onClick={() => setOver(true)}
        />
      ) : (
        <div
          // 100% ↔ px, both lengths: the width animates (`none` or `fit-content` would jump).
          className={cn(
            'relative w-full transition-[max-width] duration-300 ease-out motion-reduce:transition-none',
            quiet ? 'max-w-(--compact,fit-content)' : 'max-w-full',
          )}
          style={compact === null ? undefined : ({ '--compact': `${compact}px` } as CSSProperties)}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setPointed(true);
          }}
          onPointerLeave={() => setPointed(false)}
          onFocus={() => setAt(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setAt(false);
          }}
          onMouseDown={(event) => {
            // The magnifier and the key are the field too – in the quiet cluster half of it.
            const target = event.target as Element;
            if (target === field.current || target.closest('[data-popover-panel]')) return;
            event.preventDefault();
            field.current?.focus();
          }}
        >
          {/* The quiet cluster as it lays out, unseen: its width is `compact`. */}
          <div
            ref={ghost}
            aria-hidden
            className="pointer-events-none invisible absolute top-0 left-0 flex w-max items-center gap-3 px-3 text-sm"
          >
            <span className="size-5 shrink-0" />
            <span>Suchen</span>
            <Kbd>{searchKeyLabel('main')}</Kbd>
          </div>
          <TextField
            ref={field}
            type="search"
            icon="search"
            aria-label={label}
            placeholder="Suchen"
            // One inset edge at both ends (transparent when quiet), so it fades instead of jumping.
            // Quiet, Chrome's hidden clear button would still take its room and cut the word.
            fieldClassName={cn(
              'duration-300 ease-out motion-reduce:transition-none',
              quiet &&
                'cursor-text bg-transparent! backdrop-filter-none! [box-shadow:inset_0_0_0_1px_transparent]! hover:[box-shadow:inset_0_0_0_1px_var(--color-hairline)]!',
            )}
            value={query}
            onChange={(event) => {
              onQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            trailing={query === '' ? <Kbd>{searchKeyLabel('main')}</Kbd> : undefined}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                hitsIn(event.currentTarget)[0]?.focus();
              }
            }}
          />
          {shown && hits && (
            <PopoverPanel
              padding="md"
              className={cn(
                'max-h-[min(32rem,calc(100dvh-5rem))] overflow-x-hidden overflow-y-auto',
                inBar ? 'w-[min(400px,calc(100vw-32px))]' : 'w-full',
              )}
            >
              {hits(picked)}
            </PopoverPanel>
          )}
        </div>
      )}
    </search>
  );
}

/**
 * The conversations and people a query finds, as rows of a bar's hits. A click on one is the
 * conversation; on a person one has not written with yet, it starts an empty one.
 */
export function ConversationHitRows({ query, onPicked }: { query: string; onPicked: () => void }) {
  const ui = useSender();
  const navigate = useNavigate();
  const open = useOpenSenderDirect(ui.workspace.id);
  const [starting, setStarting] = useState<string | null>(null);
  const hits = searchConversations(ui.home, ui.me.id, query);
  const go = (to: string) => {
    onPicked();
    void navigate(to);
  };
  const start = (person: AccountAuthor) => {
    if (starting) return;
    setStarting(person.id);
    open.mutate(person.id, {
      onSuccess: (channel) => go(ui.pathOf(channel)),
      onError: (error) => ui.notify(error.message, 'danger'),
      onSettled: () => setStarting(null),
    });
  };
  return hits.map((hit) =>
    'type' in hit ? (
      <button
        key={hit.id}
        type="button"
        role="listitem"
        {...{ [HIT]: '' }}
        aria-busy={starting === hit.id}
        className={cn(hitClass, starting === hit.id && 'bg-hover text-fg')}
        onClick={() => start(hit)}
      >
        <Avatar author={hit} size={18} />
        <span className="min-w-0 flex-1 truncate">{hit.name}</span>
      </button>
    ) : (
      <button
        key={hit.id}
        type="button"
        role="listitem"
        {...{ [HIT]: '' }}
        className={hitClass}
        onClick={() => go('title' in hit ? ui.agentPath(hit.id) : ui.pathOf(hit))}
      >
        <span className="flex size-[18px] shrink-0 items-center justify-center">
          <ConversationMark conversation={hit} />
        </span>
        <span className="min-w-0 flex-1 truncate">{'title' in hit ? hit.title : hit.name}</span>
        {!('title' in hit) && hit.kind === 'channel' && (
          <span className="max-w-[45%] shrink-0 truncate text-xs text-fg-subtle">
            {ui.home?.areas.find((area) => area.id === hit.areaId)?.name}
          </span>
        )}
      </button>
    ),
  );
}

/**
 * Messages with the words, in any conversation one sees (the server reads them): a click opens
 * the conversation with them searched there.
 */
function MessageHitRows({
  hits,
  query,
  onPicked,
}: {
  hits: SenderMessageHit[];
  query: string;
  onPicked: () => void;
}) {
  const ui = useSender();
  const navigate = useNavigate();
  const all = [
    ...(ui.home?.areas.flatMap((area) => area.channels) ?? []),
    ...(ui.home?.groups ?? []),
    ...(ui.home?.direct ?? []),
  ];
  return hits.flatMap((hit) => {
    const channel = all.find((each) => each.id === hit.channelId);
    if (!channel) return [];
    const who = hit.name ?? DELETED_ACCOUNT_NAME;
    return [
      <button
        key={hit.messageId}
        type="button"
        role="listitem"
        {...{ [HIT]: '' }}
        title={`${channel.name} | ${who}: ${markupPlain(hit.text)}`}
        className={hitClass}
        onClick={() => {
          onPicked();
          void navigate(ui.pathOf(channel), { state: { find: query } });
        }}
      >
        <span className="flex size-[18px] shrink-0 items-center justify-center">
          <ConversationMark conversation={channel} />
        </span>
        <span className="min-w-0 flex-1 truncate">{markupPlain(hit.text)}</span>
        <span className="max-w-[40%] shrink-0 truncate text-xs text-fg-subtle">{channel.name}</span>
      </button>,
    ];
  });
}

/**
 * Sender's hits: the conversations and people, then the messages with the words, then the mails,
 * in the header's search (`HeaderSearch`).
 */
export function ConversationHits({ query, onPicked }: { query: string; onPicked: () => void }) {
  const ui = useSender();
  const settled = useDebounced(query.trim(), 150);
  const mails = useMailHits(ui.workspace.id, settled);
  const found = useSenderMessageSearch(ui.workspace.id, settled);
  const messages = settled.length >= 2 ? (found.data ?? []) : [];
  const chats = searchConversations(ui.home, ui.me.id, query).length > 0;
  const none =
    !chats &&
    messages.length === 0 &&
    mails.threads.length === 0 &&
    settled === query.trim() &&
    !mails.settling &&
    !found.isFetching;
  const line = <div role="separator" className="mx-2 my-2 shrink-0 border-t border-hairline" />;
  return (
    <div role="list" aria-label="Treffer" className="flex flex-col gap-0.5" onKeyDown={stepHits}>
      <ConversationHitRows query={query} onPicked={onPicked} />
      {chats && messages.length > 0 && line}
      <MessageHitRows hits={messages} query={settled} onPicked={onPicked} />
      {(chats || messages.length > 0) && mails.threads.length > 0 && line}
      <MailHitRows threads={mails.threads} onPicked={onPicked} />
      {none && (
        <p className="px-2.5 py-1 text-xs leading-4.5 text-fg-subtle">
          Kein Chat, keine Nachricht, keine Mail und niemand heißt so.
        </p>
      )}
    </div>
  );
}

/** A conversation's mark: an agent's face, a person, a group, an area. */
export function ConversationMark({ conversation }: { conversation: SenderChannel | SenderAgent }) {
  const ui = useSender();
  if ('title' in conversation)
    return <AgentAvatar id={conversation.id} size={18} className="rounded-mark" />;
  if (conversation.person) return <Avatar author={conversation.person} size={18} />;
  if (conversation.kind === 'group') return <Icon name="groups" size={18} />;
  if (conversation.kind === 'channel') return <Icon name="chatBubble" size={16} />;
  const area = ui.home?.areas.find((each) => each.id === conversation.areaId);
  return area?.root ? (
    <WorkspaceMark name={ui.workspace.name} logoUrl={ui.workspace.logoUrl} size={18} />
  ) : (
    <AreaDot color={area?.color ?? 'blue'} />
  );
}
