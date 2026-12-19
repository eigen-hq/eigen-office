import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { CallBrief, CallRecord, CallRecordLink } from '@slider/shared';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';
import { callMinutes, callTime, callWhen } from '../lib/calls';
import { namedHref } from '../lib/named';
import { AgentAvatar } from './AgentAvatar';
import { useAgentAside } from './AgentAside';
import { NamedIcon } from './Named';
import { pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { UserAvatar, AvatarStack } from '@/components/user-avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';

/*
 * A call that is over, as one's chat with an agent shows it: one entry („Anruf“, when, how long,
 * who) that opens its page – what was said turn by turn like a chat, and beside it the notes the
 * AI wrote after it: summary, decisions, to-dos, open questions, and what it was about, linked.
 */

/** The call in a chat: one entry, as wide as the chat, that opens it (in Cloud beside the chat). */
export function CallEntry({ call, to }: { call: CallBrief; to: string }) {
  return (
    <Item variant="outline" href={to}>
      <ItemMedia variant="icon">
        <Icon name="call" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Anruf</ItemTitle>
        <ItemDescription title={formatDateTime(call.startedAt)}>
          {callWhen(call.startedAt)} | {callMinutes(call)}
        </ItemDescription>
        {call.summary && <ItemDescription>{call.summary}</ItemDescription>}
      </ItemContent>
      <ItemActions>
        <AvatarStack authors={call.people} size="sm" max={3} />
        <Icon name="chevronRight" size={16} />
      </ItemActions>
    </Item>
  );
}

/** What was said, turn by turn – who, when, what; one speaker's turns in a row under one name. */
function Transcript({ record, agentId }: { record: CallRecord; agentId: string | null }) {
  const people = new Map(record.people.map((each) => [each.id, each]));
  return (
    <ol aria-label="Gesprächsverlauf" className="flex flex-col gap-1 select-text">
      {record.lines.map((line, index) => {
        const before = record.lines[index - 1];
        const same = before?.userId === line.userId && before.name === line.name;
        // Someone no longer in the list (an account deleted since): grey, by the name said.
        const person = line.userId
          ? (people.get(line.userId) ?? {
              id: line.userId,
              name: line.name,
              type: 'deleted' as const,
              color: 'deleted' as const,
            })
          : null;
        return (
          <li key={index} className={cn('flex gap-3', !same && index > 0 && 'mt-3')}>
            <span className="w-7 shrink-0">
              {!same &&
                (person ? (
                  <UserAvatar author={person} size="default" nativeTitle={false} />
                ) : (
                  <AgentAvatar id={agentId ?? line.name} size={28} />
                ))}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {!same && (
                <p className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{line.name}</span>
                  <time dateTime={line.at} className="text-xs text-muted-foreground">
                    {callTime(line.at)}
                  </time>
                </p>
              )}
              <p className="text-sm leading-5 break-words whitespace-pre-wrap text-foreground">
                {line.text}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** One card of notes beside the talk. */
function NoteCard({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card role="region" aria-label={title} className="shrink-0">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name={icon} size={20} className="text-muted-foreground" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Points({ items, icon }: { items: readonly ReactNode[]; icon: IconName }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-2 text-sm text-foreground">
          <Icon name={icon} size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{item}</span>
        </li>
      ))}
    </ul>
  );
}

const WHY: Record<CallRecordLink['why'], string> = {
  order: 'Im Anruf beauftragt',
  place: 'Hier wurde telefoniert',
  named: 'Im Gespräch genannt',
};

/** What the call was about, linked – only what the viewer may open (the server filters). */
function Links({
  links,
  workspaceId,
  agentHref,
}: {
  links: readonly CallRecordLink[];
  workspaceId: string;
  agentHref: (agentId: string) => string;
}) {
  return (
    <ul className={pageRowsClass}>
      {links.map((link) => (
        <li key={`${link.kind}:${link.id}`}>
          {/* A row of the page's lists: its mark, its name, why muted after it. */}
          <Link
            to={
              link.kind === 'agent'
                ? agentHref(link.id)
                : namedHref(workspaceId, { kind: link.kind, id: link.id, name: link.name })
            }
            className={cn(
              pageRowClass,
              'flex min-w-0 gap-3 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
            )}
          >
            <span className={rowMarkClass}>
              {link.kind === 'agent' ? (
                <AgentAvatar id={link.id} size={20} />
              ) : (
                <NamedIcon named={{ kind: link.kind, id: link.id, name: link.name }} />
              )}
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="truncate text-sm text-foreground">{link.name}</span>
              <span className="truncate text-xs text-muted-foreground">{WHY[link.why]}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The notes the AI wrote after the call – or why there are none (yet). */
function Notes({
  record,
  workspaceId,
  agentHref,
}: {
  record: CallRecord;
  workspaceId: string;
  agentHref: (agentId: string) => string;
}) {
  const notes = record.notes;
  if (!notes)
    return (
      <NoteCard icon="notes" title="Zusammenfassung">
        {record.notesState === 'pending' ? (
          <div aria-label="Die Notizen werden geschrieben" className="flex flex-col gap-2">
            <Skeleton aria-hidden className="h-3.5 w-full" />
            <Skeleton aria-hidden className="h-3.5 w-11/12" />
            <Skeleton aria-hidden className="h-3.5 w-2/3" />
            <p className="text-xs text-muted-foreground">Die KI schreibt die Notizen …</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {record.notesState === 'failed'
              ? 'Die Notizen zu diesem Anruf konnten nicht geschrieben werden.'
              : record.lines.length === 0
                ? 'Ohne Mitschrift gibt es zu diesem Anruf keine Notizen.'
                : 'Ohne KI im Workspace gibt es zu Anrufen keine Notizen.'}
          </p>
        )}
      </NoteCard>
    );
  return (
    <>
      <NoteCard icon="notes" title="Zusammenfassung">
        <p className="text-sm leading-5 text-foreground select-text">
          {notes.summary || 'Nichts Besonderes besprochen.'}
        </p>
      </NoteCard>
      {notes.decisions.length > 0 && (
        <NoteCard icon="checkCircle" title="Beschlüsse">
          <Points icon="check" items={notes.decisions} />
        </NoteCard>
      )}
      {notes.todos.length > 0 && (
        <NoteCard icon="checkCircleOutline" title="Aufgaben">
          <Points
            icon="radioButtonUnchecked"
            items={notes.todos.map((todo) => (
              <>
                {todo.text}
                {todo.who && <span className="text-muted-foreground"> – {todo.who}</span>}
              </>
            ))}
          />
        </NoteCard>
      )}
      {notes.open.length > 0 && (
        <NoteCard icon="info" title="Offene Fragen">
          <Points icon="dot" items={notes.open} />
        </NoteCard>
      )}
      {notes.links.length > 0 && (
        <NoteCard icon="link" title="Verlinkt">
          <Links links={notes.links} workspaceId={workspaceId} agentHref={agentHref} />
        </NoteCard>
      )}
    </>
  );
}

/** When the call was, how long, and who was in it – the page's line under its title. */
export function CallMeta({ record }: { record: CallRecord }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <AvatarStack authors={record.people} size="sm" max={4} />
      <span className="truncate">
        <time dateTime={record.startedAt} title={formatDateTime(record.startedAt)}>
          {callWhen(record.startedAt)}
        </time>{' '}
        | {callMinutes(record)} | {record.people.map((each) => each.name).join(', ')}
      </span>
    </span>
  );
}

/** In the side panel beside the page (`CallPanel`): the notes first, the talk under them. */
export function CallRecordStack({
  record,
  workspaceId,
  agentHref,
}: {
  record: CallRecord;
  workspaceId: string;
  agentHref: (agentId: string) => string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div role="complementary" aria-label="Notizen" className="flex flex-col gap-5">
        <Notes record={record} workspaceId={workspaceId} agentHref={agentHref} />
      </div>
      <section aria-label="Gesprächsverlauf">
        {record.lines.length > 0 ? (
          <Transcript record={record} agentId={record.agentId} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Von diesem Anruf wurde nichts mitgeschrieben.
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * The call's page: the talk like a chat, the notes beside it (on a narrow window above it).
 * `fill`: the page has the window's height, each side scrolls on its own.
 */
export function CallRecordView({
  record,
  workspaceId,
  agentId,
  agentHref,
  fill,
}: {
  record: CallRecord;
  workspaceId: string;
  /** The agent called (one's own call with it); a conversation's agents show by their name. */
  agentId: string | null;
  agentHref: (agentId: string) => string;
  fill: boolean;
}) {
  // Between talk and notes the same handle as between an agent's chat and its cards.
  const asideRef = useRef<HTMLDivElement>(null);
  const aside = useAgentAside(fill, 360, asideRef);
  return (
    <div
      className={cn(
        'flex min-w-0 flex-1 flex-col gap-5 lg:flex-row',
        aside.handle ? 'lg:gap-0' : 'lg:gap-8',
        fill && 'lg:min-h-0',
      )}
    >
      <section
        aria-label="Gesprächsverlauf"
        className={cn(
          'min-w-0 flex-1 max-lg:order-last',
          fill && 'lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-2',
        )}
      >
        {record.lines.length > 0 ? (
          <Transcript record={record} agentId={agentId} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Von diesem Anruf wurde nichts mitgeschrieben.
          </p>
        )}
      </section>
      {aside.handle}
      <div
        ref={asideRef}
        role="complementary"
        aria-label="Notizen"
        style={aside.style}
        className={cn(
          'flex flex-col gap-5 lg:w-[360px] lg:shrink-0',
          fill && 'lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain',
        )}
      >
        <Notes record={record} workspaceId={workspaceId} agentHref={agentHref} />
      </div>
    </div>
  );
}
