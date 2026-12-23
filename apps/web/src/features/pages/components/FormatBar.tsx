import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover } from 'react-aria-components';
import {
  CheckIcon,
  CodeIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  ListNumbersIcon,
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

type Block = 'paragraph' | 'h1' | 'h2' | 'ul' | 'ol' | 'quote' | 'other';

/**
 * The format bar over the words selected – Figma's and Notion's floating bar, in the look of a chat
 * message's has (`RichFormatToolbar`): bold, italic, underlined, struck through, code, lists, a
 * quote, headings, a link.
 */
export function FormatBar({ editor }: { editor: Editor }) {
  // The words' box on the screen: what the popover hangs from.
  const [at, setAt] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  // While a link's address is typed the text loses its selection: the bar stays where it was.
  const linking = useRef(false);

  useEffect(() => {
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
    const follow = () => {
      const { selection } = editor.state;
      const words =
        editor.isEditable &&
        selection instanceof TextSelection &&
        !selection.empty &&
        editor.view.hasFocus();
      if (!words && linking.current) return;
      setAt(words ? place() : null);
    };
    const onBlur = () => {
      if (!linking.current) setAt(null);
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
  if (!at) return null;
  return (
    <>
      {createPortal(
        <span ref={anchor} aria-hidden className="pointer-events-none fixed" style={at} />,
        document.body,
      )}
      {/* React Aria's popover places the tool bar over the words – the bar is the only box (no
          popover box around it); the focus stays in the text. */}
      <Popover triggerRef={anchor} isOpen isNonModal placement="top">
        <PageFormatToolbar
          editor={editor}
          onLinking={(on) => {
            linking.current = on;
          }}
        />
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
          aria-label="Adresse des Links"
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
          aria-label="Link setzen"
          size="icon-sm"
          variant="ghost"
          title="Link setzen"
        >
          <CheckIcon />
        </Button>
      </form>
    );
  const list = (kind: 'ul' | 'ol') =>
    kind === 'ul' ? chain().toggleBulletList().run() : chain().toggleOrderedList().run();
  const block = (next: 'paragraph' | 'h1' | 'h2') =>
    next === 'paragraph'
      ? chain().setParagraph().run()
      : chain()
          .setHeading({ level: next === 'h1' ? 1 : 2 })
          .run();
  return (
    <Toolbar aria-label="Text formatieren">
      {button(TextBIcon, 'Fett (⌘B)', state.bold, () => chain().toggleBold().run())}
      {button(TextItalicIcon, 'Kursiv (⌘I)', state.italic, () => chain().toggleItalic().run())}
      {button(TextUnderlineIcon, 'Unterstrichen (⌘U)', state.underline, () =>
        chain().toggleUnderline().run(),
      )}
      {button(TextStrikethroughIcon, 'Durchgestrichen', state.strike, () =>
        chain().toggleStrike().run(),
      )}
      {button(CodeIcon, 'Code (`)', state.code, () => chain().toggleCode().run())}
      <ToolbarSeparator />
      {button(ListBulletsIcon, 'Aufzählung (- )', state.block === 'ul', () => list('ul'))}
      {button(ListNumbersIcon, 'Nummerierung (1. )', state.block === 'ol', () => list('ol'))}
      {button(QuotesIcon, 'Zitat (> )', state.block === 'quote', () =>
        chain().toggleBlockquote().run(),
      )}
      <ToolbarSeparator />
      {(
        [
          ['paragraph', 'Text', TextTIcon],
          ['h2', 'Groß (## )', TextHTwoIcon],
          ['h1', 'Überschrift (# )', TextHOneIcon],
        ] as const
      ).map(([tag, label, icon]) => button(icon, label, state.block === tag, () => block(tag)))}
      <ToolbarSeparator />
      {button(LinkSimpleIcon, state.link ? 'Link entfernen' : 'Link', state.link, () =>
        state.link ? chain().extendMarkRange('link').unsetLink().run() : setLinking(''),
      )}
    </Toolbar>
  );
}
