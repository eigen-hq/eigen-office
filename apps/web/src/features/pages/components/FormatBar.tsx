import type { Editor } from '@tiptap/core';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Toggle } from '@/components/ui/toggle';
import { ColorSwatches } from '@/components/color-swatches';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import { NARROW_QUERY } from '@/lib/narrow-query';
import { Popover } from 'react-aria-components';
import {
  CheckIcon,
  CodeIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  PaletteIcon,
  ProhibitIcon,
  QuotesIcon,
  TextBIcon,
  TextHOneIcon,
  TextHTwoIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextTIcon,
  TextUnderlineIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { InkColor } from '../lib/ink';
import { PAGE_COLORS, setWordColor, wordColorOf, type WordColorMark } from '../lib/word-colors';
import { t } from '@/lib/i18n';

type Block = 'paragraph' | 'h1' | 'h2' | 'ul' | 'ol' | 'quote' | 'other';

/**
 * The format bar over the words selected – Figma's and Notion's floating bar, in the look of a chat
 * message's has (`RichFormatToolbar`): bold, italic, underlined, struck through, code, lists, a
 * quote, headings, a colour, a link.
 */
export function FormatBar({ editor }: { editor: Editor }) {
  // The words' box on the screen: what the popover hangs from.
  const [at, setAt] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  // While a link's address is typed the text loses its selection: the bar stays where it was.
  const linking = useRef(false);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // A swatch takes the focus as it is picked: the bar stays while it lies in the bar.
    const inBar = (event: FocusEvent | undefined) =>
      bar.current?.contains((event?.relatedTarget as Node | null) ?? document.activeElement) ??
      false;
    const place = () => {
      const { from, to } = editor.state.selection;
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to);
      const left = Math.min(start.left, end.left);
      const right = Math.max(start.right, end.right);
      return {
        left,
        top: start.top,
        width: start.top === end.top ? right - left : 0,
        height: end.bottom - start.top,
      };
    };
    const follow = ({ transaction }: { transaction?: Transaction }) => {
      const { selection } = editor.state;
      const words =
        editor.isEditable &&
        selection instanceof TextSelection &&
        !selection.empty &&
        (editor.view.hasFocus() || inBar(transaction?.getMeta('blur')?.event));
      if (!words && linking.current) return;
      setAt(words ? place() : null);
    };
    const onBlur = ({ event }: { event: FocusEvent }) => {
      if (!linking.current && !inBar(event)) setAt(null);
    };
    // Gone while the page scrolls, as a popover goes; the next pick brings it back.
    const onScroll = () => {
      if (!linking.current) setAt(null);
    };
    editor.on('transaction', follow);
    editor.on('focus', follow);
    editor.on('blur', onBlur);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      editor.off('transaction', follow);
      editor.off('focus', follow);
      editor.off('blur', onBlur);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [editor]);

  const anchor = useRef<HTMLSpanElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');
  if (!at) return null;
  return (
    <>
      {createPortal(
        <span ref={anchor} aria-hidden className="pointer-events-none fixed" style={at} />,
        document.body,
      )}
      {/* React Aria's popover places the tool bar over the words – the bar is the only box (no
          popover box around it); the focus stays in the text. */}
      <Popover
        triggerRef={anchor}
        isOpen
        isNonModal
        // By touch the system's own menu („Kopieren“) stands over the words: under them, clear of
        // the handles.
        placement={touch ? 'bottom' : 'top'}
        offset={touch ? 20 : 8}
      >
        <div ref={bar}>
          <PageFormatToolbar
            editor={editor}
            onLinking={(on) => {
              linking.current = on;
            }}
          />
        </div>
      </Popover>
    </>
  );
}

function PageFormatToolbar({
  editor,
  onLinking,
}: {
  editor: Editor;
  onLinking: (linking: boolean) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: now }) => ({
      bold: now.isActive('bold'),
      italic: now.isActive('italic'),
      underline: now.isActive('underline'),
      strike: now.isActive('strike'),
      code: now.isActive('code'),
      link: now.isActive('link'),
      textColor: wordColorOf(now.state, 'textColor'),
      highlight: wordColorOf(now.state, 'highlight'),
      block: (now.isActive('bulletList') || now.isActive('taskList')
        ? 'ul'
        : now.isActive('orderedList')
          ? 'ol'
          : now.isActive('heading', { level: 1 })
            ? 'h1'
            : now.isActive('heading', { level: 2 })
              ? 'h2'
              : now.isActive('blockquote')
                ? 'quote'
                : now.isActive('paragraph')
                  ? 'paragraph'
                  : 'other') as Block,
    }),
  });
  const [linking, setLinkingState] = useState<string | null>(null);
  const setLinking = (next: string | null) => {
    setLinkingState(next);
    onLinking(next !== null);
  };
  const phone = useMediaQuery(NARROW_QUERY);
  // The colours in the bar's place, until one is picked.
  const [coloring, setColoring] = useState(false);
  const chain = () => editor.chain().focus();
  const button = (Icon: PhosphorIcon, label: string, on: boolean, run: () => void) => (
    <Button
      key={label}
      aria-label={label}
      size="icon-sm"
      aria-pressed={on}
      // Keeps the caret in the text.
      onMouseDown={(event) => event.preventDefault()}
      onPress={run}
      variant="ghost"
      title={label}
      // Pressed: the one pressed look (`aria-pressed:bg-muted`).
      className="aria-pressed:bg-muted aria-pressed:text-foreground"
    >
      <Icon />
    </Button>
  );
  if (linking !== null)
    return (
      <form
        className="flex items-center gap-1 p-1"
        onSubmit={(event) => {
          event.preventDefault();
          const url = linking.trim();
          setLinking(null);
          if (!/^https?:\/\//i.test(url)) return;
          if (editor.state.selection.empty) {
            chain()
              .insertContent({
                type: 'text',
                text: url,
                marks: [{ type: 'link', attrs: { href: url } }],
              })
              .run();
          } else chain().extendMarkRange('link').setLink({ href: url }).run();
        }}
      >
        <Input
          autoFocus
          value={linking}
          placeholder="https://"
          aria-label={t('Adresse des Links')}
          onChange={(event) => setLinking(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') {
              event.preventDefault();
              setLinking(null);
              editor.commands.focus();
            }
          }}
          className="w-56"
        />
        <Button
          type="submit"
          aria-label={t('Link setzen')}
          size="icon-sm"
          variant="ghost"
          title={t('Link setzen')}
        >
          <CheckIcon />
        </Button>
      </form>
    );
  if (coloring) {
    const pick = (mark: WordColorMark, color: InkColor) => {
      setWordColor(editor, mark, color);
      setColoring(false);
      // The swatch took the focus; back to the words once its press is over.
      requestAnimationFrame(() => editor.isDestroyed || editor.view.focus());
    };
    return (
      <Toolbar
        role="group"
        aria-label={t('Farbe')}
        className="flex-col items-stretch"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          setColoring(false);
          editor.commands.focus();
        }}
      >
        <WordColors
          label={t('Text')}
          none={t('Farbe Text')}
          noneIcon={
            <span className="size-4 rounded-full bg-foreground inset-ring inset-ring-accent" />
          }
          value={state.textColor}
          onPick={(color) => pick('textColor', color)}
        />
        <WordColors
          label={t('Hintergrund')}
          none={t('Kein Hintergrund')}
          noneIcon={<ProhibitIcon />}
          value={state.highlight}
          onPick={(color) => pick('highlight', color)}
        />
      </Toolbar>
    );
  }
  const list = (kind: 'ul' | 'ol') =>
    kind === 'ul' ? chain().toggleBulletList().run() : chain().toggleOrderedList().run();
  const block = (next: 'paragraph' | 'h1' | 'h2') =>
    next === 'paragraph'
      ? chain().setParagraph().run()
      : chain()
          .setHeading({ level: next === 'h1' ? 1 : 2 })
          .run();
  const marks = (
    <>
      {button(TextBIcon, t('Fett (⌘B)'), state.bold, () => chain().toggleBold().run())}
      {button(TextItalicIcon, t('Kursiv (⌘I)'), state.italic, () => chain().toggleItalic().run())}
      {button(TextUnderlineIcon, t('Unterstrichen (⌘U)'), state.underline, () =>
        chain().toggleUnderline().run(),
      )}
      {button(TextStrikethroughIcon, t('Durchgestrichen'), state.strike, () =>
        chain().toggleStrike().run(),
      )}
      {button(CodeIcon, t('Code (`)'), state.code, () => chain().toggleCode().run())}
    </>
  );
  const blocks = (
    <>
      {button(ListBulletsIcon, t('Aufzählung (- )'), state.block === 'ul', () => list('ul'))}
      {button(ListNumbersIcon, t('Nummerierung (1. )'), state.block === 'ol', () => list('ol'))}
      {button(QuotesIcon, t('Zitat (> )'), state.block === 'quote', () =>
        chain().toggleBlockquote().run(),
      )}
      <ToolbarSeparator />
      {(
        [
          ['paragraph', t('Text'), TextTIcon],
          ['h2', t('Groß (## )'), TextHTwoIcon],
          ['h1', t('Überschrift (# )'), TextHOneIcon],
        ] as const
      ).map(([tag, label, icon]) => button(icon, label, state.block === tag, () => block(tag)))}
    </>
  );
  const more = (
    <>
      {button(
        PaletteIcon,
        t('Farbe'),
        state.textColor !== 'text' || state.highlight !== 'text',
        () => setColoring(true),
      )}
      {button(LinkSimpleIcon, state.link ? t('Link entfernen') : t('Link'), state.link, () =>
        state.link ? chain().extendMarkRange('link').unsetLink().run() : setLinking(''),
      )}
    </>
  );
  // A phone has no room for all of them in one row: the words' over the lines'.
  if (phone)
    return (
      <Toolbar aria-label={t('Text formatieren')} className="flex-col items-stretch">
        <div className="flex items-center justify-between gap-1">
          {marks}
          <ToolbarSeparator />
          {more}
        </div>
        <div className="flex items-center justify-between gap-1">{blocks}</div>
      </Toolbar>
    );
  return (
    <Toolbar aria-label={t('Text formatieren')}>
      {marks}
      <ToolbarSeparator />
      {blocks}
      <ToolbarSeparator />
      {more}
    </Toolbar>
  );
}

/** A row of colours for the words selected: none first, then the pen's. */
function WordColors({
  label,
  none,
  noneIcon,
  value,
  onPick,
}: {
  label: string;
  none: string;
  noneIcon: ReactNode;
  value: InkColor | null;
  onPick: (color: InkColor) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="mr-auto px-2 text-sm text-muted-foreground">{label}</span>
      <Toggle
        size="sm"
        aria-label={none}
        isSelected={value === 'text'}
        onChange={() => onPick('text')}
      >
        {noneIcon}
      </Toggle>
      <ColorSwatches
        label={label}
        colors={PAGE_COLORS}
        value={value === 'text' ? null : value}
        swatchLabel={(color) => `${label} ${ACCENT_COLOR_NAMES[color]}`}
        onChange={onPick}
        className="shrink-0 gap-1"
      />
    </div>
  );
}
