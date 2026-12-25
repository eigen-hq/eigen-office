import { $isListNode } from '@lexical/list';
import {
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  HEADING,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  LINK,
  ORDERED_LIST,
  QUOTE,
  STRIKETHROUGH,
  UNORDERED_LIST,
} from '@lexical/markdown';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { $findMatchingParent, mergeRegister } from '@lexical/utils';
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  BLUR_COMMAND,
  CLEAR_HISTORY_COMMAND,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  INSERT_PARAGRAPH_COMMAND,
  KEY_ENTER_COMMAND,
  PASTE_COMMAND,
  type Klass,
  type LexicalEditor,
  type LexicalNode,
} from 'lexical';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { mergeRefs } from 'react-aria/mergeRefs';
import { RichFormatToolbar } from '@/lib/rich-format';
import { Popover } from '@/components/ui/popover';
import { PageDots } from '@/components/page-dots';
import { isTextTarget } from '@/lib/dom';
import { cn } from '@/lib/utils';
import { createPortal } from 'react-dom';
import { InputGroupAddon } from '@/components/ui/input-group';
import { TEXTAREA_CONTROL } from '../lib/field';
import { MARKUP_LOOK } from '../lib/markup';
import { $getMarkup, $markupNodes, $setMarkup, RICH_MARKUP_NODES } from '../lib/rich-markup';
import { $getHtml, $setHtml, styledImport } from '../lib/rich-html';

/*
 * The field a chat message is typed in, as it will show (`MessageText`): bold, italic,
 * underlined, struck through, code, lists, a quote, two sizes of heading, links – by ⌘B/⌘I/⌘U,
 * by Markdown typed (`**…**`, `- `, `1. `, `> `, `# `), or by the format bar (`RichFormatToolbar`)
 * in the row of the field's tools – where there is none, over the field while words are selected.
 * What it holds is the message's text (`markup.ts`): what comes in is shown, what is typed goes
 * out as that text again.
 */

const THEME = {
  paragraph: 'm-0',
  heading: { h1: cn('m-0', MARKUP_LOOK.h1), h2: cn('m-0', MARKUP_LOOK.h2) },
  quote: cn('m-0', MARKUP_LOOK.quote),
  list: {
    ul: MARKUP_LOOK.ul,
    ol: MARKUP_LOOK.ol,
    listitem: 'm-0',
    nested: { listitem: 'list-none' },
  },
  link: MARKUP_LOOK.link,
  text: {
    bold: 'font-semibold',
    italic: 'italic',
    underline: 'underline',
    strikethrough: 'line-through',
    underlineStrikethrough: '[text-decoration:underline_line-through]',
    code: MARKUP_LOOK.code,
  },
};

/** What typed Markdown turns into at once – a heading only in the two sizes a message has. */
const TRANSFORMERS = [
  { ...HEADING, regExp: /^(#{1,2})\s/ },
  QUOTE,
  UNORDERED_LIST,
  ORDERED_LIST,
  INLINE_CODE,
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  STRIKETHROUGH,
  LINK,
];

/** The `@…` being typed just before the caret, as the plain field reads it. */
const MENTION = /(^|\s)@([\p{L}\p{N}.-]*)$/u;

const validUrl = (url: string) => /^https?:\/\/\S+$/i.test(url);

export interface RichFieldHandle {
  /** The caret into it – where it was, else at the end. */
  focus: () => void;
  /** The `@…` before the caret becomes `@name ` – `false`: the caret is elsewhere now. */
  replaceMention: (name: string) => boolean;
  /** An @ at the caret (a space before it after a word): naming someone starts. */
  insertMentionSign: () => void;
  /** Puts words at the caret (an emoji picked), the focus back in the field. */
  insert: (text: string) => void;
  /** All of it replaced – a step ⌘Z takes back (the AI's words for one's notes). */
  replaceAll: (text: string) => void;
  /** The caret in a list: Enter makes a new point there. */
  inList: () => boolean;
}

export function RichField({
  ref,
  fieldRef,
  value,
  html = null,
  styled = false,
  onChange,
  onMention,
  label,
  placeholder,
  readOnly = false,
  maxLength,
  maxHeight,
  pickedTarget = null,
  pickedStands = false,
  barOpen = false,
  barTarget = null,
  fill = false,
  className,
  combobox,
  onKeyDownCapture,
  onKeyDown,
  onPasteCapture,
  onBlur,
}: {
  ref?: Ref<RichFieldHandle>;
  /** The editable element itself (measured, typed into from outside). */
  fieldRef?: Ref<HTMLDivElement>;
  /** The message's text; a new one from outside (a draft, cleared on sending) is shown. */
  value: string;
  /** A mail's words with fonts, colours and places (`styled`): shown so in place of `value`. */
  html?: string | null;
  /**
   * A mail's field: fonts, sizes, colours, places in its bar – its words go out as `html` beside
   * the plain `text` (`MailSend.html`).
   */
  styled?: boolean;
  onChange: (text: string, html: string | null) => void;
  /** The `@…` typed before the caret, `null` once there is none. */
  onMention?: (query: string | null) => void;
  label: string;
  placeholder: string;
  readOnly?: boolean;
  maxLength?: number;
  /** Pixels, or lines (`2lh`). */
  maxHeight?: number | string;
  /**
   * Where the bar for words picked stands: the end of the row of the field's tools, so it covers
   * nothing (the user, 2026-12-25). Without one it floats over the field.
   */
  pickedTarget?: HTMLElement | null;
  /** It stands there as the tools do, not only while words are picked. */
  pickedStands?: boolean;
  /** The format bar stands in the field, under the text („Aa“) – else it comes with words picked. */
  barOpen?: boolean;
  /**
   * Where the open bar stands instead of under the words: a place of the page's (a mail's column,
   * its rows at the bottom, in line with its head; the user, 2026-12-20).
   */
  barTarget?: HTMLElement | null;
  /** The words over all the room it is given (a column's whole), not a few lines. */
  fill?: boolean;
  className?: string;
  /** The @ list it opens (`AutocompleteEditor`): its field is this one's editable element. */
  combobox?: {
    ref?: (element: HTMLElement | null) => void;
    expanded: boolean;
    controls?: string;
    activeDescendant?: string;
  };
  /** Keys before the editor sees them (send, the @ list) – only those typed in the text. */
  onKeyDownCapture?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  /** Before the editor: files pasted (handled: `preventDefault`). */
  onPasteCapture?: (event: ClipboardEvent<HTMLDivElement>) => void;
  onBlur?: (event: FocusEvent<HTMLDivElement>) => void;
}) {
  const editableRef = useMemo(
    () => mergeRefs<HTMLDivElement>(fieldRef, combobox?.ref),
    [fieldRef, combobox?.ref],
  );
  const [config] = useState(() => ({
    namespace: 'chat',
    theme: THEME,
    nodes: RICH_MARKUP_NODES as Klass<LexicalNode>[],
    // A mail's words as written: read with their fonts and colours (`styledImport`).
    ...(styled ? { html: { import: styledImport() } } : {}),
    editorState: (editor: LexicalEditor) =>
      styled && html ? $setHtml(editor, html) : $setMarkup(value),
    onError: (error: Error) => {
      throw error;
    },
  }));
  const typedIn = (event: { target: EventTarget; currentTarget: HTMLElement }) =>
    event.target instanceof HTMLElement && event.target.isContentEditable;
  return (
    <LexicalComposer initialConfig={config}>
      {/* The control of the input group around it: a textarea's room; the editable inside carries
          the slot for the group's focus ring. */}
      <div
        className={cn(
          'touch-field relative',
          TEXTAREA_CONTROL,
          fill && 'flex min-h-0 flex-col overflow-y-auto',
          className,
        )}
      >
        {/* A field filling its column (a mail's words): the page's dots behind them, the words
            over them (the user, 2026-12-20). */}
        {fill && <PageDots field className="absolute inset-0" />}
        <div
          className={cn('relative', fill && 'flex-1')}
          onKeyDownCapture={(event) => {
            if (typedIn(event)) onKeyDownCapture?.(event);
          }}
          onKeyDown={(event) => {
            if (typedIn(event)) onKeyDown?.(event);
          }}
          onPasteCapture={(event) => {
            onPasteCapture?.(event);
            // Files taken by the message: not the editor's as well.
            if (event.defaultPrevented) event.stopPropagation();
          }}
          onBlur={onBlur}
        >
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                ref={editableRef}
                // The control of the input group around it (`Composer`): its focus ring.
                data-slot="input-group-control"
                ariaLabel={label}
                role={combobox ? 'combobox' : 'textbox'}
                ariaMultiline
                ariaExpanded={combobox?.expanded}
                ariaControls={combobox?.controls}
                ariaActiveDescendant={combobox?.activeDescendant}
                ariaAutoComplete={combobox ? 'list' : undefined}
                aria-busy={readOnly || undefined}
                aria-placeholder={placeholder}
                spellCheck
                style={
                  maxHeight !== undefined && maxHeight !== Infinity ? { maxHeight } : undefined
                }
                className={cn(
                  'overflow-y-auto break-words whitespace-pre-wrap outline-none',
                  fill && 'min-h-full',
                )}
                placeholder={
                  <span className="pointer-events-none absolute top-0 right-0 left-0 truncate text-muted-foreground select-none">
                    {placeholder}
                  </span>
                }
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
        {!barOpen && <PickedBar target={pickedTarget} stands={pickedStands} styled={styled} />}
      </div>
      {/* The format bar open: the input group's addon under the words, parted by its line – as
          Gmail's and Outlook's (the user, 2026-12-20). */}
      {barOpen &&
        (barTarget ? (
          createPortal(<RichFormatToolbar chat={!styled} mail={styled} bare />, barTarget)
        ) : (
          <InputGroupAddon align="block-end" className="border-t">
            <RichFormatToolbar chat={!styled} mail={styled} bare />
          </InputGroupAddon>
        ))}
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin validateUrl={validUrl} />
      <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
      <Bridge
        handleRef={ref}
        value={value}
        html={styled ? html : null}
        styled={styled}
        onChange={onChange}
        onMention={onMention}
        readOnly={readOnly}
        maxLength={maxLength}
      />
    </LexicalComposer>
  );
}

/** Between the editor and its owner: the text both ways, the @ typed, the handle, the keys. */
function Bridge({
  handleRef,
  value,
  html,
  styled,
  onChange,
  onMention,
  readOnly,
  maxLength,
}: {
  handleRef: Ref<RichFieldHandle> | undefined;
  value: string;
  html: string | null;
  styled: boolean;
  onChange: (text: string, html: string | null) => void;
  onMention: ((query: string | null) => void) | undefined;
  readOnly: boolean;
  maxLength: number | undefined;
}) {
  const [editor] = useLexicalComposerContext();
  // The text last shown or sent out: a value from outside that differs is put in.
  const emitted = useRef(value);
  const emittedHtml = useRef(html);
  const latest = useRef({ onChange, onMention, maxLength });
  useEffect(() => {
    latest.current = { onChange, onMention, maxLength };
  });
  const mention = useRef<string | null>(null);

  useEffect(() => {
    if (value === emitted.current && html === emittedHtml.current) return;
    emitted.current = value;
    emittedHtml.current = html;
    editor.update(
      () => {
        if (html) $setHtml(editor, html);
        else $setMarkup(value);
        if (document.activeElement === editor.getRootElement()) $getRoot().selectEnd();
        else $setSelection(null);
      },
      { tag: 'external' },
    );
    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
  }, [editor, value, html]);

  useEffect(() => editor.setEditable(!readOnly), [editor, readOnly]);

  useEffect(
    () =>
      mergeRegister(
        editor.registerUpdateListener(
          ({ editorState, prevEditorState, dirtyElements, dirtyLeaves, tags }) => {
            const query = editorState.read(() => {
              const selection = $getSelection();
              if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
              const node = selection.anchor.getNode();
              if (!$isTextNode(node)) return null;
              const before = node.getTextContent().slice(0, selection.anchor.offset);
              return MENTION.exec(before)?.[2] ?? null;
            });
            if (query !== mention.current) {
              mention.current = query;
              latest.current.onMention?.(query);
            }
            if (tags.has('external') || tags.has('too-long')) return;
            if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
            const text = editorState.read($getMarkup);
            const { maxLength: max } = latest.current;
            // Past the most a message holds: what was typed last does not go in.
            if (max !== undefined && text.length > max && text.length > emitted.current.length) {
              editor.setEditorState(prevEditorState, { tag: 'too-long' });
              return;
            }
            // A mail's: its words as written too – a font or colour changes them alone.
            const written = styled ? editorState.read(() => $getHtml(editor)) : null;
            if (text === emitted.current && written === emittedHtml.current) return;
            emitted.current = text;
            emittedHtml.current = written;
            latest.current.onChange(text, written);
          },
        ),
        // ⇧↵: a new line – a paragraph of its own, so `- `, `1. `, `> ` and `# ` start one there.
        editor.registerCommand(
          KEY_ENTER_COMMAND,
          (event) => {
            if (!event?.shiftKey) return false;
            event.preventDefault();
            editor.dispatchCommand(INSERT_PARAGRAPH_COMMAND, undefined);
            return true;
          },
          COMMAND_PRIORITY_HIGH,
        ),
        // Pasted words are read as a message's text (Markdown an AI wrote comes formatted);
        // what was copied from a field like this keeps its own.
        editor.registerCommand(
          PASTE_COMMAND,
          (event) => {
            const data = 'clipboardData' in event ? event.clipboardData : null;
            if (!data || data.types.includes('application/x-lexical-editor')) return false;
            const text = data.getData('text/plain').replace(/\r\n?/g, '\n');
            if (!text) return false;
            event.preventDefault();
            editor.update(() => {
              const selection = $getSelection();
              if ($isRangeSelection(selection)) selection.insertNodes($markupNodes(text));
            });
            return true;
          },
          COMMAND_PRIORITY_HIGH,
        ),
      ),
    [editor],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      // The element first: Lexical's focus only places its selection.
      focus: () => {
        editor.getRootElement()?.focus({ preventScroll: true });
        editor.focus(undefined, { defaultSelection: 'rootEnd' });
      },
      replaceMention: (name) => {
        let done = false;
        editor.update(
          () => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;
            const node = selection.anchor.getNode();
            if (!$isTextNode(node)) return;
            const offset = selection.anchor.offset;
            const typed = MENTION.exec(node.getTextContent().slice(0, offset));
            if (!typed) return;
            const start = offset - typed[2]!.length - 1;
            node.spliceText(start, offset - start, `@${name} `, true);
            done = true;
          },
          { discrete: true },
        );
        return done;
      },
      insertMentionSign: () => {
        editor.update(() => {
          let selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            $getRoot().selectEnd();
            selection = $getSelection();
          }
          if (!$isRangeSelection(selection)) return;
          const node = selection.anchor.getNode();
          const before = $isTextNode(node)
            ? node.getTextContent().slice(0, selection.anchor.offset)
            : '';
          selection.insertText(before && !/\s$/.test(before) ? ' @' : '@');
        });
        editor.focus();
      },
      insert: (text) => {
        editor.update(() => {
          if (!$isRangeSelection($getSelection())) $getRoot().selectEnd();
          const selection = $getSelection();
          if ($isRangeSelection(selection)) selection.insertText(text);
        });
        editor.focus();
      },
      replaceAll: (text) => {
        editor.update(() => {
          $setMarkup(text);
          $getRoot().selectEnd();
        });
      },
      inList: () =>
        editor.getEditorState().read(() => {
          const selection = $getSelection();
          return (
            $isRangeSelection(selection) &&
            $findMatchingParent(selection.anchor.getNode(), $isListNode) !== null
          );
        }),
    }),
    [editor],
  );
  return null;
}

/**
 * The format bar outside the field: while words are selected or a link's address is typed – or as
 * long as the tools are there (`stands`).
 */
function PickedBar({
  target,
  stands,
  styled,
}: {
  target: HTMLElement | null;
  stands: boolean;
  styled: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const [selected, setSelected] = useState(false);
  const [linking, setLinking] = useState(false);
  useEffect(
    () =>
      mergeRegister(
        editor.registerUpdateListener(({ editorState }) =>
          editorState.read(() => {
            const selection = $getSelection();
            setSelected(
              $isRangeSelection(selection) &&
                !selection.isCollapsed() &&
                document.activeElement === editor.getRootElement(),
            );
          }),
        ),
        editor.registerCommand(
          BLUR_COMMAND,
          () => {
            setSelected(false);
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
      ),
    [editor],
  );
  if (target)
    return (
      (stands || selected || linking) &&
      createPortal(
        <div
          data-slot="format-bar"
          className="ml-auto w-max shrink-0"
          // A press between the buttons leaves the words picked.
          onMouseDown={(event) => {
            if (!isTextTarget(event.target)) event.preventDefault();
          }}
        >
          <RichFormatToolbar chat={!styled} mail={styled} bare onLinking={setLinking} />
        </div>,
        target,
      )
    );
  return (
    // shadcn's popover over the field; the focus stays in the text.
    <Popover
      triggerRef={{ current: editor.getRootElement() }}
      isOpen={selected || linking}
      isNonModal
      placement="top start"
      className="w-auto"
    >
      <RichFormatToolbar chat={!styled} mail={styled} onLinking={setLinking} />
    </Popover>
  );
}
