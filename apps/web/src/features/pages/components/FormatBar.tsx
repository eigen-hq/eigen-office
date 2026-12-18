import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { type IconName, Icon } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PopoverInline } from '@/components/ui/popover';

/** How far above the selected words the bar floats. */
const GAP = 10;
/** How near the window's edge it may come. */
const EDGE = 8;

type Block = 'paragraph' | 'h1' | 'h2' | 'ul' | 'ol' | 'quote' | 'other';

/**
 * The format bar over the words selected – Figma's and Notion's floating bar, in the look a Sender
 * message's has (`RichFormatToolbar`): bold, italic, underlined, struck through, code, lists, a
 * quote, headings, a link.
 */
export function FormatBar({ editor }: { editor: Editor }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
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
        left: start.top === end.top ? (left + right) / 2 : left + 120,
        top: start.top - GAP,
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
    const onScroll = () => setAt((was) => (was ? place() : was));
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

  // Kept on the screen: a page as wide as the window has words picked at its very edge.
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element || !at) return;
    const half = Math.min(element.offsetWidth / 2 + EDGE, window.innerWidth / 2);
    element.style.left = `${Math.min(Math.max(at.left, half), window.innerWidth - half)}px`;
  }, [at]);

  if (!at) return null;
  return createPortal(
    // shadcn's popover panel, placed by hand over the words.
    <PopoverInline
      ref={bar}
      className="page-format-bar fixed z-(--z-raised) w-auto"
      style={{
        left: at.left,
        top: at.top,
        // `translate`, not `transform`: the popover's coming in (`zoom-in`) animates that.
        translate: '-50% -100%',
        // A phone narrower than the bar: it scrolls sideways, nothing sticks out.
        maxWidth: `calc(100vw - ${2 * EDGE}px)`,
      }}
    >
      <PageFormatToolbar
        editor={editor}
        onLinking={(on) => {
          linking.current = on;
        }}
      />
    </PopoverInline>,
    document.body,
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
  const button = (icon: IconName, label: string, on: boolean, run: () => void) => (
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
      <Icon name={icon} />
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
          <Icon name="check" />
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
      {button('formatBold', 'Fett (⌘B)', state.bold, () => chain().toggleBold().run())}
      {button('formatItalic', 'Kursiv (⌘I)', state.italic, () => chain().toggleItalic().run())}
      {button('formatUnderlined', 'Unterstrichen (⌘U)', state.underline, () =>
        chain().toggleUnderline().run(),
      )}
      {button('formatStrikethrough', 'Durchgestrichen', state.strike, () =>
        chain().toggleStrike().run(),
      )}
      {button('code', 'Code (`)', state.code, () => chain().toggleCode().run())}
      <ToolbarSeparator />
      {button('formatListBulleted', 'Aufzählung (- )', state.block === 'ul', () => list('ul'))}
      {button('formatListNumbered', 'Nummerierung (1. )', state.block === 'ol', () => list('ol'))}
      {button('formatQuote', 'Zitat (> )', state.block === 'quote', () =>
        chain().toggleBlockquote().run(),
      )}
      <ToolbarSeparator />
      {(
        [
          ['paragraph', 'Text', 'textFields'],
          ['h2', 'Groß (## )', 'formatSize'],
          ['h1', 'Überschrift (# )', 'title'],
        ] as const
      ).map(([tag, label, icon]) =>
        button(icon as IconName, label, state.block === tag, () => block(tag)),
      )}
      <ToolbarSeparator />
      {button('link', state.link ? 'Link entfernen' : 'Link', state.link, () =>
        state.link ? chain().extendMarkRange('link').unsetLink().run() : setLinking(''),
      )}
    </Toolbar>
  );
}
