import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import {
  KEPT_MAIL_AGENTS,
  MAX_KEPT_MAIL_AGENTS,
  MAX_TODO_TITLE,
  type MailContextDocument,
  type MailContextEvent,
  type MailParty,
  type MailThread,
} from '@slider/shared';
import {
  useAddMailEvent,
  useAskMailContext,
  useCalendars,
  useFileMailAttachment,
  useMailInsights,
  useOrderCloudAgent,
  mailSummaryKey,
  useSummarizeMail,
  useCreateTodo,
  useTodos,
  useKept,
} from '@/lib/api';
import { draftsQueryKey } from '@/lib/drafts';
import { CLOUD_EVENT_PARAM, routes } from '@/lib/routes';
import {
  AsideAgent,
  AsideBullets,
  AsidePart,
  CloudProvider,
  NamedIcon,
  namedHref,
  plainEventCalendar,
  type Named,
} from '@/features/cloud';
import { cn } from '@/lib/utils';
import { useMailAside } from '../../hooks/useMailView';
import { useSender } from '../../hooks/useSender';
import { hostOf } from '../../lib/mail';
import { MailAvatar } from './MailAvatar';
import { Button, LinkButton } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import {
  CalendarIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
  FilesIcon,
  FolderInputIcon,
  LinkIcon,
  ListChecksIcon,
  MailXIcon,
  OctagonExclamationPointIcon,
  PanelRightIcon,
  PaperclipIcon,
  PlusIcon,
  TextAlignStartIcon,
  UsersIcon,
} from 'lucide-react';

/** What lies beside opens in a tab of its own: the mail stays where it is (as an agent's desk). */
const BESIDE = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** The agent asked beside each mail (thread id → agent id), the latest last – a few hundred kept. */
const NO_AGENTS: Readonly<Record<string, string>> = {};
const agentsOf = (value: unknown): Record<string, string> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter((entry): entry is [string, string] => {
          return typeof entry[1] === 'string';
        }),
      )
    : {};

/**
 * The agent asked beside this mail – opened again, the chat with it is back, on each device (the
 * phone beside the computer too). `null`: forgotten.
 */
function useMailAgent(threadId: string) {
  const [all, keep] = useKept(KEPT_MAIL_AGENTS, 'slider.mail.agents', agentsOf, NO_AGENTS);
  const set = (agentId: string | null) =>
    keep((current) => {
      const { [threadId]: _gone, ...rest } = current;
      const entries = Object.entries(rest);
      if (agentId) entries.push([threadId, agentId]);
      return Object.fromEntries(entries.slice(-MAX_KEPT_MAIL_AGENTS));
    });
  return [all[threadId] ?? null, set] as const;
}

const named = (document: MailContextDocument): Named => ({
  kind: document.kind === 'deck' ? 'presentation' : 'file',
  id: document.id,
  name: document.name,
});

/**
 * The switch for the AI beside the open mail, as the board's „KI“: in the folders' row, or in the
 * mail's head where the mail is the page. Without a mail open: off.
 */
export function MailAsideButton({
  disabled = false,
  bare = false,
  className,
}: {
  disabled?: boolean;
  bare?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useMailAside();
  const shown = open && !disabled;
  const button = (
    <Button
      aria-label="KI zur Mail"
      title={
        disabled
          ? 'KI zur Mail – öffne dafür eine Mail'
          : 'KI zur Mail – Zusammenfassung, Beteiligte, passende Dateien'
      }
      // In the folders' row 36px as the row's other controls; in the mail's head 32px.
      size={bare ? 'icon' : 'icon-lg'}
      aria-expanded={shown}
      isDisabled={disabled}
      onPress={() => setOpen(!open)}
      variant="ghost"
      className={cn('shrink-0', className)}
    >
      {shown ? <PanelRightIcon /> : <PanelRightIcon />}
    </Button>
  );
  return button;
}

/**
 * A file that fits: its name opens it beside, under it where it lies; the chevron unfolds why it was
 * picked – the AI's reason, or the mail's words the search found in it.
 */
function DocumentRow({
  document,
  workspaceId,
}: {
  document: MailContextDocument;
  workspaceId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col">
      {/* shadcn's item; its name's link covers it (`after:inset-0`), its focus ring on the item. */}
      <Item
        size="xs"
        className="relative has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/50"
      >
        <ItemMedia>
          <NamedIcon named={named(document)} />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full">
            <Link
              to={namedHref(workspaceId, named(document))}
              {...BESIDE}
              className="truncate outline-none after:absolute after:inset-0"
            >
              {document.name}
            </Link>
          </ItemTitle>
          <ItemDescription className="truncate">{document.place}</ItemDescription>
        </ItemContent>
        {document.why && (
          <ItemActions>
            <Button
              aria-label={open ? 'Begründung ausblenden' : 'Warum passt das?'}
              size="icon"
              aria-expanded={open}
              onPress={() => setOpen(!open)}
              variant="ghost"
              title={open ? 'Begründung ausblenden' : 'Warum passt das?'}
              className="relative z-10 shrink-0"
            >
              {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
            </Button>
          </ItemActions>
        )}
      </Item>
      {open && <ItemDescription className="select-text">{document.why}</ItemDescription>}
    </li>
  );
}

const DAY = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric' });
const TIME = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** When a meeting is, as one says it: „Freitag, 27.11. | 14:00–15:00“, a whole day by its days. */
function eventWhen(event: MailContextEvent): string {
  if (event.allDay) {
    const first = new Date(`${event.start}T12:00:00`);
    const last = new Date(Date.parse(`${event.end}T12:00:00`) - 24 * 60 * 60 * 1000);
    return last > first ? `${DAY.format(first)} – ${DAY.format(last)}` : DAY.format(first);
  }
  const start = new Date(event.start);
  const end = new Date(event.end);
  return `${DAY.format(start)} | ${TIME.format(start)}–${TIME.format(end)}`;
}

/** The calendar day an event starts on (`YYYY-MM-DD`, local), to open the calendar there. */
const eventDay = (event: MailContextEvent) =>
  event.allDay ? event.start : new Date(event.start).toLocaleDateString('sv-SE');

const LINK_CLASS =
  'rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none';

/**
 * One from outside: the firm (its logo where it vouched, its site a click away) or the person, who
 * wrote, what their signature links – or a firm the mails only write about („In der Mail erwähnt“).
 */
function Party({ party }: { party: MailParty }) {
  const people = party.people
    .map((person) => person.name || person.address)
    .filter((name) => name !== party.name);
  const head = (
    <>
      <span className="min-w-0 flex-1 truncate">{party.name}</span>
      {party.domain && party.domain !== party.name && (
        <span className="shrink-0 font-normal text-muted-foreground">{party.domain}</span>
      )}
    </>
  );
  return (
    // shadcn's item, as the links and files under it.
    <li>
      <Item size="xs">
        <ItemMedia>
          <MailAvatar
            person={{
              name: party.name,
              // A firm's logo by its domain, a person's by their address – as beside their mails.
              address: party.domain ?? party.people[0]?.address ?? party.name,
              userId: null,
            }}
            vouched={party.logo}
            size="sm"
            nativeTitle={false}
          />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="w-full">
            {party.url ? (
              <a
                href={party.url}
                {...BESIDE}
                title={`Website von ${party.name} öffnen`}
                className={cn('flex min-w-0 flex-1 items-center gap-2', LINK_CLASS)}
              >
                {head}
              </a>
            ) : (
              head
            )}
          </ItemTitle>
          {people.length > 0 ? (
            <ItemDescription className="truncate" title={people.join(', ')}>
              {people.join(', ')}
            </ItemDescription>
          ) : (
            party.people.length === 0 && (
              <ItemDescription className="truncate">In der Mail erwähnt</ItemDescription>
            )
          )}
          {party.links.length > 0 && (
            <ItemDescription className="flex flex-wrap gap-x-3">
              {party.links.map((link) => (
                <a key={link.url} href={link.url} {...BESIDE} className={LINK_CLASS}>
                  {link.label}
                </a>
              ))}
            </ItemDescription>
          )}
        </ItemContent>
      </Item>
    </li>
  );
}

/**
 * „KI zur Mail“ beside a conversation: a few bullets on it („Zusammenfassung“ –
 * the only part a model writes, when the panel opens, kept for the next time), who is on it from
 * outside with their sites, the workspace's files that fit, and where its attachments would go in
 * Cloud, there with one click. What the AI made of the mail on its own (a warning, what to do,
 * links it looked up, files it picked) stands in its place among them.
 */
export function MailAside({
  thread,
  workspaceId,
  notify,
}: {
  thread: MailThread;
  workspaceId: string;
  notify: (text: string, tone?: 'danger') => void;
}) {
  const insights = useMailInsights(workspaceId, thread.id, true);
  const summarize = useSummarizeMail(workspaceId, thread.id);
  // Made again from the mail's menu („Neu einschätzen“) as well: the spark breathes all the same.
  const summarizing = useIsMutating({ mutationKey: mailSummaryKey(thread.id) }) > 0;
  const assess = useAskMailContext(workspaceId, thread.id);
  const file = useFileMailAttachment(workspaceId, thread.id);
  const data = insights.data;
  const context = thread.context;
  const working = thread.contextState === 'working';
  // A meeting the mails fix: into the calendar with one click, where a new event goes by itself.
  const event = context?.verdict === 'ok' ? (context.event ?? null) : null;
  // Not read by itself (turned off for the mailbox, or past its hour's share): asked for here.
  const unassessed = !context && !working && !assess.isPending;

  // Bullets for a mailbox the AI reads anyway: made as the panel opens, once per state of the mail.
  const summary = data?.summary;
  const auto = summary?.state === 'ask' && summary.auto ? data?.version : undefined;
  const { mutate: summarizeNow } = summarize;
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!auto || asked.current === auto) return;
    asked.current = auto;
    summarizeNow();
  }, [auto, summarizeNow]);

  const attachments = new Map(
    thread.messages.flatMap((message) => message.attachments).map((one) => [one.id, one]),
  );
  const filing = (data?.filing ?? []).filter((one) => attachments.has(one.attachmentId));
  const bullets = summary?.state === 'ready' ? summary.bullets : (context?.facts ?? []);
  const asking = summary?.state === 'ask' && !summarize.isPending && !summarize.isError;
  const showSummary =
    unassessed ||
    !!context?.warning ||
    !!context?.todo ||
    !!event ||
    bullets.length > 0 ||
    summary?.state === 'ask' ||
    summarize.isPending;
  const parties = data?.parties ?? [];
  const links = context?.verdict === 'ok' ? context.links : [];
  const documents = data?.documents ?? [];
  const unsubscribe = data?.unsubscribe ?? null;
  const empty =
    !!data &&
    !showSummary &&
    !unsubscribe &&
    parties.length + links.length + documents.length + filing.length === 0;

  // One ask for all the AI makes of a mail it did not read by itself: its bullets and what it is
  // (spam, what to do, files that fit).
  const summarizable = asking && summary?.state === 'ask' && !summary.auto;
  const fail = (error: Error) => notify(error.message, 'danger');
  // „Zu tun“ kept as one's own to-do – once: then it is a link to it.
  const makeTodo = useCreateTodo(workspaceId);
  const todos = useTodos(workspaceId, null, Boolean(context?.todo)).data;
  const kept = todos?.find(
    (todo) => todo.source?.kind === 'mail' && todo.source.threadId === thread.id,
  );
  const addEvent = useAddMailEvent(workspaceId, thread.id);
  const calendars = useCalendars(workspaceId, Boolean(event && event.eventId === null)).data;
  const calendarId = calendars ? plainEventCalendar(calendars, workspaceId) : '';
  const summaryAfter =
    summarizable || unassessed ? (
      <Button
        variant="secondary"
        size="xs"
        onPress={() => {
          if (summarizable) summarize.mutate(undefined, { onError: fail });
          if (unassessed) assess.mutate(undefined, { onError: fail });
        }}
        className="self-start"
      >
        {unassessed ? 'Von der KI einschätzen lassen' : 'Zusammenfassen'}
      </Button>
    ) : null;
  // The spark breathes where the AI is at work: the summary (and the links it finds with the firms).
  const busy = working || summarizing || assess.isPending;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="sr-only">KI zur Mail</h2>
      {/* Free on the page, level with the mail beside it; scrolls as one. */}
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto overscroll-contain px-1 pt-1">
        {context?.warning && (
          <AsidePart label="Vorsicht" icon={OctagonExclamationPointIcon} danger>
            <p className="text-sm text-destructive">{context.warning}</p>
          </AsidePart>
        )}
        {(context?.todo || event) && (
          <AsidePart label="Zu tun" icon={ListChecksIcon}>
            {context?.todo && <p className="text-sm font-medium text-foreground">{context.todo}</p>}
            {event && (
              <div className="flex items-center gap-2">
                <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm text-foreground">{event.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {[eventWhen(event), event.location].filter(Boolean).join(' | ')}
                  </span>
                </span>
              </div>
            )}
            {/* Where it is done: a link from the mail itself, its host plain to see. */}
            {context?.todoLink && (
              <Item size="xs" href={context.todoLink.url} {...BESIDE}>
                <ItemMedia variant="icon">
                  <ExternalLinkIcon className="text-muted-foreground" />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full truncate">{context.todoLink.label}</ItemTitle>
                </ItemContent>
                <ItemActions>
                  <ItemDescription>{hostOf(context.todoLink.url)}</ItemDescription>
                </ItemActions>
              </Item>
            )}
            <div className="flex flex-wrap gap-2">
              {!context?.todo ? null : kept ? (
                <LinkButton
                  href={routes.cloudTodos(workspaceId)}
                  variant="ghost"
                  size="xs"
                  className="self-start"
                >
                  <ListChecksIcon data-icon="inline-start" />
                  {`Aufgabe #${kept.number}`}
                </LinkButton>
              ) : (
                <Button
                  variant="secondary"
                  size="xs"
                  isDisabled={!todos || makeTodo.isPending}
                  onPress={() =>
                    makeTodo.mutate(
                      {
                        title: context!.todo!.slice(0, MAX_TODO_TITLE),
                        source: {
                          kind: 'mail',
                          threadId: thread.id,
                          ...(context?.todoLink
                            ? {
                                url: context.todoLink.url,
                                label: context.todoLink.label.slice(0, 200),
                              }
                            : {}),
                        },
                      },
                      { onError: fail },
                    )
                  }
                  className="self-start"
                >
                  <PlusIcon data-icon="inline-start" />
                  Als Aufgabe anlegen
                </Button>
              )}
              {!event ? null : event.eventId ? (
                <LinkButton
                  href={`${routes.cloudCalendar(workspaceId, eventDay(event))}&${CLOUD_EVENT_PARAM}=${encodeURIComponent(event.eventId)}`}
                  variant="ghost"
                  size="xs"
                >
                  <CalendarIcon data-icon="inline-start" />
                  Im Kalender
                </LinkButton>
              ) : (
                <Button
                  variant="secondary"
                  size="xs"
                  isDisabled={!calendarId || event.eventId === '' || addEvent.isPending}
                  onPress={() => addEvent.mutate(calendarId, { onError: fail })}
                >
                  <PlusIcon data-icon="inline-start" />
                  {event.eventId === '' ? 'Termin angelegt' : 'Termin anlegen'}
                </Button>
              )}
            </div>
          </AsidePart>
        )}
        {/* A newsletter's own way out, from the mail itself – not to be looked for in it. */}
        {unsubscribe && (
          <AsidePart label="Newsletter" icon={MailXIcon}>
            <Item size="xs" href={unsubscribe} {...BESIDE}>
              <ItemMedia variant="icon">
                <ExternalLinkIcon className="text-muted-foreground" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Abbestellen</ItemTitle>
              </ItemContent>
              <ItemActions className="min-w-0">
                <ItemDescription className="truncate">{hostOf(unsubscribe)}</ItemDescription>
              </ItemActions>
            </Item>
          </AsidePart>
        )}
        {(unassessed || bullets.length > 0 || summary?.state === 'ask' || summarize.isPending) && (
          <AsidePart label="Zusammenfassung" icon={TextAlignStartIcon} working={busy}>
            {bullets.length > 0 && <AsideBullets label="Stichpunkte" items={bullets} />}
            {summaryAfter}
            {bullets.length === 0 && summarize.isPending && (
              <p className="text-xs text-muted-foreground">Die KI fasst die Mails zusammen …</p>
            )}
            {bullets.length === 0 && summarize.isError && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 flex-1">{summarize.error.message}</span>
                <Button variant="ghost" size="xs" onPress={() => summarize.mutate()}>
                  Erneut versuchen
                </Button>
              </p>
            )}
          </AsidePart>
        )}
        {(parties.length > 0 || links.length > 0) && (
          <AsidePart label="Beteiligte" icon={UsersIcon} working={working}>
            {parties.length > 0 && (
              <ul aria-label="Von außen" className="flex flex-col">
                {parties.map((party, index) => (
                  <Party key={index} party={party} />
                ))}
              </ul>
            )}
            {links.length > 0 && (
              <ul aria-label="Links" className="flex flex-col">
                {links.map((link) => (
                  <li key={link.url}>
                    <Item size="xs" href={link.url} {...BESIDE}>
                      <ItemMedia variant="icon">
                        <LinkIcon className="text-muted-foreground" />
                      </ItemMedia>
                      <ItemContent className="min-w-0">
                        <ItemTitle className="max-w-full truncate">{link.label}</ItemTitle>
                      </ItemContent>
                      <ItemActions>
                        <ItemDescription>{hostOf(link.url)}</ItemDescription>
                      </ItemActions>
                    </Item>
                  </li>
                ))}
              </ul>
            )}
          </AsidePart>
        )}
        {documents.length > 0 && (
          <AsidePart label="Passende Dokumente" icon={FilesIcon}>
            <ul className="flex flex-col">
              {documents.map((document) => (
                <DocumentRow key={document.id} document={document} workspaceId={workspaceId} />
              ))}
            </ul>
          </AsidePart>
        )}
        {filing.length > 0 && (
          <AsidePart label="Anhänge ablegen" icon={FolderInputIcon}>
            <ul className="flex flex-col">
              {filing.map((one) => {
                const name = attachments.get(one.attachmentId)?.name ?? 'Anhang';
                // Nothing there fits yet: a folder the AI would start, made on „Ablegen“.
                const where = one.newFolder
                  ? `neuer Ordner „${one.newFolder}“ in ${one.place}`
                  : `nach ${one.place}`;
                return (
                  <li key={one.attachmentId}>
                    <Item size="xs">
                      <ItemMedia variant="icon">
                        <PaperclipIcon className="text-muted-foreground" />
                      </ItemMedia>
                      <ItemContent className="min-w-0">
                        <ItemTitle className="max-w-full truncate">{name}</ItemTitle>
                        <ItemDescription
                          className="truncate"
                          title={[where, one.why].filter(Boolean).join(' | ')}
                        >
                          {where}
                        </ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        {one.nodeId ? (
                          <Link
                            to={routes.cloudFile(workspaceId, one.nodeId)}
                            {...BESIDE}
                            className={cn('shrink-0', LINK_CLASS)}
                          >
                            <Badge variant="secondary">Abgelegt</Badge>
                          </Link>
                        ) : one.nodeId === '' ? (
                          <Badge variant="secondary">Abgelegt</Badge>
                        ) : (
                          <Button
                            variant="secondary"
                            size="xs"
                            onPress={() =>
                              file.mutate(
                                {
                                  attachmentId: one.attachmentId,
                                  areaId: one.areaId,
                                  parentId: one.parentId,
                                  newFolder: one.newFolder ?? null,
                                },
                                { onError: (error) => notify(error.message, 'danger') },
                              )
                            }
                          >
                            Ablegen
                          </Button>
                        )}
                      </ItemActions>
                    </Item>
                  </li>
                );
              })}
            </ul>
          </AsidePart>
        )}
        {empty && (
          <p className="px-1 text-xs text-muted-foreground">Nichts weiter zu dieser Mail.</p>
        )}
        {insights.isError && !data && (
          <p className="px-1 text-xs text-muted-foreground">{insights.error.message}</p>
        )}
        <MailAgentPart
          threadId={thread.id}
          workspaceId={workspaceId}
          off={summary?.state === 'off'}
          notify={notify}
        />
      </div>
    </div>
  );
}

/**
 * „Nachfragen“, the column's last part: a question about the mail goes to an agent of one's own
 * (as „Neuer Agent“), told which mail by its id – the chat keeps the person's words alone. Its
 * chat is Cloud's (as beside „Neues Postfach“): there what it names opens.
 */
function MailAgentPart({
  threadId,
  workspaceId,
  off,
  notify,
}: {
  threadId: string;
  workspaceId: string;
  off: boolean;
  notify: (text: string, tone?: 'danger') => void;
}) {
  const ui = useSender();
  const [agentId, setAgentId] = useMailAgent(threadId);
  const order = useOrderCloudAgent(workspaceId, null, threadId);
  // An answer it drafted (`draft_mail_reply`) stands in the reply field beside at once – the
  // drafts' list is asked again as it is done, not half a minute later.
  const queryClient = useQueryClient();
  return (
    <AsideAgent
      workspaceId={workspaceId}
      agentId={agentId}
      onAgent={setAgentId}
      order={order}
      mailThreadId={threadId}
      placeholder="Frag zu dieser Mail …"
      off={
        off
          ? 'Fragen zur Mail beantwortet die KI – für diesen Workspace ist keine eingerichtet.'
          : null
      }
      agentPath={ui.agentPath}
      notify={notify}
      wrapChat={(chat) => <CloudProvider workspace={ui.workspace}>{chat}</CloudProvider>}
      onDone={() => void queryClient.invalidateQueries({ queryKey: draftsQueryKey(workspaceId) })}
    />
  );
}
