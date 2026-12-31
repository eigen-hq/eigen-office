import { FIELD_BARE } from '@/lib/field-ground';
import {
  Fragment,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  EVERYONE_TAG,
  MAX_MESSAGE_LENGTH,
  ownEmojiName,
  searchFold,
  type AccountAuthor,
  type Attachment,
} from '@slider/shared';
import {
  AttachmentChips,
  AttachmentPictures,
  hasPicture,
  canRecord,
  RecorderPanel,
  recordingFile,
  useFileDrop,
  VoiceMemoBar,
  type Attachments,
  type Recording,
  type VideoSource,
} from '@/features/attachments';
import { AgentAvatar } from '@/features/cloud';
import { isModEnter, isModKey } from '@/lib/keyboard';
import { useTypeInto } from '@/lib/useTypeInto';
import { isApplePlatform } from '@/lib/platform';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { isTextTarget } from '@/lib/dom';
import { OnHeadStage, useHasHeadStage } from '@/lib/head-row';
import { useBarActions } from '@/lib/path-end';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useToolsOnFocus } from '@/hooks/use-tools-on-focus';
import { laterChoices } from '../lib/later';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import {
  draftHtmlOf,
  draftOf,
  setDraft,
  useDrafts,
  useWritingHere,
  type DraftTarget,
} from '@/lib/drafts';
import { markupTrim } from '../lib/markup';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem, ListBoxSeparator } from '@/components/ui/list-box';
import { AutocompleteEditor } from '@/components/ui/autocomplete-editor';
import { loadEmoji } from './reactions/emoji-ahead';
import { EmojiRows } from './reactions/LazyEmojiRows';
import { RichField } from './LazyRichField';
import { MailTimeLine } from './mail/MailTimeLine';
import { rowSizes } from '@/lib/page-row';
import { NARROW_QUERY } from '@/lib/narrow-query';
import type { RichFieldHandle } from './RichField';
import { Button } from '@/components/ui/button';
import { Toolbar } from '@/components/ui/toolbar';
import { groundClass } from '@/components/ui/bottom-nav';
import { Fold, IconSwitch, useFade } from '@/components/motion';
import { tapOverKeyboard } from '@/hooks/use-screen-keyboard';
import { FOUR_ROWS, ONE_ROW } from '../lib/field';
import { FileTrigger } from '@/components/ui/file-trigger';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from '@/components/ui/input-group';
import { Popover } from '@/components/ui/popover';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  PaperPlaneTiltIcon,
  AtIcon,
  CalendarBlankIcon,
  CameraIcon,
  ClockIcon,
  HourglassMediumIcon,
  MicrophoneIcon,
  PaperclipIcon,
  PlusIcon,
  SmileyIcon,
  TextTIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { t } from '@/lib/i18n';

const SUGGESTIONS = 8;
/** On „Senden“ while the message waits for a file still going up. */
const WAITS = t('Geht los, sobald der Anhang da ist');

/** An agent to name with @. */
export interface TagAgent {
  id: string;
  name: string;
  /** In the conversation (its own, or added): offered before the people. */
  here?: boolean;
}

/** One to name with @: a person or an agent. */
type Named =
  { kind: 'person'; person: AccountAuthor } | ({ kind: 'agent' } & TagAgent) | { kind: 'everyone' };

/**
 * The field every conversation is written in – with people or with an agent (`AgentComposer`
 * only hands it the agent's files and draft), a mail's reply too: Enter sends, Shift+Enter breaks
 * the line (a mail's reply: ⌘↵ sends, Enter breaks the line, as a new mail's), @ offers the
 * people and agents to name – those in the conversation first – ↑ in an empty field
 * changes one's last message. Files, a recorded video: wherever they are given.
 */
export function Composer({
  conversationId,
  target,
  keepDraft = true,
  prefill,
  label = t('Nachricht schreiben'),
  placeholder,
  people,
  agents = [],
  onSend,
  onSchedule,
  onTyping,
  onEditLast,
  onEscape,
  busy = false,
  focusOnOpen = true,
  maxHeight = FOUR_ROWS,
  maxLength = MAX_MESSAGE_LENGTH,
  sendKey = 'enter',
  onFiles,
  attach,
  variant = 'float',
  filesInBar = false,
  filmsInHead = false,
  headTools = null,
  formatBar = null,
  headToolsAfter,
  typeInto = true,
  signature,
  signatureChoice,
  everyone = false,
  ownEmoji = false,
  rich = true,
  styled = false,
  leading,
}: {
  /** Drafts are kept per conversation. */
  conversationId: string;
  /** Where the draft goes (a conversation, a mail's answer) – kept for the account with it. */
  target?: DraftTarget;
  /** `false`: what is written is not kept (an agent asked beside a mail). */
  keepDraft?: boolean;
  /** A text to start from, put into the field each time it is another one (a picked example). */
  prefill?: { text: string } | null;
  /** The form's name for screen readers (`Nachricht an den Agenten`). */
  label?: string;
  placeholder: string;
  /** Who can be named with @. */
  people: readonly AccountAuthor[];
  /** The agents one may name here with @. */
  agents?: readonly TagAgent[];
  /**
   * The words – and the files put on them, where `attach` is. A promise of `false`: refused – the
   * words and the files go back into the field.
   */
  onSend: (
    text: string,
    attachments: Attachment[],
    /** A mail's words with fonts, colours and places (`styled`); `null`: `text` alone. */
    html?: string | null,
  ) => void | Promise<boolean>;
  /**
   * „Später senden“ (a right click on „Senden“, the menu key on it): the words and files go at
   * `at` instead – as `onSend`, a promise of `false` puts them back.
   */
  onSchedule?: (text: string, attachments: Attachment[], at: Date) => Promise<boolean>;
  onTyping?: () => void;
  onEditLast?: () => void;
  /** Esc in the field – where the page has one (back, on „Neu“); else the field keeps it. */
  onEscape?: () => void;
  /** Nothing is sent right now (an order being placed). */
  busy?: boolean;
  /**
   * The caret in the field when the conversation opens (not beside a list stepped with ↑/↓) – never
   * on a touch screen: there the finger's tap has to be what focuses it, or an iPad keeps the
   * Pencil's small keyboard for it. `asked`: opened to be written in („Antworten“), there too.
   */
  focusOnOpen?: boolean | 'asked';
  /**
   * How tall the words grow before they scroll: four rows (the user, 2026-12-24); a mail's reply
   * grows with its words (`Infinity`).
   */
  maxHeight?: number | string;
  maxLength?: number;
  /** `mod-enter`: ⌘↵ sends, Enter breaks the line – a mail's reply, as a new mail. */
  sendKey?: 'enter' | 'mod-enter';
  /** Files put on it (a mail's reply): the clip picks them, pasted ones come too. */
  onFiles?: (files: File[]) => void;
  /**
   * Files put on a message (a conversation's): pasted into the field or picked with the clip,
   * shown under the words and sent along – a message may be files alone.
   */
  attach?: Attachments;
  /**
   * `float` over the conversation (default); `inline` in a column that scrolls; `top` at a page's
   * top beside its buttons (`Agenten`, „Neu“): as high as they are, dressed as every field there;
   * `page` the whole of a column (a mail's reply drafted beside it): no frame, the format bar
   * standing over the words.
   */
  variant?: 'float' | 'inline' | 'top' | 'page';
  /**
   * Where its clip stands instead of the row under the words – the head of the column
   * (a mail's draft beside it, whose „Senden“ is the page's): no row under the words then.
   */
  headTools?: HTMLElement | null;
  /** Its page has the clip in the phone's bar (`BarFiles`): none in the field there. */
  filesInBar?: boolean;
  /** The camera comes in the page's head, not under the field – where that head can (`OnHeadStage`). */
  filmsInHead?: boolean;
  /** Where its format bar stands instead of under the words (`RichField` `barTarget`). */
  formatBar?: HTMLElement | null;
  /** What follows its own buttons there, in the same group (a draft's „Löschen“). */
  headToolsAfter?: ReactNode;
  /**
   * Typing with the focus outside a field (a chat just picked in the side bar) writes here – off
   * where letters are the page's keys (a mail's R, A, F, j/k).
   */
  typeInto?: boolean;
  /** What goes under it on sending (a mail's reply, `withSignature`): shown once words stand. */
  signature?: string | null;
  /** Over the signature: which one goes (a mail's reply, `SignatureChoice`). */
  signatureChoice?: ReactNode;
  /** „@alle“ offered first among the people (a conversation's field). */
  everyone?: boolean;
  /** The workspace's own emoji are offered, too: what is written shows them (`MessageText`). */
  ownEmoji?: boolean;
  /**
   * Typed as it will show (`RichField`): bold, lists, headings… – off where the words go out as
   * plain text (a mail's reply).
   */
  rich?: boolean;
  /**
   * A mail's field: fonts, sizes, colours and places in its bar (`RichField` `styled`) – its words
   * go to `onSend` as `html` too, and wait in the draft so.
   */
  styled?: boolean;
  /** In a row under the words, its tools beside it (a mail's chat: whom the answer goes to). */
  leading?: ReactNode;
}) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // The rich field: its editable element (measured, typed into from outside) and its handle.
  const richElementRef = useRef<HTMLDivElement>(null);
  const richRef = useRef<RichFieldHandle>(null);
  const elementRef = rich ? richElementRef : fieldRef;
  const focusField = () =>
    rich ? richRef.current?.focus() : fieldRef.current?.focus({ preventScroll: true });
  const pickerRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // What was written and not sent – back when one returns to the conversation (`Entwürfe`).
  const draftIn = (key: string) => (keepDraft ? draftOf(key) : '');
  useWritingHere(keepDraft ? conversationId : undefined);
  const [body, setBody] = useState(() => draftIn(conversationId) || (prefill?.text ?? ''));
  // A mail's words as written with fonts and colours (`styled`) – `null`: `body` alone.
  const htmlIn = (key: string) => (keepDraft && styled ? draftHtmlOf(key) : null);
  const [html, setHtml] = useState<string | null>(() =>
    draftIn(conversationId) ? htmlIn(conversationId) : null,
  );
  const [mention, setMention] = useState<{ query: string } | null>(null);
  // „Aa“: the format bar stands in the field.
  const [formatting, setFormatting] = useState(variant === 'page');
  // Where that bar stands: a row of the field's own, under the words and its buttons.
  const [barRow, setBarRow] = useState<HTMLElement | null>(null);
  // Where it stands else: the start of the tools' row (`RichField` `pickedTarget`).
  const [pickedRow, setPickedRow] = useState<HTMLElement | null>(null);
  // The emoji over the tools' row, which has their search then (the user, 2026-12-31).
  const [emojis, setEmojis] = useState(false);
  // Their rows are drawn: only then do they unfold, or the emoji came into a box already open.
  const [emojisShown, setEmojisShown] = useState(false);
  const showEmojis = useCallback(() => setEmojisShown(true), []);
  const [emojiTools, setEmojiTools] = useState<HTMLElement | null>(null);
  // A voice message: the mic records right in the field (`VoiceMemoBar`, as a comment's reply) –
  // the memo is the message. Sent, it goes up as a file, and the message goes once it is there.
  const [voice, setVoice] = useState(false);
  const [memo, setMemo] = useState<Recording | null>(null);
  const [memoRunning, setMemoRunning] = useState(false);
  // A photo or a video message (the camera, the screen or both): the recorder stands in the page's head or
  // under the field, which stays as it was. Only its discard or the menu's entry close it.
  // Opened by „+“, on a phone from the camera in the bar (`BarFiles`): the files' own.
  const filming = !!attach?.filming;
  // What it was opened for, kept while it goes down again; opened anew, it is another one.
  const [film, setFilm] = useState<{ source: VideoSource; open: boolean; round: number }>({
    source: 'camera',
    open: false,
    round: 0,
  });
  if (film.open !== filming)
    setFilm({
      source: attach?.filming ?? film.source,
      open: filming,
      round: film.round + (filming ? 1 : 0),
    });
  const endFilming = attach?.setFilming;
  // The field gone (another tab of the page): the recorder went with it.
  useEffect(() => () => endFilming?.(null), [endFilming]);
  // A take runs or stands there: closing the recorder deletes it.
  const [filmed, setFilmed] = useState(false);
  // One stands there finished, to be cut.
  const [cutting, setCutting] = useState(false);
  // In the page's head, over the conversation, where there is one that can (the user, 2026-12-29).
  const hasStage = useHasHeadStage();
  const onStage = filmsInHead && hasStage;
  const closeVoice = () => {
    setVoice(false);
    setMemo(null);
    setMemoRunning(false);
  };
  // Another conversation: its draft, and the caret in the field.
  const [shown, setShown] = useState(conversationId);
  // What the field shows that is kept: taken in, or taken by the server – typed on since, not yet.
  const [saved, setSaved] = useState(body);
  if (shown !== conversationId) {
    setShown(conversationId);
    setBody(draftIn(conversationId));
    setHtml(htmlIn(conversationId));
    setSaved(draftIn(conversationId));
    setMention(null);
    setEmojis(false);
    closeVoice();
  }
  // Written on another device or tab, or by an agent (the list came down): in the field – unless
  // one typed on and that is not on the server yet (it would be gone).
  const kept = useDrafts()[conversationId];
  const stored = keepDraft ? (kept?.text ?? '') : '';
  if (keepDraft && kept?.synced && kept.text === body && saved !== body) setSaved(body);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    if (body === saved || !body.trim()) {
      setBody(stored);
      setHtml(styled ? (kept?.html ?? null) : null);
      setSaved(stored);
    }
  }
  useEffect(() => {
    // Come late, while something is being named elsewhere: what is typed belongs there.
    if (document.activeElement?.closest('[data-naming]')) return;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (focusOnOpen === 'asked' || (focusOnOpen && !touch)) focusField();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on another conversation only
  }, [conversationId, focusOnOpen]);
  // A picked example lies in the field at once: taken while rendering, not an effect later.
  const [taken, setTaken] = useState(prefill);
  if (prefill !== taken) {
    setTaken(prefill);
    if (prefill) {
      setBody(prefill.text);
      setHtml(null);
    }
  }
  useEffect(() => {
    if (prefill) focusField();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on another example only
  }, [prefill]);
  // Not while a voice memo stands in the field's place: a key would type into the hidden words.
  useTypeInto(elementRef, typeInto && !voice);
  const [canFilm] = useState(canRecord);
  const formRef = useRef<HTMLFormElement>(null);
  const atField = useToolsOnFocus(formRef);
  const toolsFade = useFade();
  // They go with the tools – not as one only scrolls: the page would jump under the finger.
  if (emojis && (!atField.focused || voice || filming)) setEmojis(false);
  // Their button shows now: what it opens is fetched before one gets there, if it was not ahead.
  useEffect(() => {
    if (atField.focused) loadEmoji();
  }, [atField.focused]);
  const closeEmojis = () => {
    setEmojis(false);
    focusField();
  };
  // A page's field (a mail's reply): as high as whole rows of the page's grid, whatever font and
  // size its words are in – the field takes the rest to the next row (the user, 2026-12-21: „das
  // feld soll von der größe immer an zeilen ausgerichtet sein“). Measured without that first:
  // anew as the words change (they may take less room) and as it grows.
  // Every other field, too: one to four rows.
  const boxRef = useRef<HTMLDivElement>(null);
  const fitBox = (form: HTMLElement) => {
    const box = boxRef.current;
    if (!box) return;
    const { gap, line } = rowSizes();
    // Held as high as it is while measured, or the conversation over it would be scrolled.
    form.style.height = `${form.getBoundingClientRect().height}px`;
    box.style.minHeight = '';
    const rows = Math.ceil((box.getBoundingClientRect().height + gap) / line - 0.01);
    box.style.minHeight = `${rows * line - gap}px`;
    form.style.height = '';
  };
  const fitRows = useEffectEvent(() => {
    const form = formRef.current;
    if (!form) return;
    if (variant !== 'page') return fitBox(form);
    const { line: row } = rowSizes();
    form.style.minHeight = '';
    const held = form.getBoundingClientRect().height;
    form.style.minHeight = `${Math.ceil(held / row - 0.01) * row}px`;
  });
  // The words are watched themselves: emptied (sent), they shrink within a field held at its rows.
  const watchRef = useRef<{ observer: ResizeObserver; words: Element | null } | null>(null);
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const observer = new ResizeObserver(() => fitRows());
    observer.observe(form);
    watchRef.current = { observer, words: null };
    return () => observer.disconnect();
  }, [variant]);
  useLayoutEffect(() => {
    const watch = watchRef.current;
    const words = elementRef.current;
    if (watch && variant !== 'page' && watch.words !== words) {
      if (watch.words) watch.observer.unobserve(watch.words);
      if (words) watch.observer.observe(words);
      watch.words = words;
    }
    fitRows();
  });
  // Files dropped on the field: from the computer up and on it, from Cloud pointed to.
  const drop = useFileDrop(attach, focusField);
  // Where the caret goes once a change of the text is on screen – before the next key.
  const caretAfter = useRef<number | null>(null);
  useLayoutEffect(() => {
    const field = fieldRef.current;
    const at = caretAfter.current;
    if (!field || at === null) return;
    caretAfter.current = null;
    field.focus();
    field.setSelectionRange(at, at);
  }, [body]);

  const fold = searchFold(mention?.query ?? '');
  const fits = (name: string) =>
    searchFold(name)
      .split(/\s+/)
      .some((part) => part.startsWith(fold));
  const agentsFitting = (here: boolean): Named[] =>
    agents
      .filter((agent) => !!agent.here === here && (fits(agent.name) || fits(t('Agent'))))
      .map((agent) => ({ kind: 'agent' as const, ...agent }));
  // The agents (those in the conversation first), a line, then the people.
  const agentRows: Named[] = mention
    ? [...agentsFitting(true), ...agentsFitting(false)].slice(0, SUGGESTIONS)
    : [];
  const personRows: Named[] = mention
    ? [
        ...(everyone && fits(EVERYONE_TAG) ? [{ kind: 'everyone' as const }] : []),
        ...people
          .filter((person) => fits(person.name))
          .map((person) => ({ kind: 'person' as const, person })),
      ].slice(0, SUGGESTIONS)
    : [];
  const suggestions = [...agentRows, ...personRows];
  const nameOf = (named: Named) =>
    named.kind === 'person'
      ? named.person.name
      : named.kind === 'everyone'
        ? EVERYONE_TAG
        : named.name;
  const keyOf = (named: Named) =>
    named.kind === 'person'
      ? named.person.id
      : named.kind === 'everyone'
        ? named.kind
        : `agent:${named.id}`;

  const change = (text: string, written: string | null = null) => {
    setBody(text);
    const kept = styled && text ? written : null;
    setHtml(kept);
    if (keepDraft) setDraft(conversationId, text, target, kept);
  };
  const pick = (named: Named) => {
    setMention(null);
    richRef.current?.replaceMention(nameOf(named));
  };
  const files = attach?.ready ?? [];
  // Words or files – one still on its way up too: the message goes once it is there (`waiting`).
  const sendable = (!!markupTrim(body) || !!attach?.items.length) && !busy;
  // The memo going up, sent (or planned) once it is.
  const memoGoing = useRef<{ name: string; conversationId: string; at?: Date } | null>(null);
  // „Senden“ (or a time to send it) while a file is still going up: it goes as it stands once all
  // are there. Changed meanwhile – typed on, a file more or less, one refused –, it stays, and one
  // sends it anew. `memo`: a memo on its way beside it goes by itself.
  const [waiting, setWaiting] = useState<{
    conversationId: string;
    body: string;
    files: string;
    memo: string | undefined;
    at: Date | undefined;
  } | null>(null);
  const filesBut = (memo: string | undefined) =>
    (attach?.items ?? [])
      .map((one) => one.name)
      .filter((name) => name !== memo)
      .join('\n');
  if (
    waiting &&
    (waiting.conversationId !== conversationId ||
      waiting.body !== body ||
      waiting.files !== filesBut(waiting.memo) ||
      voice ||
      busy)
  )
    setWaiting(null);
  const canSend = voice ? !!memo && !memoRunning && !busy : sendable;
  const sendMemo = (at?: Date) => {
    if (!memo || !canSend || !attach) return;
    const file = recordingFile(memo.blob, 'audio');
    memoGoing.current = { name: file.name, conversationId, at };
    attach.add([file]);
    closeVoice();
    focusField();
  };
  // A video is the message where nothing else stands in the field: it goes at once, as a memo.
  // Beside words or files it is put on them, sent with them by „Senden“.
  const videoAlone = !markupTrim(body) && !attach?.items.length && !attach?.busy && !busy;
  const putVideo = (blob: Blob) => {
    if (!attach) return;
    const file = recordingFile(blob, 'video');
    if (videoAlone) memoGoing.current = { name: file.name, conversationId };
    attach.add([file]);
    attach.setFilming(null);
    focusField();
  };
  const closeFilm = filmed ? t('Videonachricht löschen') : t('Videoaufnahme schließen');
  // „Senden“ while it records: the take ends, and goes once it is there.
  const sendWhenFilmed = useRef(false);
  // The conversation the field stands for by now – an answer from the server may come after.
  const standsFor = useRef(conversationId);
  useLayoutEffect(() => {
    standsFor.current = conversationId;
  }, [conversationId]);
  const deliver = (
    go: (text: string, files: Attachment[], html?: string | null) => void | Promise<boolean>,
    at?: Date,
  ) => {
    const text = rich ? markupTrim(body) : body.trim();
    const written = styled ? html : null;
    if (voice) return sendMemo();
    if (!sendable) return;
    if (attach?.busy) {
      const memo = memoGoing.current?.name;
      return setWaiting({ conversationId, body, files: filesBut(memo), memo, at });
    }
    change('');
    setMention(null);
    attach?.clear();
    void go(text, files, written)?.then((sent) => {
      if (sent) return;
      // Another conversation picked meanwhile: the words wait in their own as its draft.
      if (standsFor.current === conversationId) {
        setBody((now) => now || text);
        setHtml((now) => now ?? written);
        attach?.restore(files);
      }
      if (keepDraft && !draftOf(conversationId)) setDraft(conversationId, text, target, written);
    });
  };
  const send = () => deliver(onSend);
  const plan = (at: Date) => {
    if (onSchedule) deliver((text, sent) => onSchedule(text, sent, at), at);
  };
  // Up: it goes alone – the words and other files stay in the field. Refused, its error stands
  // there; another conversation picked meanwhile, it waits in its own field as a file.
  const memoUp = useEffectEvent(() => {
    const going = memoGoing.current;
    if (!going || !attach || attach.busy) return;
    memoGoing.current = null;
    if (going.conversationId !== conversationId) return;
    // The newest of that name: one recorded the same minute may still wait in the field.
    const sent = attach.ready.findLast((one) => one.name === going.name);
    if (!sent) return;
    attach.take(sent.id);
    const done = going.at && onSchedule ? onSchedule('', [sent], going.at) : onSend('', [sent]);
    void done?.then((ok) => {
      if (!ok) attach.restore([sent]);
    });
  });
  useEffect(() => memoUp(), [attach?.busy, attach?.error]);
  const memoIn = !!waiting && !!attach?.items.some((one) => one.name === waiting.memo);
  const allUp = useEffectEvent(() => {
    // The memo is taken out first (`memoUp`), then the rest goes.
    if (!waiting || memoIn || attach?.busy) return;
    if (waiting.at) plan(waiting.at);
    else send();
  });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- once, as the last file is up
  useEffect(() => allUp(), [attach?.busy, memoIn]);
  // „Senden“ on the bar while it records: the memo ends, and goes once it is there.
  const sendWhenRecorded = useRef(false);
  const memoDone = useEffectEvent(() => {
    if (!sendWhenRecorded.current || !memo || memoRunning) return;
    sendWhenRecorded.current = false;
    send();
  });
  useEffect(() => memoDone(), [memo, memoRunning]);
  // „Später senden“: the menu on „Senden“, and the day and time typed in above the field.
  // Opened as a row's menu (`useRowMenu`): a right click, the menu key – and a long press, as
  // iOS fires no right click. With nothing to send nothing to plan: no menu, not the browser's.
  const laterMenu = useRowMenu();
  // Counted up each time it is chosen: the line starts anew.
  const [picking, setPicking] = useState<number | null>(null);
  const later = (at: Date) => {
    if (!onSchedule) return;
    setPicking(null);
    if (voice) return sendMemo(at);
    plan(at);
    focusField();
  };
  const atSign = () => richRef.current?.insertMentionSign();

  const putEmoji = (emoji: string) => {
    if (rich) return richRef.current?.insert(emoji);
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart;
    change(body.slice(0, caret) + emoji + body.slice(field.selectionEnd));
    caretAfter.current = caret + emoji.length;
  };

  // At the field, outside it: „+“ and the mic or „Senden“ for good, over it the format bar and the emoji
  // only while one is in the field (`useToolsOnFocus`; the user, 2026-12-24). Not while a memo or a
  // video is taken: those keep their own buttons.
  const recording = voice || filming;
  const canMemo = !!attach?.enabled && canFilm;
  const touch = useMediaQuery('(pointer: coarse)');
  // One button beside the field (the user, 2026-12-25): the mic, and once one writes „Senden“ in its
  // place – with the first letter or file, on a touch screen too: a tap into the empty field
  // leaves the mic (the user, 2026-12-27).
  const writing = !!markupTrim(body) || (attach?.items.length ?? 0) > 0;
  const micShown = canMemo && !recording && !writing;
  // A memo only once it is there: as the microphone starts there is nothing to send yet.
  const sendShown = !micShown && !filming && (!voice || (!!memo && !memoRunning));
  // Over a phone's bar it looks as the search does there (the user, 2026-12-25): the bar's ground
  // under the field, round – from two rows on with the corners it has with one –, and its button
  // beside it, not in it: a circle of its own, as high as one row.
  const phone = useMediaQuery(NARROW_QUERY);
  const pill = phone && variant === 'float';
  const circle =
    pill && cn('rounded-full border-0', groundClass, 'bg-primary text-primary-foreground');
  // The row holds the tools and the format bar side by side.
  const [roomy, setRoomy] = useState(false);
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    // 36px a button (shadcn's 28 and the group's gap): the format bar's twelve and three lines, the
    // emoji beside it.
    const both = 14 * 36;
    const measure = () => setRoomy((boxRef.current?.offsetWidth ?? 0) >= both);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(form);
    return () => watch.disconnect();
  }, []);
  // With a mouse, where there is room, the format bar stands in the tools' row as they do (the user,
  // 2026-12-25); elsewhere it comes there with words picked, or under the words („Formatieren“).
  const formatStands = rich && !touch && roomy;
  const formatUnder = formatting && !formatStands;
  // Picked in the menu: the page under it takes the focus only once it is closed.
  const afterMenu = (run: () => void) =>
    void requestAnimationFrame(() => requestAnimationFrame(run));
  const canMention = agents.length > 0 || people.length > 0;
  // Files are put on by the clip in the head (`headTools`), in the field or the bar on a phone, else in „+“.
  const putFiles = attach?.enabled ? attach.add : headTools ? undefined : onFiles;
  const tools: MenuAction[] = [
    ...(putFiles
      ? [
          {
            label: t('Datei anhängen'),
            icon: <PaperclipIcon />,
            onSelect: () => pickerRef.current?.click(),
          },
        ]
      : []),
    ...(canMemo
      ? [
          {
            label: filming ? closeFilm : t('Foto oder Video aufnehmen'),
            icon: <CameraIcon />,
            onSelect: () => attach.setFilming(filming ? null : 'camera'),
          },
        ]
      : []),
    ...(canMention
      ? [{ label: t('Jemanden erwähnen'), icon: <AtIcon />, onSelect: () => afterMenu(atSign) }]
      : []),
    ...(rich && !formatStands
      ? [
          {
            label: formatting ? t('Formatierung ausblenden') : t('Formatieren'),
            icon: <TextTIcon />,
            onSelect: () => {
              setFormatting((on) => !on);
              afterMenu(focusField);
            },
          },
        ]
      : []),
  ];

  const open = suggestions.length > 0;
  // The page's keys are not meant while one writes – ⌘F (the search) is.
  const pageKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (!(isModKey(event) && 'fk'.includes(event.key.toLowerCase()))) event.stopPropagation();
  };
  /** The field's own keys: Esc, ↑ to change one's last, Enter to send (the @ list's: its own). */
  const fieldKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && emojis) {
      event.preventDefault();
      setEmojis(false);
      return;
    }
    if (event.key === 'Escape' && onEscape) {
      event.preventDefault();
      onEscape();
      return;
    }
    if (event.key === 'ArrowUp' && !body && onEditLast) {
      event.preventDefault();
      onEditLast();
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (sendKey === 'mod-enter' && !isModEnter(event)) return;
    // In a list Enter makes a new point (on an empty one: the list ends) – as on a sticker; ⌘↵
    // sends from there too.
    if (rich && !isModEnter(event) && richRef.current?.inList()) return;
    event.preventDefault();
    send();
  };
  const paste = (event: ClipboardEvent<HTMLElement>) => {
    if (attach) return attach.onPaste(event);
    const files = [...event.clipboardData.files];
    if (!onFiles || files.length === 0) return;
    event.preventDefault();
    onFiles(files);
  };
  /** Its clip where it stands in a column's head (`headTools`). */
  const headButtons = onFiles && !voice && (
    <FileTrigger multiple onFiles={onFiles}>
      <Button
        aria-label={t('Datei anhängen')}
        size="icon"
        onPointerDown={(event) => event.preventDefault()}
        variant="outline"
        title={t('Datei anhängen')}
      >
        <PaperclipIcon />
      </Button>
    </FileTrigger>
  );
  // On a phone it stands in the field for good, at its last row's end (the user, 2026-12-28) – with
  // a bar for the page's actions in that one, beside the camera (`filesInBar`; the same day).
  const inBar = useBarActions() !== null;
  const clip = phone && !(filesInBar && inBar) && putFiles && !voice && (
    <div className="flex h-[calc(var(--row-height)-2px)] shrink-0 items-center self-end pr-1">
      <FileTrigger multiple onFiles={putFiles}>
        <Button
          aria-label={t('Datei anhängen')}
          size="icon-sm"
          onPointerDown={(event) => event.preventDefault()}
          variant="ghost"
          title={t('Dateien anhängen – oder direkt ins Textfeld einfügen')}
        >
          <PaperclipIcon />
        </Button>
      </FileTrigger>
    </div>
  );
  // Pictures and videos show in the tools' row, other files as chips under the words.
  const pictures = !headTools && !!attach && attach.items.some(hasPicture);
  const chips =
    !!attach && (!!attach.error || attach.items.some((one) => !pictures || !hasPicture(one)));
  const hasTools = Boolean(attach?.enabled || onFiles || rich || agents.length || people.length);
  // „+“ beside the field for good, at its left (the user, 2026-12-28). None on a phone, where the clip is
  // all one looks for: „@“ is typed there, the format bar comes with words picked.
  const more = !!putFiles || canMention || canMemo || (rich && !formatStands);
  const plus = more && !phone && !headTools && (
    // Its room kept while a memo is taken: the field's start stays where it is.
    <div className={cn('col-start-1 mr-2 flex shrink-0 self-end', voice && 'invisible')}>
      {putFiles && <FileTrigger ref={pickerRef} multiple onFiles={putFiles} />}
      <ActionMenu
        label={t('Hinzufügen')}
        actions={tools}
        triggerIcon={PlusIcon}
        triggerSize="icon"
        align="start"
        className="flex"
      />
    </div>
  );
  const besideFormat = (
    <>
      {/* A phone's keyboard has its own. */}
      {!voice && !filming && (
        <Button
          aria-label={t('Emoji')}
          title={t('Emoji')}
          aria-pressed={emojis}
          size="icon-sm"
          variant={emojis ? 'secondary' : 'ghost'}
          className="pointer-coarse:hidden"
          onPress={() => (emojis ? closeEmojis() : setEmojis(true))}
        >
          <SmileyIcon />
        </Button>
      )}
    </>
  );
  // A memo leaves none of them: no empty frame over it.
  const toolsShown = (atField.shown || recording || emojis) && !voice;
  const toolbar = !headTools && (
    <div
      className={cn(
        'col-start-2 flex min-w-0 shrink-0',
        // Their own ground: no message rolling on under them runs through the emoji and their search.
        emojis && 'bg-background',
        // On a phone, without the emoji, there may be none.
        !hasTools && !pictures && 'pointer-coarse:hidden',
        // Over a conversation's field, their room kept from the start: the messages stay where they
        // are as the tools come and go (the user, 2026-12-24). Elsewhere under the field, there
        // only while one is in it, so neither the field moves away under the finger nor words are
        // covered.
        // The emoji fold open away from the field: the tools stay where they are.
        variant === 'float'
          ? 'order-first flex-col'
          : cn('flex-col-reverse gap-1', !(atField.focused || recording || pictures) && 'hidden'),
      )}
    >
      {/* Three rows of the page's grid, the messages going up with them (the user, 2026-12-31). */}
      <Fold open={emojis} waits={!emojisShown} onClosed={() => setEmojisShown(false)}>
        <div
          role="group"
          aria-label={t('Emoji')}
          className={variant === 'float' ? 'h-27' : 'h-26'}
          // A press between them leaves the caret where it is – not one in a new one's name.
          onMouseDown={(event) => {
            if (!isTextTarget(event.target)) event.preventDefault();
          }}
        >
          <EmojiRows
            own={ownEmoji}
            tools={emojiTools}
            onShown={showEmojis}
            onPick={(emoji) => {
              setEmojis(false);
              // An own one is words here: a space ends it.
              putEmoji(ownEmojiName(emoji) ? `${emoji} ` : emoji);
            }}
            onClose={closeEmojis}
          />
        </div>
      </Fold>
      {/* A row high whichever stands in it: the tools make way for the format bar, whose buttons are
          lower, and the messages over it stay where they are. */}
      <div className="flex h-(--row-height) min-w-0 shrink-0 gap-1">
        {/* What goes along, there without the focus too; many scroll and leave the tools their room (5rem). */}
        {pictures && (
          <AttachmentPictures
            files={attach}
            className="max-w-[calc(100%-5rem)] shrink-0 overflow-x-auto"
          />
        )}
        <div
          inert={!toolsShown}
          style={toolsFade.style}
          className={cn(
            'group/tools flex min-w-0 flex-1 gap-1 starting:opacity-0',
            toolsFade.className,
            !toolsShown && 'opacity-0',
          )}
        >
          {/* No bar around them: plain ghost buttons on the page's ground (the user, 2026-12-24). The
            emoji at the row's start, before the format bar (the user, 2026-12-28). */}
          <Toolbar
            bare
            aria-label={t('Werkzeuge')}
            // Too narrow for both: they make way for the format bar while words are picked.
            className={cn(!roomy && 'group-has-data-[slot=format-bar]/tools:hidden')}
            // A press between the tools leaves the caret in the words.
            onMouseDown={(event) => event.preventDefault()}
          >
            {besideFormat}
          </Toolbar>
          {/* The format bar; narrower than it, it scrolls – a link's address does
          not, its focus ring would be cut. It takes the room, so the tools end where the field
          does (the user, 2026-12-26). */}
          <div
            ref={setPickedRow}
            className={cn(
              'flex min-w-0 flex-1 items-center has-[[role=toolbar]]:overflow-x-auto',
              emojis && 'hidden',
            )}
          />
          {/* The emoji open: their search in the format bar's place. */}
          {emojis && <div ref={setEmojiTools} className="flex min-w-0 flex-1 items-center gap-1" />}
        </div>
      </div>
    </div>
  );
  // The gap to the field is theirs: without any of them the field has the whole width.
  const sending = !headTools && (
    <div className="col-start-3 ml-2 flex shrink-0 items-end empty:hidden">
      {/* One button for both, so its icon changes in place. The memo's bar takes the focus and has
            its own „Löschen“ and „Senden“ while it records – a video's recorder always. */}
      {(micShown || sendShown) && (
        <span
          className={onSchedule ? cn('flex', ROW_MENU_CLASS) : 'flex'}
          {...(!onSchedule || micShown
            ? {}
            : canSend
              ? laterMenu.props
              : // Nothing to send later yet: no menu, the browser's neither.
                // eslint-disable-next-line no-restricted-syntax -- opens nothing
                { onContextMenu: (event: MouseEvent) => event.preventDefault() })}
        >
          {/* Never disabled: shadcn's group dims itself for any disabled part in it. An
            empty field sends nothing (`deliver`). */}
          <Button
            type={micShown ? 'button' : 'submit'}
            aria-label={micShown ? t('Sprachnachricht aufnehmen') : waiting ? WAITS : t('Senden')}
            title={
              micShown
                ? t('Sprachnachricht aufnehmen')
                : waiting
                  ? WAITS
                  : (sendKey === 'mod-enter'
                      ? t('Senden ({{value}})', {
                          value: isApplePlatform() ? '⌘↵' : t('Strg+Enter'),
                        })
                      : t('Senden (Enter)')) +
                    (onSchedule ? t('\nRechtsklick oder lange drücken: Später senden') : '')
            }
            size="icon"
            onPointerDown={micShown ? (event) => event.preventDefault() : undefined}
            onPress={micShown ? () => setVoice(true) : undefined}
            className={cn(circle)}
          >
            <IconSwitch at={micShown ? 'mic' : waiting ? 'waits' : 'send'}>
              {micShown ? (
                <MicrophoneIcon />
              ) : waiting ? (
                <HourglassMediumIcon />
              ) : (
                <PaperPlaneTiltIcon />
              )}
            </IconSwitch>
          </Button>
        </span>
      )}
    </div>
  );
  const recorder = attach && (
    <RecorderPanel
      key={film.round}
      initialSource={film.source}
      inHead={onStage}
      onChange={(take) => {
        setFilmed(!!take);
        setCutting(!!take);
        // Thrown away, or another conversation opened, before it was ready: it goes nowhere.
        if (take && filming && sendWhenFilmed.current) putVideo(take.blob);
      }}
      // A new take begins: only its own „Senden“ sends it.
      onRecordingChange={(running) => {
        if (!running) return;
        setFilmed(true);
        sendWhenFilmed.current = false;
      }}
      onDiscard={() => {
        attach.setFilming(null);
        focusField();
      }}
      onSend={
        videoAlone
          ? () => {
              sendWhenFilmed.current = true;
            }
          : undefined
      }
      editor={{
        doneLabel: videoAlone ? t('Senden') : t('Anhängen'),
        onDone: putVideo,
      }}
      onPhoto={(file) => {
        attach.add([file]);
        attach.setFilming(null);
        focusField();
      }}
    />
  );
  return (
    <>
      {picking !== null && (
        <MailTimeLine
          key={picking}
          label={t('Später senden')}
          action={t('Planen')}
          icon={ClockIcon}
          closeLabel={t('Nicht planen')}
          className="rounded-lg bg-background px-1"
          ready={canSend}
          onPick={later}
          onClose={() => {
            setPicking(null);
            focusField();
          }}
        />
      )}
      <form
        ref={formRef}
        aria-label={label}
        onSubmit={(event) => {
          event.preventDefault();
          send();
          // „Senden“ was pressed and goes, the mic in its place: one writes on in the field.
          if (atField.focused && !voice) focusField();
        }}
        {...drop.props}
        {...atField.props}
        className={cn(
          // The tools' row over the field's, 4px apart as rows are – as wide as the field, not as
          // the buttons beside it too: the tools end where the field does (the user, 2026-12-26).
          'relative gap-y-1',
          variant === 'page'
            ? 'flex min-h-0 flex-1 flex-col'
            : 'grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] content-start items-end',
        )}
      >
        <div className={variant === 'page' ? 'flex min-h-0 min-w-0 flex-1 items-end' : 'contents'}>
          {plus}
          <div
            ref={boxRef}
            className={cn(
              'col-start-2 flex min-w-0 flex-1',
              // Its own ground: no message rolling on under it runs through the words.
              variant === 'page'
                ? 'self-stretch'
                : pill
                  ? cn('rounded-[calc(var(--row-height)/2)]', groundClass)
                  : 'rounded-lg bg-background',
            )}
          >
            {/* shadcn's input group as it ships, one look wherever the field stands: its textarea
            (growing with the words), under it what belongs to them – who answers, files, the format
            bar. */}
            <InputGroup
              // Files held over it: where they go – its focus look (upstream's).
              className={cn(
                variant !== 'page' && 'h-auto flex-col',
                // No line, the caret in it neither, as the search; its pixel stays as room.
                pill && cn(FIELD_BARE, 'p-px pl-2'),
                // A column's whole: no frame of its own, the words over all of it (the user,
                // 2026-12-20).
                variant === 'page' && cn(FIELD_BARE, 'h-auto min-h-0 flex-1 flex-col rounded-none'),
                drop.over && 'border-ring ring-3 ring-ring/50',
              )}
            >
              <div className="flex w-full min-w-0 flex-1">
                <div className="flex min-w-0 flex-1 flex-col">
                  {voice && (
                    // In the words' place, a row high as they are: the chat stays where it is as one
                    // records (the user, 2026-12-24).
                    <div className="grid min-h-[calc(var(--row-height)-2px)] items-center px-2.5">
                      <VoiceMemoBar
                        onChange={setMemo}
                        onRecordingChange={setMemoRunning}
                        onDiscard={() => {
                          closeVoice();
                          focusField();
                        }}
                        onSend={send}
                        onSendNow={() => {
                          sendWhenRecorded.current = true;
                        }}
                      />
                    </div>
                  )}
                  {/* Kept, not shown, while the memo stands in its place: the words come back after. */}
                  <div
                    className={voice ? 'hidden' : 'contents'}
                    // The rest of the last row, under the words: a press there is one in the field.
                    onMouseDown={(event) => {
                      const words = elementRef.current;
                      if (pill && touch && words && tapOverKeyboard(event, words)) return;
                      if (variant === 'page' || !(event.target instanceof Element)) return;
                      if (words?.contains(event.target) || !event.target.contains(words)) return;
                      event.preventDefault();
                      focusField();
                    }}
                  >
                    <Autocomplete>
                      {/* The people and agents to name: React Aria's ListBox in the Autocomplete
                    around the field – ↑ ↓ move the pick (the focus stays in the field), ↵ or ⇥
                    takes it, the first until then; anew with each letter typed. */}
                      {/* shadcn's popover over the field, as a combobox's (the focus stays in the field). */}
                      <Popover triggerRef={formRef} isOpen={open} isNonModal placement="top start">
                        <ListBox
                          key={mention?.query}
                          ref={listRef}
                          aria-label={t('Personen und Agenten')}
                          autoFocus="first"
                          shouldFocusWrap
                          onAction={(key) => {
                            const named = suggestions.find((one) => keyOf(one) === key);
                            if (named) pick(named);
                          }}
                          className="max-h-[min(28rem,60vh)] overflow-y-auto"
                        >
                          {suggestions.map((named, index) => (
                            <Fragment key={keyOf(named)}>
                              {/* The line between the agents and the people. */}
                              {index === agentRows.length && index > 0 && <ListBoxSeparator />}
                              <ListBoxItem id={keyOf(named)} textValue={nameOf(named)}>
                                {named.kind === 'person' ? (
                                  <UserAvatar author={named.person} size="sm" />
                                ) : named.kind === 'everyone' ? (
                                  <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
                                    <AvatarFallback>
                                      <UsersIcon />
                                    </AvatarFallback>
                                  </Avatar>
                                ) : (
                                  <AgentAvatar id={named.id} />
                                )}
                                <span className="truncate">{nameOf(named)}</span>
                                {named.kind === 'everyone' && (
                                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                    {t('Alle hier')}
                                  </span>
                                )}
                                {named.kind === 'agent' && named.name !== t('Agent') && (
                                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                    {t('Agent')}
                                  </span>
                                )}
                              </ListBoxItem>
                            </Fragment>
                          ))}
                        </ListBox>
                      </Popover>
                      <AutocompleteEditor
                        open={open}
                        list={listRef}
                        onEscape={() => setMention(null)}
                      >
                        {(suggest) =>
                          rich ? (
                            <RichField
                              ref={richRef}
                              fieldRef={richElementRef}
                              label={t('Nachricht')}
                              placeholder={placeholder}
                              value={body}
                              html={html}
                              styled={styled}
                              onChange={(text, written) => {
                                change(text, written);
                                if (text.trim()) onTyping?.();
                              }}
                              onMention={(query) => setMention(query === null ? null : { query })}
                              combobox={{
                                ref: suggest.ref,
                                expanded: suggest.aria['aria-expanded'],
                                controls: suggest.aria['aria-controls'],
                                activeDescendant: suggest.aria['aria-activedescendant'],
                              }}
                              maxLength={maxLength}
                              maxHeight={maxHeight}
                              pickedTarget={pickedRow}
                              pickedStands={formatStands && !voice}
                              barOpen={formatUnder || variant === 'page'}
                              barTarget={formatBar ?? barRow}
                              fill={variant === 'page'}
                              // A page's field starts three rows high (3 × 36px, the page's row grid) –
                              // room to write before it grows (the user, 2026-12-21).
                              className={variant === 'page' ? 'min-h-27' : ONE_ROW}
                              onKeyDownCapture={(event) => {
                                suggest.onKeyDownCapture(event);
                                if (event.isPropagationStopped()) return;
                                fieldKeys(event);
                                // Taken here: not the editor's too.
                                if (event.defaultPrevented) event.stopPropagation();
                              }}
                              onKeyDown={pageKeys}
                              onPasteCapture={paste}
                              // The list's own moves of the focus (React Aria's virtual focus) keep it open.
                              onBlur={(event) => event.nativeEvent.isTrusted && setMention(null)}
                            />
                          ) : (
                            <InputGroupTextarea
                              rows={1}
                              className={ONE_ROW}
                              style={{
                                maxHeight: `calc(${FOUR_ROWS} - 1lh + var(--row-height) - 2px)`,
                              }}
                              ref={fieldRef}
                              aria-label={t('Nachricht')}
                              placeholder={placeholder}
                              maxLength={maxLength}
                              value={body}
                              onChange={(event) => {
                                change(event.target.value);
                                if (event.target.value.trim()) onTyping?.();
                              }}
                              onPaste={paste}
                              onKeyDown={(event) => {
                                pageKeys(event);
                                fieldKeys(event);
                              }}
                            />
                          )
                        }
                      </AutocompleteEditor>
                    </Autocomplete>
                  </div>
                </div>
                {clip}
              </div>
              {(signature || signatureChoice) && body.trim() && (
                // Empty (no signature to choose or show): not there – its room pushed the field down
                // as one began to type (the user, 2026-12-21).
                <InputGroupAddon align="block-end" className="flex-col items-start empty:hidden">
                  {signatureChoice}
                  {signature && (
                    <InputGroupText aria-label={t('Signatur')} className="whitespace-pre-wrap">
                      {signature}
                    </InputGroupText>
                  )}
                </InputGroupAddon>
              )}
              {chips && (
                <InputGroupAddon align="block-end">
                  <AttachmentChips files={attach} pictures={!pictures} />
                </InputGroupAddon>
              )}
              {/* The format bar, its line over it, as wide as the field. */}
              {formatUnder && rich && !voice && !formatBar && (
                <InputGroupAddon align="block-end" className="border-t" ref={setBarRow} />
              )}
              {!headTools && leading && (
                <InputGroupAddon align="block-end">{leading}</InputGroupAddon>
              )}
              {headTools &&
                createPortal(
                  <>
                    {headButtons}
                    {headToolsAfter}
                  </>,
                  headTools,
                )}
              {laterMenu.at && (
                <ActionContextMenu
                  label={t('Später senden')}
                  at={laterMenu.at}
                  onClose={laterMenu.close}
                  actions={[
                    ...laterChoices().map(({ label, at }) => ({
                      label,
                      icon: <ClockIcon />,
                      onSelect: () => later(at),
                    })),
                    {
                      label: t('Zeit wählen …'),
                      icon: <CalendarBlankIcon />,
                      divider: true,
                      onSelect: () => setPicking((times) => (times ?? 0) + 1),
                    },
                  ]}
                />
              )}
            </InputGroup>
          </div>
          {sending}
        </div>
        {toolbar}
      </form>
      {recorder && onStage && (
        <OnHeadStage size={filming ? (cutting ? 'tall' : 'open') : null}>{recorder}</OnHeadStage>
      )}
      {recorder && !onStage && (
        // Under the field, up from the window's foot, the field and the conversation going up with it –
        // as a phone's camera (the user, 2026-12-29). Open until its own ✕ or the menu's: nothing
        // beside it closes it (a press there would lose a take).
        <Fold rises open={filming}>
          {/* Its own ground: no message rolling on under it shows beside the picture. */}
          <div inert={!filming} className="bg-background">
            {recorder}
          </div>
        </Fold>
      )}
    </>
  );
}
