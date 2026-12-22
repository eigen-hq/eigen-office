import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  DELETED_ACCOUNT_NAME,
  type AccountAuthor,
  type SenderAgent,
  type SenderChannel,
} from '@slider/shared';
import { useCloudSearch, useMembers, useOpenSenderDirect, useSenderMessageSearch } from '@/lib/api';
import { formatRelativeTime } from '@/lib/format';
import { CLOUD_THREAD_PARAM, routes } from '@/lib/routes';
import {
  HIT,
  markupPlain,
  PAGE_HIT,
  PAGE_HITS,
  searchConversations,
  toSearchField,
  useMailHits,
  useSenderOrNull,
} from '@/features/sender';
import { isModKey } from '@/lib/keyboard';
import { useSearchKey } from '@/shell/SearchOpener';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SELECT_ID } from '@/components/ui/grid-list';
import { cn } from '@/lib/utils';
import { useDebounced } from '@/hooks/use-debounced';
import { AgentAvatar } from './components/AgentAvatar';
import { AreaMark } from './components/AreaMark';
import { CloudPage } from './components/CloudPage';
import { FileBrowser, FileBrowserSkeleton } from './components/FileBrowser';
import { useBarSearch, type SearchPlace } from './hooks/useBarSearch';
import { useCloud } from './hooks/useCloud';
import { Button, LinkButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/user-avatar';
import { ChatCircleIcon, EnvelopeSimpleIcon, UsersThreeIcon } from '@phosphor-icons/react';

/** A hit: shadcn's ghost button (or link) as a row of the page. */
const rowClass = 'h-14 w-full justify-start gap-3 px-3 text-left font-normal';

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 text-base font-semibold text-foreground">
        {title}
        {count !== undefined && (
          <span className="font-mono text-sm font-normal text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </h2>
      {children}
    </section>
  );
}

function Lines({ title, note }: { title: string; note?: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-sm font-medium text-foreground">{title}</span>
      {note && <span className="truncate text-xs text-muted-foreground">{note}</span>}
    </span>
  );
}

/**
 * What is searched for, typed where the path stands – the page opens with it in hand (⇧⌘F, the
 * side bar's „Suchen“), ⇧⌘F goes back to it. Esc empties it, empty it closes the search.
 */
function SearchField({
  query,
  onQuery,
  onClose,
}: {
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  useSearchKey(() => {
    field.current?.focus();
    field.current?.select();
  });
  return (
    // `data-bar-search`: where ↑ on the first hit comes back to (`toSearchField`).
    <span data-bar-search="" className="flex min-w-0 flex-1">
      <Input
        ref={field}
        type="search"
        aria-label="Dateien, Bereiche, Chats, Personen und Mails suchen"
        placeholder="Wonach suchst du?"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          // ↵ opens nothing; ↓ steps into the hits (then ↑↓, ↵ opens one).
          if (event.key === 'Enter') event.preventDefault();
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            document.querySelector(`[${PAGE_HITS}]`)?.querySelector<HTMLElement>(PAGE_HIT)?.focus();
          }
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          if (query !== '') onQuery('');
          else onClose();
        }}
        // Esc empties it: no browser clear button besides.
        className="min-w-0 flex-1 [&::-webkit-search-cancel-button]:hidden"
      />
    </span>
  );
}

/**
 * What the side bar's search finds, in detail, in the page's place while one searches: the
 * files as a list (picked, opened, moved as anywhere) – what is called so, then what says so –,
 * the areas, the mails, the chats and people. „Ort“ and „Von“ narrow the files; the bar shows names only,
 * short. What was searched for stands where the path stands; a hit opens over it, the search a step back.
 */
export function SearchResults() {
  const ui = useCloud();
  const sender = useSenderOrNull();
  const navigate = useNavigate();
  const { query, setQuery, place, setPlace, owner, setOwner, closeSearch } = useBarSearch();
  const narrowed = place !== '' || owner !== '';
  const settled = useDebounced(query, 150);
  const search = useCloudSearch(ui.workspace.id, settled.trim(), {
    in: 'all',
    area: place || undefined,
    owner: owner || undefined,
  });
  const members = useMembers(ui.workspace.id);
  const places: { value: SearchPlace; label: string }[] = [
    { value: '', label: 'Alle Orte' },
    ...(ui.home?.ownFiles !== false ? [{ value: 'own', label: ui.ownFiles.name }] : []),
    { value: 'shared', label: 'Mit mir geteilt' },
    ...(ui.home?.areas ?? []).map((area) => ({ value: area.id, label: area.name })),
  ];
  const owners = [
    { value: '', label: 'Von allen' },
    { value: ui.userId, label: 'Von mir' },
    ...(members.data ?? [])
      .filter((member) => member.userId !== ui.userId)
      .map((member) => ({ value: member.userId, label: member.name })),
  ];
  const open = useOpenSenderDirect(ui.workspace.id);
  const [starting, setStarting] = useState<string | null>(null);
  const words = query.trim().toLocaleLowerCase('de');
  // Emptied, no files: the query keeps its last hits as placeholder data, disabled too.
  const nodes = words === '' ? [] : (search.data?.nodes ?? []);
  // „Ort“ and „Von“ narrow the files: the areas, chats and people stand only while nothing does.
  const areas =
    narrowed || words === ''
      ? []
      : (ui.home?.areas ?? []).filter((area) => area.name.toLocaleLowerCase('de').includes(words));
  // An area's own chat is the area's: found as the area, it stands there once.
  const shown = new Set(areas.map((area) => area.id));
  const chats = (
    !narrowed && sender ? searchConversations(sender.home, sender.me.id, query) : []
  ).filter((chat) => !('kind' in chat && chat.kind === 'area' && shown.has(chat.areaId ?? '')));
  // Subject, names, addresses and what they say – every mailbox and folder; „Ort“ and „Von“ are
  // the files'.
  const mails = useMailHits(ui.workspace.id, narrowed ? '' : settled.trim(), {
    max: Infinity,
    inText: true,
  });
  // Messages with the words, in every conversation one sees (the server reads them).
  const found = useSenderMessageSearch(ui.workspace.id, narrowed ? '' : settled.trim());
  const conversations = [
    ...(sender?.home?.areas.flatMap((area) => area.channels) ?? []),
    ...(sender?.home?.groups ?? []),
    ...(sender?.home?.direct ?? []),
  ];
  const messages =
    settled.trim().length >= 2 && !narrowed
      ? (found.data ?? []).flatMap((hit) => {
          const channel = conversations.find((each) => each.id === hit.channelId);
          return channel ? [{ hit, channel }] : [];
        })
      : [];
  const settling = settled !== query || search.isFetching || mails.settling || found.isFetching;
  // The search stays a step back: „Zurück“ shows these hits again.
  const go = (to: string) => void navigate(to);
  const start = (person: AccountAuthor) => {
    if (!sender || starting) return;
    setStarting(person.id);
    open.mutate(person.id, {
      onSuccess: (channel) => go(sender.pathOf(channel)),
      onError: (error) => sender.notify(error.message, 'danger'),
      onSettled: () => setStarting(null),
    });
  };
  const areaOf = (id: string | null) => sender?.home?.areas.find((area) => area.id === id);
  const noteOf = (chat: SenderChannel | SenderAgent) => {
    const when = formatRelativeTime(chat.updatedAt);
    if ('title' in chat) return `Agent | ${when}`;
    if (chat.kind === 'direct') return `Direkt | ${when}`;
    if (chat.kind === 'group') return `Gruppe, ${chat.members.length} Personen | ${when}`;
    const where = areaOf(chat.areaId)?.name;
    return [chat.kind === 'area' ? 'Chat des Bereichs' : `Kanal in ${where}`, chat.topic, when]
      .filter(Boolean)
      .join(' | ');
  };
  const markOf = (chat: SenderChannel | SenderAgent) => {
    if ('title' in chat) return <AgentAvatar id={chat.id} size="default" />;
    if (chat.person) return <UserAvatar author={chat.person} size="default" />;
    if (chat.kind === 'group') return <UsersThreeIcon className="size-4 shrink-0" />;
    if (chat.kind === 'channel') return <ChatCircleIcon className="size-4 shrink-0" />;
    const area = areaOf(chat.areaId);
    return area ? (
      <AreaMark area={area} size="lg" />
    ) : (
      <ChatCircleIcon className="size-4 shrink-0" />
    );
  };
  // Nothing typed yet (just opened): the page waits, empty.
  const nothing =
    words !== '' &&
    !settling &&
    nodes.length === 0 &&
    areas.length === 0 &&
    chats.length === 0 &&
    messages.length === 0 &&
    mails.threads.length === 0;
  return (
    <CloudPage
      docTitle="Suche"
      title="Suche"
      crumbs={[
        {
          label: `Suche nach: „${query.trim()}“`,
          field: <SearchField query={query} onQuery={setQuery} onClose={closeSearch} />,
        },
      ]}
      nodes={nodes}
      target={null}
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Ort" value={place} onChange={(key) => setPlace(key as typeof place)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {places.map((option) => (
                  <SelectItem key={option.value} id={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select aria-label="Von" value={owner} onChange={(key) => setOwner(key as typeof owner)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {owners.map((option) => (
                  <SelectItem key={option.value} id={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      }
    >
      {(selection) => (
        // ↓ in the header's field comes here; ↑↓ step through every hit – files, areas, mails, chats
        // –, Enter opens it, ↑ on the first goes back to the field. A file stepped to is picked.
        <div
          {...{ [PAGE_HITS]: '' }}
          className="flex flex-col gap-8 pt-2 pb-10"
          onFocus={(event) => {
            const at = event.target as Element;
            const id = at.matches('[data-name]')
              ? at.closest(`[${SELECT_ID}]`)?.getAttribute(SELECT_ID)
              : null;
            // Not its bar's buttons: only a hit of another kind ends the pick.
            if (!id) {
              if (at.matches(`[${HIT}]`)) selection.clear?.();
            } else if (!(selection.selected.size === 1 && selection.selected.has(id)))
              selection.pickOne?.(id);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            if (event.altKey || event.shiftKey || isModKey(event)) return;
            const all = [...event.currentTarget.querySelectorAll<HTMLElement>(PAGE_HIT)];
            const at = all.indexOf(document.activeElement as HTMLElement);
            if (at < 0) return;
            const next = all[at + (event.key === 'ArrowDown' ? 1 : -1)];
            // From file to file the list's own step: its details follow, as in every list.
            const isFile = (element?: Element) => !!element?.matches('[data-name]');
            if (isFile(all[at]) && isFile(next)) return;
            event.preventDefault();
            if (next) {
              next.focus();
              next.scrollIntoView({ block: 'nearest' });
            } else if (event.key === 'ArrowUp') toSearchField();
          }}
        >
          {selection.bar}
          {(nodes.length > 0 || (search.isPending && !nothing && settled.trim() !== '')) && (
            <Section title="Dateien" count={search.data ? nodes.length : undefined}>
              {search.isPending ? (
                <FileBrowserSkeleton view="list" headed={false} />
              ) : (
                // Found by what it says: the place stands under its name.
                <FileBrowser
                  nodes={nodes}
                  mode="across"
                  view="list"
                  selection={selection}
                  notes={search.data?.snippets}
                />
              )}
              {search.data?.more && (
                <p className="px-3 text-xs text-muted-foreground">
                  Es gibt mehr Treffer. Tippe weiter, um sie einzugrenzen.
                </p>
              )}
            </Section>
          )}
          {areas.length > 0 && (
            <Section title="Bereiche" count={areas.length}>
              <div className="flex flex-col">
                {areas.map((area) => (
                  <LinkButton
                    key={area.id}
                    variant="ghost"
                    {...{ [HIT]: '' }}
                    href={routes.cloudArea(ui.workspace.id, area.id)}
                    size="lg"
                    className={rowClass}
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center">
                      <AreaMark area={area} size="lg" />
                    </span>
                    <Lines title={area.name} note={area.description || undefined} />
                  </LinkButton>
                ))}
              </div>
            </Section>
          )}
          {mails.threads.length > 0 && (
            <Section title="Mails" count={mails.threads.length}>
              <div className="flex flex-col">
                {mails.threads.map((thread) => {
                  const name = thread.person.name.trim() || thread.person.address;
                  return (
                    <Button
                      key={thread.id}
                      variant="ghost"
                      {...{ [HIT]: '' }}
                      onPress={() => go(routes.cloudMailThread(ui.workspace.id, thread.id))}
                      size="lg"
                      className={rowClass}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
                        <EnvelopeSimpleIcon />
                      </span>
                      <Lines
                        title={thread.subject || name}
                        note={`${name} | ${formatRelativeTime(thread.updatedAt)} | ${thread.snippet}`}
                      />
                    </Button>
                  );
                })}
              </div>
            </Section>
          )}
          {messages.length > 0 && sender && (
            <Section title="Nachrichten" count={messages.length}>
              <div className="flex flex-col">
                {messages.map(({ hit, channel }) => (
                  <Button
                    key={hit.messageId}
                    variant="ghost"
                    {...{ [HIT]: '' }}
                    // The conversation opens with the words searched there.
                    // One in a thread: that thread beside it, at the message.
                    onPress={() =>
                      hit.threadId
                        ? void navigate(
                            `${sender.pathOf(channel)}?${CLOUD_THREAD_PARAM}=${encodeURIComponent(hit.threadId)}`,
                            { state: { message: hit.messageId } },
                          )
                        : void navigate(sender.pathOf(channel), {
                            state: { find: settled.trim() },
                          })
                    }
                    size="lg"
                    className={rowClass}
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
                      {markOf(channel)}
                    </span>
                    <Lines
                      title={markupPlain(hit.text)}
                      note={`${channel.name} | ${hit.name ?? DELETED_ACCOUNT_NAME}`}
                    />
                  </Button>
                ))}
              </div>
            </Section>
          )}
          {chats.length > 0 && sender && (
            <Section title="Chats und Personen" count={chats.length}>
              <div className="flex flex-col">
                {chats.map((chat) =>
                  'type' in chat ? (
                    <Button
                      key={chat.id}
                      variant="ghost"
                      {...{ [HIT]: '' }}
                      aria-busy={starting === chat.id}
                      onPress={() => start(chat)}
                      size="lg"
                      className={cn(rowClass, starting === chat.id && 'bg-muted')}
                    >
                      <UserAvatar author={chat} size="default" />
                      <Lines title={chat.name} note="Noch kein Chat – ein Klick beginnt ihn" />
                    </Button>
                  ) : (
                    <Button
                      key={chat.id}
                      variant="ghost"
                      {...{ [HIT]: '' }}
                      onPress={() =>
                        go('title' in chat ? sender.agentPath(chat.id) : sender.pathOf(chat))
                      }
                      size="lg"
                      className={rowClass}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
                        {markOf(chat)}
                      </span>
                      <Lines
                        title={
                          'title' in chat
                            ? chat.title
                            : chat.kind === 'channel'
                              ? `#${chat.name}`
                              : chat.name
                        }
                        note={noteOf(chat)}
                      />
                    </Button>
                  ),
                )}
              </div>
            </Section>
          )}
          {nothing && (
            <p className="text-sm text-muted-foreground">
              {search.data?.pending
                ? 'Die Dateien werden noch gelesen.'
                : narrowed
                  ? 'Hier heißt nichts so, und in keiner Datei steht das.'
                  : 'Nichts heißt so, und in keiner Datei steht das – keine Datei, kein Bereich, keine Mail, kein Chat, niemand.'}
            </p>
          )}
        </div>
      )}
    </CloudPage>
  );
}
