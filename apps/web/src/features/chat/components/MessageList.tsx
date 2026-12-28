import { SentAttachments } from '@/features/attachments';
import { pastEnd, roomOf, useFade, WITH_KEYBOARD } from '@/components/motion';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  AI_AUTHOR,
  AI_NAME,
  emojiCount,
  ownEmojiPattern,
  MAX_MESSAGE_LENGTH,
  type AccountAuthor,
  type ChatMessage,
} from '@slider/shared';
import { accentColor } from '@/lib/accent';
import { isPending, messageKey } from '@/lib/api';
import { pluralize } from '@/lib/format';
import { isModEnter } from '@/lib/keyboard';
import { AiWords } from '@/lib/links';
import { chatMatches, useMarkedMatches, useShowHit } from '@/lib/chat-search';
import { AgentAvatar, CallEntry } from '@/features/cloud';
import { cn } from '@/lib/utils';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useMediaQuery } from '@/hooks/use-media-query';
import {
  edgeOf,
  placeNow,
  useRowMenu,
  type MenuPlace,
  type RowMenuOptions,
} from '@/hooks/use-row-menu';
import { showToast } from '@/lib/toast';
import { useOwnEmoji } from '@/lib/workspace-emoji';
import { dayKey, dayOf, stampOf, timeOf } from '../lib/time';
import { markupTrim } from '../lib/markup';
import { MessageText, type NamedAgent } from './MessageText';
import { RichField } from './LazyRichField';
import type { RichFieldHandle } from './RichField';
import { ReplyQuote } from './ReplyQuote';
import { EmojiPopover } from './reactions/EmojiPopover';
import { ReactionChips } from './reactions/Reactions';
import {
  QUICK_REACTIONS,
  REACTIONS_BESIDE,
  reactionState,
  type ReactionState,
} from './reactions/reaction-state';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
} from '@/components/ui/input-group';
import { InlineButton } from '@/components/ui/link';
import { PopoverTrigger } from '@/components/ui/popover';
import { AvatarStack, UserAvatar } from '@/components/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { SwipeRow, type SwipeAction } from '@/components/ui/swipe-row';
import {
  ArrowBendUpRightIcon,
  ArrowUUpLeftIcon,
  CaretLineDownIcon,
  ChatsIcon,
  CopyIcon,
  EnvelopeSimpleIcon,
  PencilSimpleIcon,
  PushPinIcon,
  SmileyIcon,
  TrashIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';
import { DELETED_ACCOUNT_NAME } from '@/lib/labels';

/** Messages of one author this close together stand as one block, under one name. */
const BLOCK_MS = 5 * 60_000;
/** Older messages are asked for this close to the top. */
const OLDER_PX = 240;
/** Closer to the end than this, the list follows what comes in. */
const PINNED_PX = 48;

const whoOf = (message: ChatMessage) =>
  message.ai ? 'ai' : message.agent ? `agent:${message.agent.id}` : (message.author?.id ?? 'gone');

/** Above a block: who wrote it, as small as in an agent's chat. */
function Who({ message }: { message: ChatMessage }) {
  if (message.ai) return <UserAvatar author={AI_AUTHOR} size="sm" />;
  if (message.agent) return <AgentAvatar id={message.agent.id} />;
  return (
    <UserAvatar
      author={message.author ?? { name: DELETED_ACCOUNT_NAME, type: 'deleted', color: 'deleted' }}
      size="sm"
    />
  );
}

function Editor({
  message,
  onSave,
  onCancel,
}: {
  message: ChatMessage;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(message.text);
  // Only what was changed is saved: the words read back unchanged are not an edit.
  const [touched, setTouched] = useState(false);
  const ref = useRef<RichFieldHandle>(null);
  useEffect(() => ref.current?.focus(), []);
  const save = () => {
    const trimmed = markupTrim(text);
    if (!touched || !trimmed || trimmed === message.text) onCancel();
    else onSave(trimmed);
  };
  return (
    // shadcn's input group around the words, as the composer's.
    <InputGroup>
      <RichField
        ref={ref}
        label={t('Nachricht ändern')}
        placeholder=""
        value={text}
        maxLength={MAX_MESSAGE_LENGTH}
        maxHeight={240}
        onChange={(next) => {
          setText(next);
          setTouched(true);
        }}
        onKeyDownCapture={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          } else if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            (isModEnter(event) || !ref.current?.inList())
          ) {
            event.preventDefault();
            event.stopPropagation();
            save();
          }
        }}
        onKeyDown={(event) => event.stopPropagation()}
      />
      {/* Its buttons an addon row under the words, as the composer's. */}
      <InputGroupAddon align="block-end">
        <InputGroupText className="max-sm:hidden">
          {t('Esc bricht ab, Enter speichert')}
        </InputGroupText>
        <InputGroupButton className="ml-auto" onPress={onCancel}>
          {t('Abbrechen')}
        </InputGroupButton>
        <InputGroupButton variant="default" onPress={save}>
          {t('Speichern')}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * A message's tools beside it while the pointer is on it (the user, 2026-12-26: over it they hid the
 * message before) – on a popover's surface, in the room every message leaves free at its side, level
 * with its middle. In two rows, the emoji at hand over the rest.
 */
function Tools({
  own,
  reaction,
  onReply,
  more,
}: {
  own: boolean;
  /** The usual emoji and all others, before the rest. */
  reaction?: ReactionState;
  onReply?: () => void;
  /** Everything else, behind „Mehr“ – one alone stands as its button. */
  more: readonly MenuAction[];
}) {
  const [only] = more;
  if (!reaction && !onReply && !only) return null;
  return (
    <div
      className={cn(
        // Seen while a menu or the emoji of theirs is open, too. The gap to the message is theirs: the
        // pointer gets there.
        'invisible absolute inset-y-0 z-10 flex w-max items-center group-focus-within/message:visible group-hover/message:visible has-aria-expanded:visible',
        own ? 'right-full pr-2' : 'left-full pl-2',
      )}
    >
      <div
        // The middle of a long message out of sight: they stay in it, over the field at the foot too.
        className="sticky top-2 bottom-24 flex flex-col gap-0.5 rounded-lg bg-popover p-0.5 shadow-md ring-1 ring-foreground/10"
      >
        {reaction && (
          <div className="flex gap-0.5">
            {REACTIONS_BESIDE.map(({ emoji, label }) => (
              <Button
                key={emoji}
                variant={reaction.mine.has(emoji) ? 'secondary' : 'ghost'}
                size="icon-xs"
                aria-label={label}
                aria-pressed={reaction.mine.has(emoji)}
                title={label}
                onPress={() => reaction.toggle(emoji)}
              >
                {emoji}
              </Button>
            ))}
          </div>
        )}
        <div className="flex gap-0.5">
          {reaction && (
            <PopoverTrigger>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t('Reagieren')}
                title={t('Reagieren')}
              >
                <SmileyIcon />
              </Button>
              <EmojiPopover label={t('Reagieren')} onPick={reaction.toggle} />
            </PopoverTrigger>
          )}
          {onReply && (
            <Button
              aria-label={t('Antworten')}
              size="icon-xs"
              variant="ghost"
              onPress={onReply}
              title={t('Antworten')}
            >
              <ArrowUUpLeftIcon />
            </Button>
          )}
          {more.length > 1 ? (
            <ActionMenu label={t('Mehr')} actions={more} triggerSize="icon-xs" align="start" />
          ) : (
            only && (
              <Button
                aria-label={only.label}
                size="icon-xs"
                variant="ghost"
                onPress={only.onSelect}
                title={only.label}
              >
                {only.icon}
              </Button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

/** What keeps the browser's own menu on a right click: marked words, a link, a picture, a field. */
const keepsOwnMenu: RowMenuOptions['unless'] = (target, row, by) => {
  if (by === 'hold') return false;
  const marked = window.getSelection();
  return (
    (marked && !marked.isCollapsed && marked.containsNode(row, true)) ||
    !!target.closest('a, img, video, audio, input, [contenteditable="true"]')
  );
};

/**
 * What of its menu a finger uncovers swiping a message sideways, as a mail's row in Post (the user,
 * 2026-12-25): to the right answers, to the left away – the first of a side by a long swipe.
 */
const SWIPES: Record<
  'lead' | 'trail',
  readonly { of: string; label: string; tone: SwipeAction['tone'] }[]
> = {
  lead: [
    { of: t('Antworten'), label: t('Antworten'), tone: 'blue' },
    { of: t('Im Thread antworten'), label: t('Thread'), tone: 'green' },
  ],
  trail: [
    { of: t('Löschen'), label: t('Löschen'), tone: 'red' },
    { of: t('Weiterleiten …'), label: t('Weiterleiten'), tone: 'yellow' },
  ],
};
const swiped = (side: keyof typeof SWIPES, actions: readonly MenuAction[]): SwipeAction[] =>
  SWIPES[side].flatMap(({ of, label, tone }) => {
    const action = actions.find((each) => each.label === of);
    return action ? [{ label, tone, icon: action.icon, onSelect: () => action.onSelect() }] : [];
  });

/**
 * A message, its menu on a right click or a long press – the emoji in a row on top, then what the
 * tools beside it do –, some of it by a finger's swipe too. `actions` empty: none.
 */
function MessageBox({
  menuLabel,
  actions,
  reaction,
  apart,
  className,
  ...props
}: ComponentProps<'article'> & {
  /** Its room to the one above. */
  apart: string;
  menuLabel: string;
  actions: readonly MenuAction[];
  reaction?: ReactionState;
}) {
  const menu = useRowMenu({ unless: keepsOwnMenu });
  const touch = useMediaQuery('(pointer: coarse)');
  // „Alle Emoji“: the picker where the menu was.
  const [picking, setPicking] = useState<MenuPlace | null>(null);
  const point = useRef<HTMLSpanElement>(null);
  // Without a menu for now (still written, being changed) it stands in the same boxes: in others all in
  // it would begin anew – an answer just done, a voice message playing.
  const has = actions.length > 0;
  const emoji: MenuAction[] = reaction
    ? [
        ...QUICK_REACTIONS.map((quick): MenuAction => ({
          label: reaction.mine.has(quick.emoji)
            ? t('{{label}} zurücknehmen', { label: quick.label })
            : quick.label,
          icon: quick.emoji,
          tile: true,
          onSelect: () => reaction.toggle(quick.emoji),
        })),
        {
          label: t('Alle Emoji'),
          icon: <SmileyIcon />,
          tile: true,
          onSelect: () => setPicking(menu.at && placeNow(menu.at, { closed: true })),
        },
      ]
    : [];
  const article = (
    <article
      {...props}
      {...(has && menu.props)}
      // A finger held on it opens the menu instead of marking words.
      className={cn(
        has &&
          'pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] pointer-coarse:[&_.select-text]:select-none',
        !touch && apart,
        className,
      )}
    />
  );
  return (
    <>
      {touch ? (
        <div className={cn('flex', apart)}>
          <SwipeRow
            lead={swiped('lead', actions)}
            trail={swiped('trail', actions)}
            lines="one"
            enabled={has && !menu.at}
            className="flex-col items-stretch"
          >
            {article}
          </SwipeRow>
        </div>
      ) : (
        article
      )}
      {menu.at && (
        <ActionContextMenu
          label={menuLabel}
          actions={[
            ...emoji,
            ...actions.map((action, index) =>
              index === 0 && emoji.length > 0 ? { ...action, divider: true } : action,
            ),
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
      {picking && reaction && (
        <>
          <span
            ref={point}
            aria-hidden
            className="fixed"
            style={{
              left: picking.x,
              top: picking.y,
              width: picking.width,
              height: picking.height,
            }}
          />
          <EmojiPopover
            label={t('Reagieren')}
            triggerRef={point}
            placement="bottom start"
            containerPadding={edgeOf(picking)}
            isOpen
            onOpenChange={(open) => {
              if (!open) setPicking(null);
            }}
            onPick={reaction.toggle}
          />
        </>
      )}
    </>
  );
}

/**
 * Messages right under a row of tabs, no pins between: up to the tabs' line, over the room between two
 * rows – they roll away under it, not a little before (the user, 2026-12-25; nor cut round any more).
 */
export const LOG_UNDER_TABS = 'first:-mt-1';

/**
 * A conversation's messages, the oldest at the top: by day, one author's in a row under one
 * name, the „Neu“ line before what one has not read. It opens at that line (or the end), follows
 * what comes in while at the end, and brings older messages when scrolled up to them.
 */
export function MessageList({
  conversationId,
  messages,
  readSeq,
  me,
  people,
  agents,
  editing,
  older,
  onEditing,
  onSave,
  unsentToo = false,
  onDelete,
  readOnly = false,
  moderate = false,
  failed,
  onRetry,
  onDiscard,
  onReact,
  onReply,
  onThread,
  threadOf,
  onForward,
  onPin,
  readBy,
  below,
  callHref,
  search,
  body,
  copyOf,
  className,
  bubbles = false,
  twoOnly,
  after,
  foot,
  focusId,
  picked,
  show,
  answering,
}: {
  conversationId: string;
  messages: ChatMessage[];
  /**
   * A message to stand at (a mail picked in Post's list): opened there instead of at the end, and
   * moved to – smoothly, the browser's own – when it changes.
   */
  focusId?: string | null;
  /**
   * Given (Post's mails as a chat): this one's bubble stands out, the own ones as all others (the
   * user, 2026-12-20).
   */
  picked?: string | null;
  /** One to go to now (a pinned one clicked): a new object each time, once it is loaded. */
  show?: { id: string } | null;
  /** Answering this one (Post's mails as a chat): all others step back (the user, 2026-12-20). */
  answering?: string | null;
  /** What was read when it opened: the „Neu“ line stands after it. */
  readSeq: number;
  me: AccountAuthor;
  people: readonly AccountAuthor[];
  /** Agents one may open: named with @ in a message, a link to their page. */
  agents?: readonly NamedAgent[];
  editing: string | null;
  older: { more: boolean; loading: boolean; load: () => void };
  onEditing: (id: string | null) => void;
  onSave: (message: ChatMessage, text: string) => void;
  /** One's own still on its way can be edited and deleted too. */
  unsentToo?: boolean;
  onDelete: (message: ChatMessage) => void;
  /** Nothing to change or delete (a mail conversation shown as a chat): copying only. */
  readOnly?: boolean;
  /** Who manages the conversation deletes anyone's message (not a call's entry). */
  moderate?: boolean;
  /** Why one's own message was not sent (`undefined`: it was, or is on its way). */
  failed?: (message: ChatMessage) => string | undefined;
  /** „Erneut senden“ / „Löschen“ under a message that was not sent. */
  onRetry?: (message: ChatMessage) => void;
  onDiscard?: (message: ChatMessage) => void;
  /** An emoji on a message, or taken back (`on: false`) – where one may write. */
  onReact?: (message: ChatMessage, emoji: string, on: boolean) => void;
  /** „Antworten“: the message quoted above the field. */
  onReply?: (message: ChatMessage) => void;
  /** „Im Thread antworten“ and „N Antworten“ under a message: its thread beside the page. */
  onThread?: (message: ChatMessage) => void;
  /** The list is this message's thread: it stands first, its answers under a line. */
  threadOf?: string;
  /** „Weiterleiten“: its words as they read, into another conversation. */
  onForward?: (message: ChatMessage, text: string) => void;
  /** „Anpinnen“ / „Lösen“, for everyone in the conversation. */
  onPin?: (message: ChatMessage) => void;
  /** Who has read up to a message: said under one's last one (`null`: nobody yet). */
  readBy?: (message: ChatMessage) => { text: string; title: string } | null;
  /** Under a message's text – a mail's attachments. */
  below?: (message: ChatMessage) => ReactNode;
  /** Where a call in the conversation opens (its entry, `message.call`). */
  callHref?: (callId: string) => string;
  /** The chat's search: only the messages it finds, marked (`lib/chat-search.ts`). */
  search?: { query: string; clear: () => void };
  /** In place of a message's words, where it has more (an agent's answer: how it stands). */
  body?: (message: ChatMessage) => ReactNode | undefined;
  /** What „Kopieren“ copies of a message; its words by default. */
  copyOf?: (message: ChatMessage) => string;
  /** Its place in the column (`LOG_UNDER_TABS`). */
  className?: string;
  /**
   * Everyone's in a bubble (a mail as a chat, the user, 2026-12-20): one's own in the strong
   * contrast (primary), the others' muted – pictures in them ringed in their bubble's ground.
   */
  bubbles?: boolean;
  /**
   * Between two, oneself and a person or an agent: who wrote is seen by the side it stands on – no
   * faces, no names, the time in the message, its last row (the user, 2026-12-27). Anyone else's words
   * among them (an agent's in a direct chat, a person's from when the agent was shared) say whose they
   * are.
   */
  twoOnly?: 'person' | 'agent';
  /** Under the last message (who is writing, what an agent noticed where it watches). */
  after?: ReactNode;
  /**
   * What one writes in: it lies over the list's end, the messages scroll on under it down to the
   * window's foot (the user, 2026-12-23). The column it stands in ends 8px over that foot
   * (`FIELD_AT_FOOT`).
   */
  foot?: ReactNode;
}) {
  // Its messages dimming and back (sending, another answered): Überblenden as everywhere.
  const fade = useFade();
  const ownEmoji = useOwnEmoji().urls;
  const listRef = useRef<HTMLDivElement>(null);
  // The messages alone, without the field that scrolls with them.
  const logRef = useRef<HTMLDivElement>(null);
  const newRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  // How high it was when last seen: another height scrolls it too, without a finger.
  const seen = useRef('');
  // How far (px) it stood from its end when last scrolled.
  const leftBefore = useRef(0);
  const [away, setAway] = useState(false);
  // Before older ones come in at the top: which was the first, how tall it was and where it stood –
  // so the view stays where it is.
  const topBefore = useRef<{ first: string | undefined; height: number; at: number } | null>(null);
  const opened = useRef<string | null>(null);
  const query = search?.query.trim() ?? '';
  const searching = query !== '';
  useMarkedMatches(logRef, query);
  const showHit = useShowHit(listRef, searching, () => search?.clear());
  const loaded = new Set(messages.map((each) => each.id));

  const firstNew = messages.find(
    (each) =>
      each.seq > readSeq &&
      !isPending(each) &&
      whoOf(each) !== me.id &&
      // A call is no news to who was in it.
      !each.call?.people.some((person) => person.id === me.id),
  );
  const last = messages.at(-1);
  const lastPending = !!last && isPending(last);
  const { copy } = useCopyToClipboard();
  const lastOwn = messages.findLast(
    (each) =>
      !each.deleted && !isPending(each) && !each.agent && !each.call && each.author?.id === me.id,
  );
  const readLine = !searching && lastOwn ? readBy?.(lastOwn) : null;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // Only once they are there: one that came at the end meanwhile moves nothing.
    const top = topBefore.current;
    if (top && top.first !== messages[0]?.id) {
      topBefore.current = null;
      if (opened.current === conversationId) {
        // From where it stood, not from where it is: Chrome has moved it already, by itself.
        list.scrollTop = top.at + list.scrollHeight - top.height;
        return;
      }
    }
    if (opened.current !== conversationId && messages.length > 0) {
      opened.current = conversationId;
      const line = newRef.current;
      const focused = focusId
        ? list.querySelector<HTMLElement>(`[data-message="${CSS.escape(focusId)}"]`)
        : null;
      // Not by `offsetTop`: that counts from the row it is swiped in.
      if (focused)
        list.scrollTop +=
          focused.getBoundingClientRect().top -
          list.getBoundingClientRect().top -
          list.clientHeight / 3;
      else if (line) list.scrollTop = Math.max(0, line.offsetTop - list.clientHeight / 3);
      else list.scrollTop = list.scrollHeight;
      pinned.current = list.scrollHeight - list.scrollTop - list.clientHeight < PINNED_PX;
      return;
    }
    // One's own message always brings one to the end.
    if (pinned.current || lastPending) {
      // Not while it has room past its end, for a held message's menu.
      if (!roomOf(list)) list.scrollTop = list.scrollHeight;
      pinned.current = true;
    }
    // `focusId` only as it opens; a change moves there smoothly (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, messages.length, last?.id, last?.text, lastPending, editing]);

  // Another message to stand at, the list open already: moved to, smoothly (at once where one
  // asked for less motion) – no longer held at its end.
  const goTo = (id: string | null | undefined) => {
    const there = id ? listRef.current?.querySelector(`[data-message="${CSS.escape(id)}"]`) : null;
    const list = listRef.current;
    if (!there || !list) return;
    pinned.current = false;
    // Far away (its older messages just loaded): at once – on a long way there the list, still
    // near its end, would be held there again.
    const far =
      Math.abs(there.getBoundingClientRect().top - list.getBoundingClientRect().top) >
      2 * list.clientHeight;
    there.scrollIntoView({
      block: 'center',
      behavior:
        far || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };
  const focusedBefore = useRef(focusId);
  useEffect(() => {
    if (focusedBefore.current === focusId) return;
    focusedBefore.current = focusId;
    goTo(focusId);
  }, [focusId]);
  useEffect(() => goTo(show?.id), [show]);

  /** While older ones are on their way: where it stands by now. */
  const noteTop = ({ scrollHeight, scrollTop }: HTMLElement) => {
    if (topBefore.current)
      topBefore.current = { ...topBefore.current, height: scrollHeight, at: scrollTop };
  };

  // What grows once it came – a picture, a document's pages, a link's card –, and less room for the
  // list itself (the field grows, pinned ones unfold) keep a list that stood at its end there.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => {
      seen.current = `${list.scrollHeight} ${list.clientHeight}`;
      noteTop(list);
      if (pinned.current && !roomOf(list)) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    for (const child of list.children) observer.observe(child);
    return () => observer.disconnect();
  }, [messages.length]);

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    noteTop(list);
    // The keyboard came or went: the browser moved it, the observer above has yet to hear of it.
    const height = `${list.scrollHeight} ${list.clientHeight}`;
    // Not while it has room past its end, for a held message's menu.
    if (pinned.current && seen.current !== height && !roomOf(list)) {
      seen.current = height;
      list.scrollTop = list.scrollHeight;
      return;
    }
    // On its way up from its end (`goTo`) it is not held there again.
    const left = -pastEnd(list);
    pinned.current = left < PINNED_PX && (pinned.current || left <= leftBefore.current);
    leftBefore.current = left;
    setAway(!pinned.current && left > 400);
    if (list.scrollTop < OLDER_PX && older.more && !older.loading) {
      topBefore.current = {
        first: messages[0]?.id,
        height: list.scrollHeight,
        at: list.scrollTop,
      };
      older.load();
    }
  };

  const rows: ReactNode[] = [];
  let previous: ChatMessage | undefined;
  let before: string | undefined;
  let underRoot = false;
  const listed = messages.filter(
    (message) =>
      // Deleted: gone, nothing left in its place (the user, 2026-12-21) – but where a thread hangs
      // on it: there it says so, the answers stay within reach.
      (!message.deleted || message.thread) &&
      (!searching || chatMatches(`${message.mail?.subject ?? ''}\n${message.text}`, query)),
  );
  // Sent while it is edited, it is the same one still.
  const isEditing = (message: ChatMessage) =>
    editing !== null && (editing === message.id || editing === messageKey(message));
  for (const [index, message] of listed.entries()) {
    const newDay = before === undefined || before !== dayKey(message.createdAt);
    before = dayKey(message.createdAt);
    const isFirstNew = !searching && message === firstNew;
    const head =
      newDay ||
      isFirstNew ||
      !previous ||
      whoOf(previous) !== whoOf(message) ||
      new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() > BLOCK_MS;
    // One's own on the right in a bubble, everyone else's on the left – as in an agent's chat.
    const own = !message.agent && !message.call && message.author?.id === me.id;
    const mine = !readOnly && own;
    const notSent = isPending(message) ? failed?.(message) : undefined;
    const settled = !isPending(message);
    const editingIt = isEditing(message);
    const reactable = !message.call && !message.deleted && settled;
    const custom = message.deleted || editingIt ? undefined : body?.(message);
    const reaction = reactable
      ? reactionState(message.reactions ?? [], me.id, Boolean(onReact), (emoji, on) =>
          onReact?.(message, emoji, on),
        )
      : undefined;
    const name = message.ai
      ? AI_NAME
      : (message.agent?.title ?? message.author?.name ?? DELETED_ACCOUNT_NAME);
    const time = (
      <time
        dateTime={message.createdAt}
        title={stampOf(message.createdAt)}
        className={cn('shrink-0 tabular-nums', twoOnly && own && 'ml-auto')}
      >
        {timeOf(message.createdAt)}
      </time>
    );
    const byAgent = Boolean(message.agent || message.ai);
    const bare = twoOnly !== undefined && (own || byAgent === (twoOnly === 'agent'));
    // Several in the same minute: the last one says when (the user, 2026-12-28).
    const next = listed[index + 1];
    const timeBelow =
      bare &&
      !!next &&
      !next.call &&
      !isEditing(next) &&
      stampOf(next.createdAt) === stampOf(message.createdAt);
    const words = copyOf?.(message) ?? message.text;
    const answers = reactable && onReply ? () => onReply(message) : undefined;
    const touchable =
      !message.deleted && !editingIt && (settled || (unsentToo && mine && notSent === undefined));
    const canReact = touchable && reaction?.canReact ? reaction : undefined;
    const more: MenuAction[] = [
      ...(reactable && onThread
        ? [
            {
              label: t('Im Thread antworten'),
              icon: <ChatsIcon />,
              onSelect: () => onThread(message),
            },
          ]
        : []),
      ...(reactable && onForward
        ? [
            {
              label: t('Weiterleiten …'),
              icon: <ArrowBendUpRightIcon />,
              onSelect: () => onForward(message, words),
            },
          ]
        : []),
      ...(reactable && onPin
        ? [
            {
              label: message.pinned ? t('Lösen') : t('Anpinnen'),
              icon: <PushPinIcon />,
              onSelect: () => onPin(message),
            },
          ]
        : []),
      ...(words
        ? [
            {
              label: t('Kopieren'),
              icon: <CopyIcon />,
              onSelect: () =>
                void copy(words).then((copied) => {
                  if (!copied) showToast(t('Kopieren fehlgeschlagen'), 'danger');
                }),
            },
          ]
        : []),
      ...(mine
        ? [
            {
              label: t('Bearbeiten'),
              icon: <PencilSimpleIcon />,
              onSelect: () => onEditing(message.id),
            },
          ]
        : []),
      ...(mine || (!readOnly && moderate && !message.call)
        ? [
            {
              label: t('Löschen'),
              icon: <TrashIcon />,
              tone: 'danger' as const,
              onSelect: () => onDelete(message),
            },
          ]
        : []),
    ];
    const menu: MenuAction[] =
      // Read only (a mail shown as a chat): the browser's own menu does.
      touchable && !readOnly
        ? [
            ...(answers
              ? [{ label: t('Antworten'), icon: <ArrowUUpLeftIcon />, onSelect: answers }]
              : []),
            ...more,
          ]
        : [];
    // A few emoji and nothing else: large, without a bubble.
    const large =
      !message.replyTo && !message.attachments?.length && !editingIt
        ? emojiCount(
            message.text.replace(ownEmojiPattern(), (whole, name: string) =>
              ownEmoji.has(name) ? '👍' : whole,
            ),
          )
        : 0;
    const jumbo = large > 0 && large <= 3 && custom === undefined && !bubbles;
    rows.push(
      <Fragment key={messageKey(message)}>
        {newDay && (
          <div className="flex items-center gap-3 py-3">
            <Separator className="flex-1" />
            <Badge variant="secondary">{dayOf(message.createdAt)}</Badge>
            <Separator className="flex-1" />
          </div>
        )}
        {/* A thread's answers under its message: a line, or their day's own. */}
        {underRoot && !newDay && (
          <div className="py-3">
            <Separator />
          </div>
        )}
        {isFirstNew && (
          <div
            ref={newRef}
            role="separator"
            aria-label={t('Neu')}
            className="flex items-center gap-3 py-3"
          >
            <span className="h-px flex-1" style={{ backgroundColor: accentColor(me.color) }} />
            <span className="text-xs font-semibold" style={{ color: accentColor(me.color) }}>
              {t('Neu')}
            </span>
            <span className="h-px flex-1" style={{ backgroundColor: accentColor(me.color) }} />
          </div>
        )}
        <MessageBox
          menuLabel={t('Nachricht von {{name}}', { name })}
          actions={menu}
          reaction={canReact}
          apart={head ? 'mt-4' : 'mt-1'}
          aria-label={`${name}, ${timeOf(message.createdAt)}`}
          data-message={message.id}
          style={fade.style}
          onClick={showHit(message.id)}
          className={cn(
            'relative flex max-w-full min-w-0 flex-col gap-1',
            fade.className,
            // Editing, or a call over: as wide as the conversation.
            editingIt || (message.call && !message.deleted)
              ? 'self-stretch'
              : own
                ? 'ml-12 items-end self-end pointer-fine:ml-24 sm:ml-24'
                : 'mr-12 items-start self-start pointer-fine:mr-24 sm:mr-24',
            isPending(message) && notSent === undefined && 'opacity-60',
            answering && message.id !== answering && 'opacity-50',
            searching && 'cursor-pointer',
          )}
        >
          <div
            // Held it comes out of the page with its face, name and time, on a card 8px larger.
            data-lift-room={8}
            className={cn(
              'group/message relative flex max-w-full min-w-0 flex-col gap-1',
              own ? 'items-end' : 'items-start',
              (editingIt || message.call) && 'w-full',
            )}
          >
            {head &&
              !bare &&
              (own ? (
                <div className="relative flex min-h-6 items-center gap-1.5 text-xs text-muted-foreground">
                  {time}
                  <Who message={message} />
                </div>
              ) : (
                <div className="relative flex min-h-6 max-w-full min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <Who message={message} />
                  <span className="truncate">{name}</span>
                  {message.agent && <Badge variant="secondary">{t('Agent')}</Badge>}
                  {time}
                </div>
              ))}
            <div
              className={cn('relative max-w-full min-w-0', (editingIt || message.call) && 'w-full')}
            >
              <div
                title={(bare ? !timeBelow : head) ? undefined : stampOf(message.createdAt)}
                // Held (`holdDown`): the bubble is lit, not the box with name and time around it.
                data-hold-ground={bubbles || (own && !jumbo)}
                className={cn(
                  'relative max-w-full min-w-0',
                  editingIt || message.call
                    ? 'w-full'
                    : bubbles
                      ? cn(
                          'rounded-xl px-3 py-2',
                          message.id === picked
                            ? // The other scheme within: every part in it –
                              // links, files, badges – takes its colours from there, none is lost.
                              'theme-invert bg-card text-card-foreground [&_[data-slot=avatar]]:ring-card'
                            : 'bg-muted [&_[data-slot=avatar]]:ring-muted',
                        )
                      : own &&
                        (jumbo ? 'flex flex-col items-end' : 'rounded-xl bg-muted px-3 py-2'),
                )}
              >
                {/* It came as a mail: its subject, so one knows (a colleague's mail in the chat). */}
                {message.mail && !message.deleted && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <EnvelopeSimpleIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{message.mail.subject || t('(ohne Betreff)')}</span>
                  </p>
                )}
                {message.forwarded && !editingIt && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ArrowBendUpRightIcon className="size-3.5 shrink-0" />
                    {t('Weitergeleitet')}
                  </p>
                )}
                {message.pinned && !message.deleted && !editingIt && (
                  <p
                    className="flex items-center gap-1.5 text-xs text-muted-foreground"
                    title={stampOf(message.pinned.at)}
                  >
                    <PushPinIcon className="size-3.5 shrink-0" />
                    {message.pinned.by
                      ? t('Angepinnt von {{by}}', { by: message.pinned.by })
                      : t('Angepinnt')}
                  </p>
                )}
                {message.replyTo && !message.deleted && !editingIt && (
                  <ReplyQuote
                    quote={message.replyTo}
                    className="mb-1"
                    onShow={
                      loaded.has(message.replyTo.id)
                        ? () =>
                            listRef.current
                              ?.querySelector(`[data-message="${CSS.escape(message.replyTo!.id)}"]`)
                              ?.scrollIntoView({ block: 'center' })
                        : undefined
                    }
                  />
                )}
                {message.deleted ? (
                  <p className="text-sm text-muted-foreground italic">{t('Nachricht gelöscht')}</p>
                ) : editingIt ? (
                  <Editor
                    message={message}
                    onCancel={() => onEditing(null)}
                    onSave={(text) => {
                      onEditing(null);
                      onSave(message, text);
                    }}
                  />
                ) : custom !== undefined ? (
                  custom
                ) : message.call && callHref ? (
                  // A call here, over: one entry that opens its page.
                  <CallEntry call={message.call} to={callHref(message.call.id)} />
                ) : (
                  <>
                    {(message.text || !message.attachments?.length) && (
                      <div
                        className={cn(
                          'break-words whitespace-pre-wrap text-foreground select-text',
                          jumbo ? 'text-4xl' : 'text-sm',
                        )}
                      >
                        <AiWords ai={Boolean(message.agent || message.ai || message.plainLinks)}>
                          <MessageText
                            text={message.text}
                            people={people}
                            me={me}
                            agents={agents}
                          />
                        </AiWords>
                        {message.editedAt && (
                          <span
                            className="ml-1 text-xs text-muted-foreground"
                            title={stampOf(message.editedAt)}
                          >
                            {t('(bearbeitet)')}
                          </span>
                        )}
                      </div>
                    )}
                    <SentAttachments
                      attachments={message.attachments}
                      pages
                      className={cn(message.text && 'pt-1.5')}
                    />
                  </>
                )}
                {below?.(message)}
                <ReactionChips
                  state={reaction}
                  // A call's entry says when it was itself.
                  time={bare && !timeBelow && !message.call && !editingIt && time}
                />
              </div>
              {touchable && <Tools own={own} reaction={canReact} onReply={answers} more={more} />}
            </div>
          </div>
          {message.thread && onThread && (
            // No frame, in the message's own font, one size smaller (the user, 2026-12-25).
            <InlineButton
              className="flex items-center gap-1.5 text-xs text-foreground pointer-coarse:min-h-(--row-height)"
              title={t('Letzte Antwort: {{stampOf}}', { stampOf: stampOf(message.thread.lastAt) })}
              onPress={() => onThread(message)}
            >
              <AvatarStack authors={message.thread.people} max={3} />
              {pluralize(message.thread.count, t('Antwort'), t('Antworten'))}
            </InlineButton>
          )}
          {readLine && message.id === lastOwn?.id && (
            <p className="max-w-full truncate text-xs text-muted-foreground" title={readLine.title}>
              {readLine.text}
            </p>
          )}
          {notSent !== undefined && (
            <p
              role="alert"
              className="flex flex-wrap items-center gap-x-2 text-xs text-destructive"
            >
              <WarningCircleIcon className="size-3.5 shrink-0" />
              <span>
                {notSent ? t('Nicht gesendet: {{notSent}}', { notSent }) : t('Nicht gesendet')}
              </span>
              <InlineButton onPress={() => onRetry?.(message)}>{t('Erneut senden')}</InlineButton>
              <span aria-hidden className="text-muted-foreground">
                |
              </span>
              <InlineButton onPress={() => onDiscard?.(message)}>{t('Löschen')}</InlineButton>
            </p>
          )}
        </MessageBox>
      </Fragment>,
    );
    // Under the line of a thread one starts anew: who wrote it, when.
    underRoot = threadOf === message.id;
    previous = underRoot ? undefined : message;
  }

  const toNewest = away && (
    // At the right, its sign alone (the user, 2026-12-20).
    <Button
      variant="ghost"
      size="icon"
      aria-label={t('Zu den neuesten')}
      title={t('Zu den neuesten')}
      onPress={() => {
        const list = listRef.current;
        if (list) list.scrollTo({ top: list.scrollHeight });
      }}
      className={cn('absolute right-3', foot ? 'bottom-[calc(100%+0.75rem)]' : 'bottom-3')}
    >
      <CaretLineDownIcon />
    </Button>
  );

  return (
    <div
      className={cn(
        'relative flex min-h-0 flex-1 flex-col',
        foot && '-mb-[calc(0.5rem+var(--app-foot))]',
        className,
      )}
    >
      <div
        ref={listRef}
        onScroll={onScroll}
        className={cn(
          // Not sideways: what hangs beside a message (its hidden buttons) reaches past the edge.
          'head-list head-room flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain',
          // To the window's edge, or the field's shadow was cut off in a line beside it.
          'max-md:-mx-2 max-md:px-2',
          foot && 'pb-[calc(0.5rem+var(--app-foot))]',
        )}
      >
        <div
          ref={logRef}
          // Few messages stand at its lower edge.
          {...{ [WITH_KEYBOARD]: 'bottom' }}
          role="log"
          aria-label={t('Nachrichten')}
          className="flex flex-1 shrink-0 flex-col pb-3"
        >
          <div className="flex-1" />
          {older.loading && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {searching ? t('Ältere Nachrichten werden durchsucht …') : t('Ältere laden …')}
            </p>
          )}
          {rows}
          {searching && rows.length === 0 && !older.more && (
            <p className="m-auto py-3 text-sm text-muted-foreground">{t('Nichts gefunden.')}</p>
          )}
          {!searching && after}
        </div>
        {foot && (
          // No ground of its own: the messages roll on under the field's floating tools (the user,
          // 2026-12-24). What stands in it brings one, so no words of a message run through it.
          // On a phone as wide as the bar under it.
          <div
            {...{ [WITH_KEYBOARD]: '' }}
            className="sticky bottom-0 z-10 flex shrink-0 flex-col gap-1.5 bar-over:px-2"
          >
            {toNewest}
            {foot}
          </div>
        )}
      </div>
      {!foot && toNewest}
    </div>
  );
}
