import {
  Fragment,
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
  canRecord,
  RecorderPanel,
  useFileDrop,
  VoiceMemoBar,
  type Attachments,
  type Recording,
} from '@/features/attachments';
import { AgentAvatar } from '@/features/cloud';
import { suggestVideoCuts } from '@/lib/api';
import { isModEnter, isModKey } from '@/lib/keyboard';
import { useTypeInto } from '@/lib/useTypeInto';
import { isApplePlatform } from '@/lib/platform';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useFocusLoop } from '@/hooks/use-focus-loop';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useToolsOnFocus } from '@/hooks/use-tools-on-focus';
import { dayInput, fromInputs, laterChoices, timeInput } from '../lib/later';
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
import { mergeRefs } from 'react-aria/mergeRefs';
import { RichField } from './LazyRichField';
import { EmojiPopover } from './reactions/EmojiPopover';
import { rowSizes } from '@/lib/page-row';
import { NARROW_QUERY } from '@/lib/narrow-query';
import type { RichFieldHandle } from './RichField';
import { Button } from '@/components/ui/button';
import { Toolbar } from '@/components/ui/toolbar';
import { groundClass } from '@/components/ui/bottom-nav';
import { useFade } from '@/components/motion';
import { FOUR_ROWS, ONE_ROW } from '../lib/field';
import { FileTrigger } from '@/components/ui/file-trigger';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from '@/components/ui/input-group';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { DateFieldGroup, DateInput, TimeField } from '@/components/ui/date-field';
import { DatePicker, DatePickerButton, DatePickerContent } from '@/components/ui/date-picker';
import { dayValue, hhmm, timeValue } from '@/lib/date-values';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { UserAvatar } from '@/components/user-avatar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Spinner } from '@/components/ui/spinner';
import {
  PaperPlaneTiltIcon,
  AtIcon,
  CalendarBlankIcon,
  ClockIcon,
  MicrophoneIcon,
  PaperclipIcon,
  PlusIcon,
  SparkleIcon,
  SmileyIcon,
  SquareIcon,
  TextTIcon,
  UsersIcon,
  VideoCameraIcon,
  XIcon,
} from '@phosphor-icons/react';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
const SUGGESTIONS = 8;

/**
 * The end of a recording's file name by its type – the server (Bun) takes a file's type from it,
 * not from what the browser says: `.webm` would be a video.
 */
const RECORDING_ENDS: Record<string, string> = {
  'video/mp4': 'mp4',
  'audio/webm': 'weba',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
};

/**
 * A recording as the file put on the message: a (cut) video „Aufnahme 2026-11-24 21.05.mp4“, a
 * voice message „Sprachnachricht 2026-11-24 21.05.weba“.
 */
function recordingFile(blob: Blob, kind: 'video' | 'audio'): File {
  const type = blob.type.split(';')[0]?.trim() || `${kind}/webm`;
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`;
  const noun = kind === 'audio' ? 'Sprachnachricht' : 'Aufnahme';
  return new File([blob], `${noun} ${stamp}.${RECORDING_ENDS[type] ?? 'webm'}`, { type });
}

/** The `@…` being typed just before the caret, if any. */
function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|\s)@([\p{L}\p{N}.-]*)$/u.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]! };
}

/** One to call with @ – an agent (`id` null: the conversation's own, made when tagged). */
export interface TagAgent {
  id: string | null;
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
 * people to name and the agents to call – those in the conversation first – ↑ in an empty field
 * changes one's last message. Files, a recorded video, the AI writing: wherever they are given.
 */
export function Composer({
  conversationId,
  target,
  keepDraft = true,
  prefill,
  label = 'Nachricht schreiben',
  placeholder,
  people,
  agents = [],
  onSend,
  onSchedule,
  onTyping,
  onEditLast,
  onEscape,
  busy = false,
  working = false,
  onStop,
  focusOnOpen = true,
  maxHeight = FOUR_ROWS,
  maxLength = MAX_MESSAGE_LENGTH,
  sendKey = 'enter',
  assist,
  onFiles,
  attach,
  variant = 'float',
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
  onAsk,
  memoWithWords = false,
  leading,
}: {
  /** Drafts are kept per conversation. */
  conversationId: string;
  /** Where the draft goes (a conversation, a mail's answer) – kept for the account with it. */
  target?: DraftTarget;
  /** `false`: what is written is not kept (an agent asked beside a mail). */
  keepDraft?: boolean;
  /** A text to start from, put into the field each time it is another one (a picked example). */
  prefill?: { text: string; html?: string | null } | null;
  /** The form's name for screen readers (`Nachricht an den Agenten`). */
  label?: string;
  placeholder: string;
  /** Who can be named with @. */
  people: readonly AccountAuthor[];
  /** The agents one may call here with @. */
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
  /** An agent works: „Stoppen“ beside „Senden“ (`onStop`) – and one writes on all the same. */
  working?: boolean;
  onStop?: () => void;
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
  /**
   * The AI writes it (a mail's reply): from the words in the field – a few notes – or from
   * nothing; `put` types it into the field (⌘Z gives the notes back).
   */
  assist?: (notes: string, put: (text: string) => void) => Promise<void>;
  /** Files put on it (a mail's reply): the clip picks them, pasted ones come too. */
  onFiles?: (files: File[]) => void;
  /**
   * Files put on a message (a conversation's): pasted into the field or picked with the clip,
   * shown under the words and sent along – a message may be files alone.
   */
  attach?: Attachments;
  /**
   * `float` over the conversation (default); `flat` in the page's flow (a mail's reply under it):
   * its edge, no shadow; `inline` in a column that scrolls (`MailAside`); `top` at a page's top
   * beside its buttons (`Agenten`, „Neu“): as high as they are, dressed as every field there;
   * `page` the whole of a column (a mail's reply drafted beside it): no frame, the format bar
   * standing over the words.
   */
  variant?: 'float' | 'flat' | 'inline' | 'top' | 'page';
  /**
   * Where its clip and its AI stand instead of the row under the words – the head of the column
   * (a mail's draft beside it, whose „Senden“ is the page's): no row under the words then.
   */
  headTools?: HTMLElement | null;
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
  /**
   * ⌘↵ (and the spark beside „Senden“): sent as `onSend`, and the workspace's AI answers it in the
   * conversation – for everyone there. Enter sends alone.
   */
  onAsk?: (text: string, attachments: Attachment[]) => void | Promise<boolean>;
  /**
   * A voice message goes with the words and files in the field, as one (a to-do: its words in the
   * title, the memo on it) – not alone; ⌘↵ or the spark on a finished memo send it as `onAsk`.
   */
  memoWithWords?: boolean;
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
    draftIn(conversationId) ? htmlIn(conversationId) : (prefill?.html ?? null),
  );
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  // „Aa“: the format bar stands in the field.
  const [formatting, setFormatting] = useState(variant === 'page');
  // Where that bar stands: a row of the field's own, under the words and its buttons.
  const [barRow, setBarRow] = useState<HTMLElement | null>(null);
  // Where it stands else: the end of the tools' row (`RichField` `pickedTarget`).
  const [pickedRow, setPickedRow] = useState<HTMLElement | null>(null);
  // A voice message: the mic records right in the field (`VoiceMemoBar`, as a comment's reply) –
  // the memo is the message. Sent, it goes up as a file, and the message goes once it is there.
  const [voice, setVoice] = useState(false);
  const [memo, setMemo] = useState<Recording | null>(null);
  const [memoRunning, setMemoRunning] = useState(false);
  // A video message (the camera, the screen or both): the recorder floats over the field on its
  // own – the field stays as it was. Only its discard or the camera button close it (a press
  // beside it would lose a take). Out of the page's boxes: a widget or side panel doesn't cut it.
  const [filming, setFilming] = useState(false);
  // A take runs or stands there: closing the recorder deletes it.
  const [filmed, setFilmed] = useState(false);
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
    closeVoice();
    setFilming(false);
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
      setHtml(styled ? (prefill.html ?? null) : null);
    }
  }
  useEffect(() => {
    if (prefill) focusField();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on another example only
  }, [prefill]);
  // Not while a voice memo stands in the field's place: a key would type into the hidden words.
  useTypeInto(elementRef, typeInto && !voice);
  const [canFilm] = useState(canRecord);
  const filmRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const atField = useToolsOnFocus(formRef);
  const toolsFade = useFade();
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
    if (!form || typeof ResizeObserver === 'undefined') return;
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
  useFocusLoop(filmRef, filming);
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
      .some((part) => part.startsWith(fold)) || searchFold(name).startsWith(fold);
  const agentsFitting = (here: boolean): Named[] =>
    agents
      .filter((agent) => !!agent.here === here && (fits(agent.name) || fits('Agent')))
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
        : `agent:${named.id ?? ''}`;

  const change = (text: string, written: string | null = null) => {
    setBody(text);
    const kept = styled && text ? written : null;
    setHtml(kept);
    if (keepDraft) setDraft(conversationId, text, target, kept);
  };
  const look = () => {
    const field = fieldRef.current;
    if (!field) return;
    setMention(mentionAt(field.value, field.selectionStart));
  };
  const pick = (named: Named) => {
    if (rich) {
      setMention(null);
      richRef.current?.replaceMention(nameOf(named));
      return;
    }
    const field = fieldRef.current;
    if (!field || !mention) return;
    const caret = field.selectionStart;
    const name = nameOf(named);
    const text = `${body.slice(0, mention.start)}@${name} ${body.slice(caret)}`;
    change(text);
    setMention(null);
    caretAfter.current = mention.start + name.length + 2;
  };
  const files = attach?.ready ?? [];
  // Words or files – and nothing still on its way up.
  const sendable = (!!markupTrim(body) || files.length > 0) && !attach?.busy && !busy;
  // The memo going up, sent (or planned) once it is: how many files were up before it.
  const memoGoing = useRef<{
    name: string;
    conversationId: string;
    at?: Date;
    ask?: boolean;
  } | null>(null);
  const canSend = voice ? !!memo && !memoRunning && !busy : sendable;
  const sendMemo = (at?: Date, ask?: boolean) => {
    if (!memo || !canSend || !attach) return;
    const file = recordingFile(memo.blob, 'audio');
    memoGoing.current = { name: file.name, conversationId, at, ask };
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
    setFilming(false);
    focusField();
  };
  const closeFilm = filmed ? 'Videonachricht löschen' : 'Videoaufnahme schließen';
  // „Senden“ while it records: the take ends, and goes once it is there.
  const sendWhenFilmed = useRef(false);
  // The conversation the field stands for by now – an answer from the server may come after.
  const standsFor = useRef(conversationId);
  useLayoutEffect(() => {
    standsFor.current = conversationId;
  }, [conversationId]);
  const deliver = (
    go: (text: string, files: Attachment[], html?: string | null) => void | Promise<boolean>,
  ) => {
    const text = rich ? markupTrim(body) : body.trim();
    const written = styled ? html : null;
    if (voice) return sendMemo(undefined, go === onAsk);
    if (!sendable) return;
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
  // Up (or refused – its error stands at the field): sent with what else is on it.
  // Up: it goes alone – the words and other files stay in the field. Refused, its error stands
  // there; another conversation picked meanwhile, it waits in its own field as a file.
  const memoUp = useEffectEvent(() => {
    const going = memoGoing.current;
    if (!going || !attach || attach.busy) return;
    memoGoing.current = null;
    if (going.conversationId !== conversationId) return;
    // With the words and the other files, as one.
    if (memoWithWords && !going.at) return deliver(going.ask && onAsk ? onAsk : onSend);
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
  const [picking, setPicking] = useState<{ day: string; time: string } | null>(null);
  // „Now“ for the picked time, taken when the day or time is set – not read while drawing.
  const [pickedNow, setPickedNow] = useState(0);
  const pickTime = (next: { day: string; time: string }) => {
    setPicking(next);
    setPickedNow(Date.now());
  };
  const later = (at: Date) => {
    if (!onSchedule) return;
    setPicking(null);
    if (voice) return sendMemo(at);
    deliver((text, sent) => onSchedule(text, sent, at));
    focusField();
  };
  const pickedAt = picking ? fromInputs(picking.day, picking.time) : null;
  const pickedLate = !!pickedAt && pickedAt.getTime() > pickedNow;
  const atSign = () => {
    if (rich) return richRef.current?.insertMentionSign();
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart;
    const before = body.slice(0, caret);
    const insert = before && !/\s$/.test(before) ? ' @' : '@';
    const text = before + insert + body.slice(field.selectionEnd);
    change(text);
    const at = caret + insert.length;
    caretAfter.current = at;
    setMention({ start: at - 1, query: '' });
  };

  const putEmoji = (emoji: string) => {
    if (rich) return richRef.current?.insert(emoji);
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart;
    change(body.slice(0, caret) + emoji + body.slice(field.selectionEnd));
    caretAfter.current = caret + emoji.length;
  };

  // The AI writing: the field waits (what it writes takes its place), the spark turns.
  const [assisting, setAssisting] = useState(false);
  const write = async () => {
    if (!assist || assisting) return;
    setAssisting(true);
    try {
      await assist(body, (text) => {
        if (rich) return richRef.current?.replaceAll(text);
        // Typed in as if by hand, so ⌘Z gives the notes back (no toast for it).
        const field = fieldRef.current;
        if (field && typeof document.execCommand === 'function') {
          field.readOnly = false;
          field.focus();
          field.select();
          if (document.execCommand('insertText', false, text)) return;
        }
        change(text);
        caretAfter.current = text.length;
      });
    } finally {
      setAssisting(false);
    }
  };

  // The tools float at the field, outside it (the user, 2026-12-24): „+“ with what one puts into the
  // words, emoji, camera and the AI – only while one is in the field (`useToolsOnFocus`);
  // beside it stands the mic or „Senden“. Too narrow for them, they go into „+“ too. Not while a memo
  // or a video is taken: those keep their own buttons.
  const recording = voice || filming;
  const attachRef = useRef<HTMLInputElement>(null);
  const canMemo = !!attach?.enabled && canFilm;
  const [narrow, setNarrow] = useState(false);
  const touch = useMediaQuery('(pointer: coarse)');
  // One button beside the field (the user, 2026-12-25): the mic, and once one writes „Senden“ in its
  // place. On a touch screen that is with the tap into the field; with a mouse the caret stands
  // there from the start (`focusOnOpen`), so it is with the first letter or file.
  const writing =
    (touch && atField.focused) || !!markupTrim(body) || (attach?.items.length ?? 0) > 0;
  const micShown = canMemo && !recording && !writing;
  // Over a phone's bar it looks as the search does there (the user, 2026-12-25): the bar's ground
  // under the field and its button, round – from two rows on with the corners it has with one.
  const phone = useMediaQuery(NARROW_QUERY);
  const pill = phone && variant === 'float';
  const besideSize = pill ? 'icon-sm' : 'icon';
  // The row holds the tools and the format bar side by side.
  const [roomy, setRoomy] = useState(false);
  const beside = 1 + (canMemo ? 1 : 0) + (onAsk ? 1 : 0);
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    // 36px a button (shadcn's 28 and the group's gap), „+“ too.
    const room = (beside + 1) * 36;
    // The format bar: twelve buttons and three lines; „+“ and the emoji beside it.
    const both = (beside + 1 + 12) * 36;
    const measure = () => {
      setNarrow(beside > 1 && form.offsetWidth < room);
      setRoomy((boxRef.current?.offsetWidth ?? 0) >= both);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(form);
    return () => watch.disconnect();
  }, [beside]);
  const crowded = narrow && !recording;
  // With a mouse, where there is room, the format bar stands in the tools' row as they do (the user,
  // 2026-12-25); elsewhere it comes there with words picked, or under the words („Formatieren“).
  const formatStands = rich && !touch && roomy;
  const formatUnder = formatting && !formatStands;
  // Picked in the menu: the page under it takes the focus only once it is closed.
  const afterMenu = (run: () => void) =>
    void requestAnimationFrame(() => requestAnimationFrame(run));
  const tools: MenuAction[] = [
    ...(attach?.enabled
      ? [
          {
            label: attach.accept === 'pictures' ? 'Bilder anhängen' : 'Datei anhängen',
            icon: <PaperclipIcon />,
            onSelect: () => attachRef.current?.click(),
          },
        ]
      : []),
    ...(onFiles
      ? [
          {
            label: 'Datei anhängen',
            icon: <PaperclipIcon />,
            onSelect: () => pickerRef.current?.click(),
          },
        ]
      : []),
    ...(canMemo && crowded
      ? [
          {
            label: 'Videonachricht aufnehmen',
            icon: <VideoCameraIcon />,
            onSelect: () => setFilming(true),
          },
        ]
      : []),
    ...(assist
      ? [
          {
            label: body.trim() ? 'Aus den Stichworten schreiben' : 'Von der KI schreiben lassen',
            icon: <SparkleIcon />,
            disabled: assisting,
            onSelect: () => void write(),
          },
        ]
      : []),
    ...(agents.length > 0 || people.length > 0
      ? [{ label: 'Jemanden erwähnen', icon: <AtIcon />, onSelect: () => afterMenu(atSign) }]
      : []),
    ...(rich && !formatStands
      ? [
          {
            label: formatting ? 'Formatierung ausblenden' : 'Formatieren',
            icon: <TextTIcon />,
            onSelect: () => {
              setFormatting((on) => !on);
              afterMenu(focusField);
            },
          },
        ]
      : []),
    ...(onAsk && crowded
      ? [
          {
            label: 'Senden und die KI fragen',
            icon: <SparkleIcon />,
            disabled: !canSend,
            onSelect: () => {
              deliver(onAsk);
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
    // ⌘↵ asks the AI along – from a list too. A voice memo has no words to ask with: it just goes.
    if (onAsk && !voice && sendKey === 'enter' && isModEnter(event)) {
      event.preventDefault();
      deliver(onAsk);
      return;
    }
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
  /** Its clip and its AI where they stand in a column's head (`headTools`). */
  const headButtons = (
    <>
      {onFiles && !voice && (
        <FileTrigger ref={pickerRef} multiple onFiles={onFiles}>
          <Button
            aria-label="Datei anhängen"
            size="icon"
            onPointerDown={(event) => event.preventDefault()}
            variant="outline"
            title="Datei anhängen"
          >
            <PaperclipIcon />
          </Button>
        </FileTrigger>
      )}
      {assist &&
        !voice &&
        (assisting ? (
          <Spinner aria-label="Die KI schreibt" />
        ) : (
          <Button
            aria-label={
              body.trim() ? 'Aus den Stichworten schreiben' : 'Von der KI schreiben lassen'
            }
            size="icon"
            onPointerDown={(event) => event.preventDefault()}
            onPress={() => void write()}
            variant="outline"
            title={body.trim() ? 'Aus den Stichworten schreiben' : 'Von der KI schreiben lassen'}
          >
            <SparkleIcon />
          </Button>
        ))}
    </>
  );
  // Whether „+“ holds anything (`tools`).
  const hasTools = Boolean(
    attach?.enabled || onFiles || assist || rich || agents.length || people.length || onAsk,
  );
  const plus = hasTools && !voice && (
    <>
      {attach?.enabled && (
        <FileTrigger
          ref={attachRef}
          accept={
            attach.accept === 'pictures'
              ? ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
              : undefined
          }
          multiple
          onFiles={attach.add}
        />
      )}
      {onFiles && !headTools && <FileTrigger ref={pickerRef} multiple onFiles={onFiles} />}
      {/* A flex box: its button's own height, no line's under it. */}
      <ActionMenu
        label="Hinzufügen"
        actions={tools}
        triggerIcon={PlusIcon}
        triggerSize="icon-sm"
        align="start"
        className="flex"
      />
      {assisting && <Spinner aria-label="Die KI schreibt" />}
    </>
  );
  const askable = onAsk && !filming && (!voice || (memoWithWords && !memoRunning));
  const besidePlus = (
    <>
      {/* A phone's keyboard has its own. */}
      {!voice && !filming && !crowded && (
        <PopoverTrigger>
          <Button
            aria-label="Emoji"
            title="Emoji"
            size="icon-sm"
            variant="ghost"
            className="pointer-coarse:hidden"
          >
            <SmileyIcon />
          </Button>
          <EmojiPopover
            label="Emoji"
            own={ownEmoji}
            placement="top end"
            // An own one is words here: a space ends it.
            onPick={(emoji) => afterMenu(() => putEmoji(ownEmojiName(emoji) ? `${emoji} ` : emoji))}
          />
        </PopoverTrigger>
      )}
      {canMemo && !voice && !crowded && (
        <Button
          aria-label={filming ? closeFilm : 'Videonachricht aufnehmen'}
          size="icon-sm"
          onPointerDown={(event) => event.preventDefault()}
          onPress={() => {
            setFilming(!filming);
            if (filming) focusField();
          }}
          variant="ghost"
          title={filming ? closeFilm : 'Videonachricht aufnehmen: Kamera, Bildschirm oder beides'}
          aria-pressed={filming}
          className="aria-pressed:bg-muted aria-pressed:text-foreground"
        >
          <VideoCameraIcon />
        </Button>
      )}
      {askable && !crowded && (
        <Button
          aria-label="Senden und die KI fragen"
          title={`Senden und die KI fragen (${isApplePlatform() ? '⌘↵' : 'Strg+Enter'})`}
          size="icon-sm"
          onPointerDown={(event) => event.preventDefault()}
          onPress={() => {
            deliver(onAsk);
            focusField();
          }}
          variant="ghost"
        >
          <SparkleIcon />
        </Button>
      )}
    </>
  );
  // On a phone, without the emoji, there may be none.
  const anyTools = hasTools || canMemo;
  // While a memo or a video is taken, or the AI writes, wherever the focus is.
  const toolsKept = recording || assisting;
  // A memo leaves none of them but the AI: no empty frame over it.
  const toolsShown = (atField.shown || toolsKept) && (!voice || Boolean(askable));
  const toolbar = !headTools && (
    <div
      inert={!toolsShown}
      style={toolsFade.style}
      className={cn(
        // A row high whichever stands in it: the tools make way for the format bar, whose buttons are
        // lower, and the messages over it stay where they are.
        'group/tools col-start-1 flex h-(--row-height) min-w-0 shrink-0 gap-1 starting:opacity-0',
        toolsFade.className,
        !anyTools && 'pointer-coarse:hidden',
        // Over a conversation's field, their room kept from the start: the messages stay where they
        // are as the tools come and go (the user, 2026-12-24). Elsewhere under the field, there
        // only while one is in it, so neither the field moves away under the finger nor words are
        // covered.
        variant === 'float' ? 'order-first' : !(atField.focused || toolsKept) && 'hidden',
        !toolsShown && 'opacity-0',
      )}
    >
      {/* No bar around them: plain ghost buttons on the page's ground (the user, 2026-12-24). */}
      <Toolbar
        bare
        aria-label="Werkzeuge"
        // Too narrow for both: they make way for the format bar while words are picked.
        className={cn(!roomy && 'group-has-data-[slot=format-bar]/tools:hidden')}
        // A press between the tools leaves the caret in the words.
        onMouseDown={(event) => event.preventDefault()}
      >
        {plus}
        {besidePlus}
      </Toolbar>
      {/* The format bar at the row's end, where the field ends; narrower than it, it scrolls –
          a link's address does not, its focus ring would be cut. */}
      <div
        ref={setPickedRow}
        className="flex min-w-0 flex-1 items-center has-[[role=toolbar]]:overflow-x-auto"
      />
    </div>
  );
  // The gap to the field is theirs: without any of them the field has the whole width.
  const sending = !headTools && (
    <div
      className={cn(
        'col-start-2 flex shrink-0 items-end',
        // In the pill as the open place in the bar: round, 4px from its edge – a finger's room around.
        pill &&
          'gap-1 p-1 [&_[data-slot=button]]:relative [&_[data-slot=button]]:rounded-full [&_[data-slot=button]]:after:absolute [&_[data-slot=button]]:after:-inset-1.5',
      )}
    >
      {working && onStop && (
        <Button
          aria-label="Stoppen"
          size={besideSize}
          onPress={onStop}
          variant="outline"
          title="Stoppen"
          className={pill ? undefined : 'ml-2'}
        >
          <SquareIcon />
        </Button>
      )}
      <div className={cn('flex shrink-0 empty:hidden', !pill && 'ml-2')}>
        {/* Its bar takes the focus and has its own „Löschen“. */}
        {micShown && (
          <Button
            aria-label="Sprachnachricht aufnehmen"
            title="Sprachnachricht aufnehmen"
            size={besideSize}
            onPointerDown={(event) => event.preventDefault()}
            onPress={() => setVoice(true)}
            variant={pill ? 'ghost' : 'outline'}
          >
            <MicrophoneIcon />
          </Button>
        )}
        {/* While the memo records, its bar has its own – a video's recorder always. */}
        {!micShown && !(voice && memoRunning) && !filming && (
          <span
            className={onSchedule ? cn('flex', ROW_MENU_CLASS) : 'flex'}
            {...(!onSchedule
              ? {}
              : canSend
                ? laterMenu.props
                : { onContextMenu: (event: MouseEvent) => event.preventDefault() })}
          >
            {/* Never disabled: shadcn's group dims itself for any disabled part in it. An
            empty field sends nothing (`deliver`). */}
            <Button
              type="submit"
              aria-label="Senden"
              title={
                (sendKey === 'mod-enter'
                  ? `Senden (${isApplePlatform() ? '⌘↵' : 'Strg+Enter'})`
                  : 'Senden (Enter)') +
                (onSchedule ? '\nRechtsklick oder lange drücken: Später senden' : '')
              }
              size={besideSize}
            >
              <PaperPlaneTiltIcon />
            </Button>
          </span>
        )}
      </div>
    </div>
  );
  return (
    <>
      {picking && (
        <div
          role="group"
          aria-label="Später senden"
          className="flex flex-wrap items-center gap-2 rounded-lg bg-background px-1"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setPicking(null);
              focusField();
            }
            // Enter on ✕ or „Planen“ is that button's own press, not a second plan.
            if (event.target instanceof HTMLButtonElement) return;
            if (event.key === 'Enter' && pickedAt && pickedLate && canSend) {
              event.preventDefault();
              later(pickedAt);
            }
          }}
        >
          <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
          <DatePicker
            aria-label="Tag"
            autoFocus
            isRequired
            minValue={dayValue(dayInput(new Date()))}
            value={dayValue(picking.day)}
            onChange={(day) => pickTime({ ...picking, day: day ? day.toString() : '' })}
            className="w-40"
          >
            <DateFieldGroup>
              <DateInput />
              <DatePickerButton />
            </DateFieldGroup>
            <DatePickerContent />
          </DatePicker>
          <TimeField
            aria-label="Uhrzeit"
            isRequired
            hourCycle={24}
            value={timeValue(picking.time)}
            onChange={(time) => pickTime({ ...picking, time: time ? hhmm(time) : '' })}
            className="w-20"
          >
            <DateFieldGroup>
              <DateInput />
            </DateFieldGroup>
          </TimeField>
          <Button
            isDisabled={!pickedLate || !canSend}
            title={pickedAt && !pickedLate ? 'Dieser Zeitpunkt ist schon vorbei.' : undefined}
            onPress={() => pickedAt && later(pickedAt)}
          >
            Planen
          </Button>
          <Button
            aria-label="Nicht planen"
            size="icon-xs"
            variant="ghost"
            onPress={() => {
              setPicking(null);
              focusField();
            }}
            title="Nicht planen"
          >
            <XIcon />
          </Button>
        </div>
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
          // the buttons beside it too: the format bar ends where the field does (the user, 2026-12-25).
          'relative gap-y-1',
          variant === 'page'
            ? 'flex min-h-0 flex-1 flex-col'
            : 'grid shrink-0 grid-cols-[minmax(0,1fr)_auto] content-start items-end',
        )}
      >
        <div
          className={cn(
            variant === 'page'
              ? 'flex min-h-0 min-w-0 flex-1 items-end'
              : pill
                ? cn(
                    'col-span-2 flex min-w-0 items-end rounded-[calc(var(--row-height)/2)]',
                    groundClass,
                  )
                : 'contents',
          )}
        >
          <div
            ref={boxRef}
            className={cn(
              'col-start-1 flex min-w-0 flex-1',
              // Its own ground: neither the page's dots nor a message rolling on under it run
              // through the words.
              variant === 'page' ? 'self-stretch' : !pill && 'rounded-lg bg-background',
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
                pill && 'border-0 p-px pl-2 dark:bg-transparent',
                // A column's whole: no frame of its own, the words over all of it (the user,
                // 2026-12-20).
                variant === 'page' &&
                  'h-auto min-h-0 flex-1 flex-col rounded-none border-0 dark:bg-transparent',
                drop.over && 'border-ring ring-3 ring-ring/50',
              )}
            >
              {filming && attach && (
                // shadcn's popover at the field, open until its own ✕: nothing beside it
                // closes it (a press there would lose a take), the camera button stays usable.
                <Popover
                  triggerRef={formRef}
                  isOpen
                  isNonModal
                  shouldCloseOnInteractOutside={() => false}
                  aria-label="Videonachricht aufnehmen"
                  // Over the field – under it where the field stands at a page's top; turned where the
                  // other side has the room.
                  placement={variant === 'top' ? 'bottom end' : 'top end'}
                  // As wide as a video in a message: the camera's picture does not fill the page. Less
                  // room than that (a phone): all of the field's row, edge on edge with it.
                  containerPadding={0}
                  className="w-xl max-w-(--trigger-width)"
                >
                  <div ref={filmRef}>
                    <RecorderPanel
                      kind="video"
                      autoFocus
                      onChange={(take) => {
                        setFilmed(!!take);
                        if (take && sendWhenFilmed.current) putVideo(take.blob);
                      }}
                      // A new take begins: only its own „Senden“ sends it.
                      onRecordingChange={(running) => {
                        if (!running) return;
                        setFilmed(true);
                        sendWhenFilmed.current = false;
                      }}
                      onDiscard={() => {
                        setFilming(false);
                        focusField();
                      }}
                      onSend={
                        videoAlone
                          ? {
                              run: () => {
                                sendWhenFilmed.current = true;
                              },
                              ai: false,
                            }
                          : undefined
                      }
                      editor={{
                        doneLabel: videoAlone ? 'Senden' : 'Anhängen',
                        onDone: putVideo,
                        autoCut: attach.workspaceId
                          ? (speech, signal) =>
                              suggestVideoCuts(attach.workspaceId ?? '', speech, signal)
                          : undefined,
                      }}
                    />
                  </div>
                </Popover>
              )}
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
                        onSend={({ askAi }) =>
                          memoWithWords && askAi && onAsk ? deliver(onAsk) : send()
                        }
                        onSendNow={{
                          run: () => {
                            sendWhenRecorded.current = true;
                          },
                          ai: false,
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
                          aria-label="Personen und Agenten"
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
                                  <UserAvatar author={named.person} size="sm" nativeTitle={false} />
                                ) : named.kind === 'everyone' ? (
                                  <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
                                    <AvatarFallback>
                                      <UsersIcon />
                                    </AvatarFallback>
                                  </Avatar>
                                ) : named.id ? (
                                  <AgentAvatar id={named.id} />
                                ) : (
                                  <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
                                    <AvatarFallback>
                                      <SparkleIcon />
                                    </AvatarFallback>
                                  </Avatar>
                                )}
                                <span className="truncate">{nameOf(named)}</span>
                                {named.kind === 'everyone' && (
                                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                    Alle hier
                                  </span>
                                )}
                                {named.kind === 'agent' && named.name !== 'Agent' && (
                                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                    Agent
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
                              label="Nachricht"
                              placeholder={placeholder}
                              value={body}
                              html={html}
                              styled={styled}
                              onChange={(text, written) => {
                                change(text, written);
                                if (text.trim()) onTyping?.();
                              }}
                              onMention={(query) =>
                                setMention(query === null ? null : { start: -1, query })
                              }
                              combobox={{
                                ref: suggest.ref,
                                expanded: suggest.aria['aria-expanded'],
                                controls: suggest.aria['aria-controls'],
                                activeDescendant: suggest.aria['aria-activedescendant'],
                              }}
                              readOnly={assisting}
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
                              ref={mergeRefs<HTMLTextAreaElement>(fieldRef, suggest.ref)}
                              aria-label="Nachricht"
                              role="combobox"
                              {...suggest.aria}
                              placeholder={placeholder}
                              maxLength={maxLength}
                              readOnly={assisting}
                              aria-busy={assisting || undefined}
                              value={body}
                              onChange={(event) => {
                                change(event.target.value);
                                if (event.target.value.trim()) onTyping?.();
                                look();
                              }}
                              onSelect={look}
                              onBlur={(event) => event.nativeEvent.isTrusted && setMention(null)}
                              onPaste={paste}
                              onKeyDownCapture={suggest.onKeyDownCapture}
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
              </div>
              {(signature || signatureChoice) && body.trim() && (
                // Empty (no signature to choose or show): not there – its room pushed the field down
                // as one began to type (the user, 2026-12-21).
                <InputGroupAddon align="block-end" className="flex-col items-start empty:hidden">
                  {signatureChoice}
                  {signature && (
                    <InputGroupText aria-label="Signatur" className="whitespace-pre-wrap">
                      {signature}
                    </InputGroupText>
                  )}
                </InputGroupAddon>
              )}
              {attach && (attach.items.length > 0 || attach.error) && (
                <InputGroupAddon align="block-end">
                  <AttachmentChips files={attach} />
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
                  label="Später senden"
                  at={laterMenu.at}
                  onClose={laterMenu.close}
                  actions={[
                    ...laterChoices().map(({ label, at }) => ({
                      label,
                      icon: <ClockIcon />,
                      onSelect: () => later(at),
                    })),
                    {
                      label: 'Zeit wählen …',
                      icon: <CalendarBlankIcon />,
                      divider: true,
                      onSelect: () => {
                        const tomorrow = laterChoices()[1]!.at;
                        pickTime({ day: dayInput(tomorrow), time: timeInput(tomorrow) });
                      },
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
    </>
  );
}
