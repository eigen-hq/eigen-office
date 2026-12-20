import type { AccountAuthor, EventMeeting, SenderChannel } from '@slider/shared';
import { meetingUrlSchema } from '@slider/shared';
import { useState } from 'react';
import { useOpenSenderDirect, useSenderHome } from '@/lib/api';
import { useCallsOrNull } from '@/features/calls';
import { ListBoxSeparator } from '@/components/ui/list-box';
import { useCloud } from '../../hooks/useCloud';
import { AreaMark } from '../AreaMark';
import { Picker, PickItem, PickList } from '../todos/TodoList';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/user-avatar';
import {
  ChatCircleIcon,
  LinkSimpleIcon,
  PhoneIcon,
  UsersIcon,
  VideoCameraIcon,
  XIcon,
} from '@phosphor-icons/react';

/** Where a meeting is held, as one says it: Sender's conversation by name, a link by its host. */
function meetingPlace(meeting: EventMeeting, channel: SenderChannel | undefined): string {
  if (meeting.kind === 'link') return hostOf(meeting.url);
  return channel ? `Anruf in ${channel.name}` : 'Anruf in Sender';
}

/** The meeting picker's „Kein Meeting“ and the link one has – no conversation's id (`c:…`). */
const NONE = 'kein';
const LINK = 'link';

/** Hosts whose links are meetings: one typed or pasted into the place becomes the meeting. */
const MEETING_HOSTS = [
  'zoom.us',
  'zoom.com',
  'meet.google.com',
  'teams.microsoft.com',
  'teams.live.com',
  'webex.com',
  'meet.jit.si',
  'whereby.com',
  'gotomeeting.com',
  'gotomeet.me',
  'meet.goto.com',
  'chime.aws',
  'facetime.apple.com',
  'join.skype.com',
];

/**
 * A meeting's link in what was typed as the place („Raum 3 zoom.us/j/123“): the link, made whole,
 * and the place without it. `null` where no word is a meeting's link.
 */
export function meetingLinkIn(text: string): { url: string; rest: string } | null {
  for (const word of text.split(/\s+/)) {
    const url = /^https?:\/\//i.test(word) ? word : `https://${word}`;
    let host: string;
    try {
      host = new URL(url).host.toLowerCase().replace(/^www\./, '');
    } catch {
      continue;
    }
    if (!MEETING_HOSTS.some((each) => host === each || host.endsWith(`.${each}`))) continue;
    const parsed = meetingUrlSchema.safeParse(url);
    if (!parsed.success) continue;
    return { url: parsed.data, rest: text.replace(word, ' ').replace(/\s+/g, ' ').trim() };
  }
  return null;
}

/** „zoom.us“, „meet.google.com“ – a link's host, the whole link if it has none. */
function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Opens a meeting's link outside (the desktop apps hand it to the system's browser). */
function openMeetingLink(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Every conversation of Sender one may call in: the areas' channels (not of an area one only
 * views – the server refuses a meeting there), groups, direct ones.
 */
export function useCallPlaces(workspaceId: string, enabled = true) {
  const ui = useCloud();
  const home = useSenderHome(workspaceId);
  const data = enabled ? home.data : undefined;
  const viewOnly = (areaId: string) =>
    ui.home?.areas.find((each) => each.id === areaId)?.access === 'view';
  const areas = (data?.areas ?? []).flatMap((area) =>
    viewOnly(area.id)
      ? []
      : area.channels.filter((channel) => channel.canWrite).map((channel) => ({ area, channel })),
  );
  // Named wherever seen, even where one may not set a call.
  const all: SenderChannel[] = [
    ...(data?.areas ?? []).flatMap((area) => area.channels),
    ...(data?.groups ?? []),
    ...(data?.direct ?? []),
  ];
  return {
    areas,
    groups: data?.groups ?? [],
    direct: data?.direct ?? [],
    people: data?.people ?? [],
    byId: (id: string) => all.find((channel) => channel.id === id),
  };
}

/** A conversation's mark: an area's own channel the area's, a channel a bubble, a group, a person. */
function PlaceMark({ channel }: { channel: SenderChannel }) {
  const ui = useCloud();
  if (channel.person) return <UserAvatar author={channel.person} size="sm" nativeTitle={false} />;
  if (channel.kind === 'group') return <UsersIcon className="size-3.5 shrink-0" />;
  if (channel.kind === 'channel') return <ChatCircleIcon className="size-3.5 shrink-0" />;
  const area = ui.home?.areas.find((each) => each.id === channel.areaId);
  return area ? <AreaMark area={area} /> : <PhoneIcon className="size-3.5 shrink-0" />;
}

/**
 * „Beitreten“ for a meeting: a call in Sender joined where one is (while one is in it: „Im
 * Anruf“, which brings the call up), a link opened outside.
 */
function JoinMeeting({
  meeting,
  size = 'default',
  variant = 'default',
}: {
  meeting: EventMeeting;
  size?: 'xs' | 'default';
  variant?: 'default' | 'secondary';
}) {
  const calls = useCallsOrNull();
  if (meeting.kind === 'link') {
    return (
      <Button size={size} variant={variant} onPress={() => openMeetingLink(meeting.url)}>
        <VideoCameraIcon data-icon="inline-start" />
        Beitreten
      </Button>
    );
  }
  if (!calls?.snap.me) return null;
  const { snap, client, setExpanded } = calls;
  if (snap.active?.channelId === meeting.channelId) {
    return (
      <Button size={size} variant="secondary" onPress={() => setExpanded(true)}>
        <PhoneIcon data-icon="inline-start" />
        Im Anruf
      </Button>
    );
  }
  return (
    <Button
      size={size}
      variant={variant}
      isDisabled={snap.joining !== null}
      onPress={() => void client.join(meeting.channelId, { video: true })}
    >
      <VideoCameraIcon data-icon="inline-start" />
      Beitreten
    </Button>
  );
}

/**
 * An event's meeting, a line of the panel: none or a call in one of Sender's conversations (an
 * area's channel, a group, a person – a direct one opened where none is yet) – only the
 * workspace's own. A link elsewhere (Zoom, Meet, Teams) is not picked here: typed or pasted as the
 * place it is taken out of it (`meetingLinkIn`), shown here by its host and changed in place.
 * „Beitreten“ beside it.
 */
export function MeetingField({
  meeting,
  canEdit,
  callsAllowed,
  onChange,
}: {
  meeting: EventMeeting | null;
  canEdit: boolean;
  /** A mailbox's calendar keeps links only. */
  callsAllowed: boolean;
  onChange: (meeting: EventMeeting | null) => void;
}) {
  const ui = useCloud();
  const places = useCallPlaces(ui.workspace.id, canEdit || meeting?.kind === 'call');
  const openDirect = useOpenSenderDirect(ui.workspace.id);
  // The link being changed, kept on leaving the field (emptied: the meeting goes).
  const [typing, setTyping] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const channel = meeting?.kind === 'call' ? places.byId(meeting.channelId) : undefined;
  const linkShown = meeting?.kind === 'link';
  const keepLink = () => {
    if (typing === null) return;
    const text = typing.trim();
    setTyping(null);
    if (!text) {
      if (meeting?.kind === 'link') onChange(null);
      return;
    }
    const url = /^[a-z][\w+.-]*:/i.test(text) ? text : `https://${text}`;
    const parsed = meetingUrlSchema.safeParse(url);
    if (!parsed.success)
      return ui.notify(parsed.error.issues[0]?.message ?? 'Kein Link.', 'danger');
    if (meeting?.kind !== 'link' || meeting.url !== parsed.data) {
      onChange({ kind: 'link', url: parsed.data });
    }
  };
  const words = filter.trim().toLocaleLowerCase('de');
  const fits = (name: string) => !words || name.toLocaleLowerCase('de').includes(words);
  const directWith = new Set(
    places.direct.flatMap((each) => (each.person ? [each.person.id] : [])),
  );
  const others = places.people.filter(
    (person) => person.id !== ui.userId && !directWith.has(person.id) && fits(person.name),
  );
  const callWith = (person: AccountAuthor) =>
    openDirect.mutateAsync(person.id).then(
      (made) => onChange({ kind: 'call', channelId: made.id }),
      (error: Error) => ui.notify(error.message, 'danger'),
    );
  const label = meeting ? meetingPlace(meeting, channel) : 'Kein Meeting';

  // Nothing to pick where no call may be set (a mailbox's calendar): its link comes as the place.
  if (!meeting && (!canEdit || !callsAllowed)) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <VideoCameraIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <Picker
          wide
          fluid
          label={`Meeting: ${label}`}
          disabled={!canEdit}
          trigger={
            <>
              {channel && (
                <span className="flex size-5 shrink-0 items-center justify-center">
                  <PlaceMark channel={channel} />
                </span>
              )}
              <span
                className={meeting ? 'truncate text-foreground' : 'truncate text-muted-foreground'}
              >
                {label}
              </span>
            </>
          }
        >
          {(close) => {
            const current =
              meeting?.kind === 'call'
                ? `c:${meeting.channelId}`
                : meeting?.kind === 'link'
                  ? LINK
                  : NONE;
            const channels = [
              ...places.areas.map((each) => each.channel),
              ...places.groups,
              ...places.direct,
            ].filter((each) => fits(each.name));
            const pick = (id: string) => {
              close();
              setFilter('');
              if (id === current) return;
              setTyping(null);
              const person = others.find((each) => `p:${each.id}` === id);
              if (person) void callWith(person);
              else onChange(id === NONE ? null : { kind: 'call', channelId: id.slice(2) });
            };
            const first = channels[0] ? `c:${channels[0].id}` : others[0] && `p:${others[0].id}`;
            return (
              <PickList
                label="Meeting"
                picked={[current]}
                onPick={pick}
                className="max-h-96"
                filter={
                  callsAllowed
                    ? {
                        value: filter,
                        onChange: setFilter,
                        label: 'Wo angerufen wird',
                        placeholder: 'Bereich, Gruppe oder Person …',
                        // Typed: the first hit (the Autocomplete moves to it); else nothing.
                        onEnter: () => {
                          if (words && first) pick(first);
                        },
                        onEscape: () => {
                          close();
                          setFilter('');
                        },
                      }
                    : undefined
                }
              >
                {/* Searched, only the hits: the first of them is what ↵ takes. */}
                {!words && <PickItem id={NONE} label="Kein Meeting" icon={<XIcon />} />}
                {!words && meeting?.kind === 'link' && (
                  <PickItem id={LINK} label={hostOf(meeting.url)} icon={<LinkSimpleIcon />} />
                )}
                {!words && callsAllowed && (channels.length > 0 || others.length > 0) && (
                  <ListBoxSeparator />
                )}
                {callsAllowed &&
                  channels.map((each) => (
                    <PickItem
                      key={each.id}
                      id={`c:${each.id}`}
                      label={each.name}
                      icon={<PlaceMark channel={each} />}
                    />
                  ))}
                {callsAllowed &&
                  others.map((person) => (
                    <PickItem
                      key={person.id}
                      id={`p:${person.id}`}
                      label={person.name}
                      icon={<UserAvatar author={person} size="sm" nativeTitle={false} />}
                    />
                  ))}
              </PickList>
            );
          }}
        </Picker>
        {meeting && <span className="ml-auto shrink-0">{<JoinMeeting meeting={meeting} />}</span>}
      </div>
      {linkShown && (
        <div className="flex items-center gap-2 pl-6">
          <Input
            value={typing ?? (meeting?.kind === 'link' ? meeting.url : '')}
            readOnly={!canEdit}
            onFocus={() => {
              if (typing === null && meeting?.kind === 'link') setTyping(meeting.url);
            }}
            onChange={(event) => setTyping(event.target.value)}
            onBlur={keepLink}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            inputMode="url"
            placeholder="https://zoom.us/j/…"
            aria-label="Link zum Meeting"
            className="min-w-0 flex-1"
          />
        </div>
      )}
    </div>
  );
}
