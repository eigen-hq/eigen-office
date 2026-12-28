import { useRef } from 'react';
import { Link } from 'react-router';
import type { CallBrief, CallRecord, CallRecordLink, CallRecordNotes } from '@slider/shared';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { callMinutes, callTime, callWhen } from '../lib/calls';
import { namedHref } from '../lib/named';
import { AgentAvatar } from './AgentAvatar';
import { useAgentAside } from './AgentAside';
import { NamedIcon } from './Named';
import {
  PAGE_ROW_INSET,
  pageRowClass,
  pageRowsClass,
  rowHeightClass,
  rowMarkClass,
  rowMinHeightClass,
} from '@/lib/page-row';
import { PanelFact, PanelNote, PanelSection } from '@/components/panel';
import { UserAvatar, AvatarStack } from '@/components/user-avatar';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import {
  CaretRightIcon,
  CheckIcon,
  CircleIcon,
  PhoneIcon,
  QuestionIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * A call that is over, as its chat shows it: one entry („Anruf“, when, how long, who) that opens
 * it. Older calls still hold what was said, turn by turn, and notes (summary, decisions, to-dos,
 * open questions, what it was about, linked) – shown as they were kept; new ones have neither.
 */

/** The call in a chat: one entry, as wide as the chat, that opens it (in Cloud beside the chat). */
export function CallEntry({ call, to }: { call: CallBrief; to: string }) {
  return (
    <Item variant="outline" href={to}>
      <ItemMedia variant="icon">
        <PhoneIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{t('Anruf')}</ItemTitle>
        <ItemDescription title={formatDateTime(call.startedAt)}>
          {callWhen(call.startedAt)} | {callMinutes(call)}
        </ItemDescription>
        {call.summary && <ItemDescription>{call.summary}</ItemDescription>}
      </ItemContent>
      <ItemActions>
        <AvatarStack authors={call.people} max={3} />
        <CaretRightIcon className="size-4 shrink-0" />
      </ItemActions>
    </Item>
  );
}

/** What was said, turn by turn – who, when, what; one speaker's turns in a row under one name. */
export function Transcript({ record, agentId }: { record: CallRecord; agentId: string | null }) {
  const people = new Map(record.people.map((each) => [each.id, each]));
  const sameSpeaker = (index: number) => {
    const [before, line] = [record.lines[index - 1], record.lines[index]];
    return before?.userId === line?.userId && before?.name === line?.name;
  };
  return (
    <ol aria-label={t('Gesprächsverlauf')} className={cn(pageRowsClass, 'select-text')}>
      {record.lines.map((line, index) => {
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
          <li
            key={index}
            className={cn(
              'text-sm text-foreground',
              PAGE_ROW_INSET,
              // The name's row and one line of words make two rows of the grid.
              !sameSpeaker(index + 1) && 'pb-4',
            )}
          >
            {!sameSpeaker(index) && (
              <div className={cn('flex items-center gap-3', rowHeightClass)}>
                <span className={rowMarkClass}>
                  {person ? (
                    <UserAvatar author={person} />
                  ) : (
                    <AgentAvatar id={agentId ?? line.name} />
                  )}
                </span>
                <span className="truncate font-medium">{line.name}</span>
                <time dateTime={line.at} className="shrink-0 text-xs text-muted-foreground">
                  {callTime(line.at)}
                </time>
              </div>
            )}
            {/* Its words under the name, past the face. */}
            <p className="pl-9 break-words whitespace-pre-wrap">{line.text}</p>
          </li>
        );
      })}
    </ol>
  );
}

/** A point of the notes: as `PanelRow`, but whole – a decision may take several lines. */
function Point({
  icon: Icon,
  who,
  children,
}: {
  icon: PhosphorIcon;
  who?: string | null;
  children: string;
}) {
  return (
    <li
      className={cn(
        'flex items-start gap-3 text-sm text-foreground',
        rowMinHeightClass,
        PAGE_ROW_INSET,
      )}
    >
      <span className={cn(rowMarkClass, rowHeightClass)}>
        <Icon className="size-5 text-muted-foreground" />
      </span>
      <span className="min-w-0 flex-1 py-1.5 break-words select-text pointer-coarse:py-2">
        {children}
      </span>
      {who && (
        <span className="max-w-1/3 shrink-0 py-2 text-right text-xs text-muted-foreground pointer-coarse:py-2.5">
          {who}
        </span>
      )}
    </li>
  );
}

const WHY: Record<CallRecordLink['why'], string> = {
  order: t('Im Anruf beauftragt'),
  place: t('Hier wurde telefoniert'),
  named: t('Im Gespräch genannt'),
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
          {/* A row of the page's lists: its mark, its name, why at the end. */}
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
                <AgentAvatar id={link.id} />
              ) : (
                <NamedIcon named={{ kind: link.kind, id: link.id, name: link.name }} />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{link.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{WHY[link.why]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The notes kept with an older call: parts under a line that names them. */
export function Notes({
  notes,
  workspaceId,
  agentHref,
}: {
  notes: CallRecordNotes;
  workspaceId: string;
  agentHref: (agentId: string) => string;
}) {
  return (
    <div className={pageRowsClass}>
      <PanelSection title={t('Zusammenfassung')}>
        {notes.summary ? (
          <p
            className={cn(
              'py-1.5 text-sm break-words whitespace-pre-wrap text-foreground select-text pointer-coarse:py-2',
              PAGE_ROW_INSET,
            )}
          >
            {notes.summary}
          </p>
        ) : (
          <PanelNote>{t('Nichts Besonderes besprochen.')}</PanelNote>
        )}
      </PanelSection>
      {notes.decisions.length > 0 && (
        <PanelSection title={t('Beschlüsse')}>
          <ul className={pageRowsClass}>
            {notes.decisions.map((text, index) => (
              <Point key={index} icon={CheckIcon}>
                {text}
              </Point>
            ))}
          </ul>
        </PanelSection>
      )}
      {notes.todos.length > 0 && (
        <PanelSection title={t('Aufgaben')}>
          <ul className={pageRowsClass}>
            {notes.todos.map((todo, index) => (
              <Point key={index} icon={CircleIcon} who={todo.who}>
                {todo.text}
              </Point>
            ))}
          </ul>
        </PanelSection>
      )}
      {notes.open.length > 0 && (
        <PanelSection title={t('Offene Fragen')}>
          <ul className={pageRowsClass}>
            {notes.open.map((text, index) => (
              <Point key={index} icon={QuestionIcon}>
                {text}
              </Point>
            ))}
          </ul>
        </PanelSection>
      )}
      {notes.links.length > 0 && (
        <PanelSection title={t('Verlinkt')}>
          <Links links={notes.links} workspaceId={workspaceId} agentHref={agentHref} />
        </PanelSection>
      )}
    </div>
  );
}

/** What it was, in the side panel (`CallPanel`): when, how long, everyone who was in it. */
export function CallFacts({ record }: { record: CallRecord }) {
  return (
    <div className={pageRowsClass}>
      <PanelFact label={t('Wann')}>
        <time dateTime={record.startedAt} title={formatDateTime(record.startedAt)}>
          {callWhen(record.startedAt)}
        </time>
      </PanelFact>
      <PanelFact label={t('Dauer')}>{callMinutes(record)}</PanelFact>
      {record.people.length > 0 && (
        <PanelFact label={t('Dabei')} control>
          <ul aria-label={t('Dabei')} className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {record.people.map((person) => (
              <li key={person.id} className={cn('flex min-w-0 items-center gap-2', rowHeightClass)}>
                <UserAvatar author={person} />
                <span className="truncate">{person.name}</span>
              </li>
            ))}
          </ul>
        </PanelFact>
      )}
    </div>
  );
}

/** When the call was, how long, and who was in it – the page's line under its title. */
export function CallMeta({ record }: { record: CallRecord }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <AvatarStack authors={record.people} max={4} />
      <span className="truncate">
        <time dateTime={record.startedAt} title={formatDateTime(record.startedAt)}>
          {callWhen(record.startedAt)}
        </time>{' '}
        | {callMinutes(record)} | {record.people.map((each) => each.name).join(', ')}
      </span>
    </span>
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
        aria-label={t('Gesprächsverlauf')}
        className={cn(
          'min-w-0 flex-1 max-lg:order-last',
          fill && 'lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-2',
        )}
      >
        {record.lines.length > 0 ? (
          <Transcript record={record} agentId={agentId} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('Von diesem Anruf wurde nichts mitgeschrieben.')}
          </p>
        )}
      </section>
      {record.notes && aside.handle}
      {record.notes && (
        <div
          ref={asideRef}
          role="complementary"
          aria-label={t('Notizen')}
          style={aside.style}
          className={cn(
            'lg:w-[360px] lg:shrink-0',
            fill && 'lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain',
          )}
        >
          <Notes notes={record.notes} workspaceId={workspaceId} agentHref={agentHref} />
        </div>
      )}
    </div>
  );
}
