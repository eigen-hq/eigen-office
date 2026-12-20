import type { LiveKind } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import {
  AutocompleteEditor,
  type AutocompleteEditorField,
} from '@/components/ui/autocomplete-editor';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { Popover } from '@/components/ui/popover';
import { keepPos, placeBlock } from '../lib/blocks';
import { usePageHost, type PageHost } from './PageHost';
import {
  CalendarBlankIcon,
  CheckCircleIcon,
  CodeIcon,
  FileTextIcon,
  FolderOpenIcon,
  InfoIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListNumbersIcon,
  MinusIcon,
  QuotesIcon,
  TextHOneIcon,
  TextTIcon,
  UsersIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/*
 * „/“ at the start of a line or after a space, on a page one may change: the blocks a page has, filtered by
 * what is typed after it (Notion's slash menu). Picked, the line becomes that block – or the block
 * goes in under it (a divider, a live block); „Seite“ makes a page beside this one and links it,
 * „Diagramm“ a diagram beside it, shown on the page and opened to be drawn. The list is React Aria's
 * ListBox in an Autocomplete whose field is the page itself (`AutocompleteEditor`): ↑ ↓ move the pick
 * while the caret stays in the text, ↵ or ⇥ takes it, Esc closes it.
 */

interface Ctx {
  editor: Editor;
  host: PageHost;
  /** Where the menu was opened (the line it stood in). */
  at: number;
  /** Goes to a place of the app (a diagram just made, to draw it). */
  open: (href: string) => void;
}

interface SlashOption {
  label: string;
  glyph: PhosphorIcon;
  words: string;
  run: (ctx: Ctx) => void;
}

/** A block put in at the page's top: in place of the empty line, else under it. */
const block =
  (make: (nodes: Schema['nodes']) => PMNode) =>
  ({ editor, at }: Ctx) => {
    editor.view.dispatch(placeBlock(editor.state.tr, at, make(editor.schema.nodes)));
    editor.view.focus();
  };

/** A block made after a wait (a page, a diagram), at the menu's line however the page changed. */
function placeLater(editor: Editor, at: () => number, node: PMNode) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(placeBlock(editor.state.tr, at(), node, true));
}

const LIVE: { kind: LiveKind; label: string; icon: PhosphorIcon; words: string }[] = [
  {
    kind: 'unterseiten',
    label: 'Seitenübersicht',
    icon: FileTextIcon,
    words: 'seiten unterseiten pages liste inhalt',
  },
  { kind: 'dateien', label: 'Dateien', icon: FolderOpenIcon, words: 'files ordner' },
  { kind: 'aufgaben', label: 'Aufgaben', icon: CheckCircleIcon, words: 'todos tasks' },
  { kind: 'personen', label: 'Personen', icon: UsersIcon, words: 'people team mitglieder' },
  { kind: 'termine', label: 'Termine', icon: CalendarBlankIcon, words: 'kalender calendar events' },
];

function options(withPages: boolean): SlashOption[] {
  const run = (label: string, glyph: PhosphorIcon, words: string, act: (ctx: Ctx) => void) => ({
    label,
    glyph,
    words,
    run: act,
  });
  return [
    run('Text', TextTIcon, 'absatz paragraph', ({ editor }) =>
      editor.chain().focus().setParagraph().run(),
    ),
    run('Überschrift 1', TextHOneIcon, 'h1 heading titel', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 1 }).run(),
    ),
    run('Überschrift 2', TextHOneIcon, 'h2 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 2 }).run(),
    ),
    run('Überschrift 3', TextHOneIcon, 'h3 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 3 }).run(),
    ),
    run('Aufzählung', ListBulletsIcon, 'liste bullet ul', ({ editor }) =>
      editor.chain().focus().toggleBulletList().run(),
    ),
    run('Nummerierung', ListNumbersIcon, 'liste numbered ol', ({ editor }) =>
      editor.chain().focus().toggleOrderedList().run(),
    ),
    run('Checkliste', ListChecksIcon, 'todo aufgabe check', ({ editor }) =>
      editor.chain().focus().toggleTaskList().run(),
    ),
    run('Zitat', QuotesIcon, 'quote', ({ editor }) =>
      editor.chain().focus().toggleBlockquote().run(),
    ),
    run('Hinweis', InfoIcon, 'callout note box', ({ editor }) =>
      editor.chain().focus().setNode('callout', { tone: 'NOTE' }).run(),
    ),
    run('Code', CodeIcon, 'codeblock', ({ editor }) => editor.chain().focus().setCodeBlock().run()),
    run(
      'Trennlinie',
      MinusIcon,
      'divider linie hr',
      block((nodes) => nodes.horizontalRule!.create()),
    ),
    ...LIVE.map((live) =>
      run(
        live.label,
        live.icon,
        `${live.words} live`,
        block((nodes) => nodes.liveBlock!.create({ live: live.kind })),
      ),
    ),
    ...(withPages
      ? [
          run('Seite', FileTextIcon, 'page unterseite neu', ({ editor, host, at, open }) => {
            const place = keepPos(editor, at);
            const { nodes } = editor.schema;
            void host.createPage?.('Neue Seite').then((page) => {
              if (!page) return;
              placeLater(
                editor,
                place,
                nodes.paragraph!.create(
                  null,
                  nodes.pageLink!.create({ kind: 'file', target: page.id, name: page.name }),
                ),
              );
              // Opened to be named and written, as Notion's; this page keeps the link.
              open(page.href);
            });
          }),
        ]
      : []),
  ];
}

/** „/…“ typed before the caret: where the „/“ stands and what follows it. */
function slashBefore(editor: Editor): { from: number; query: string } | null {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return null;
  const $at = selection.$from;
  if (!$at.parent.isTextblock || $at.parent.type.spec.code) return null;
  const before = $at.parent.textBetween(0, $at.parentOffset, undefined, '￼');
  const match = /(?:^|\s)\/([^\n/￼]{0,24})$/.exec(before);
  if (!match) return null;
  return { from: $at.pos - match[1]!.length - 1, query: match[1]! };
}

/**
 * The page's text (`children`, the editor) with its „/“ list: the keys go to the list before the
 * editor sees them while it is open.
 */
export function SlashMenu({
  editor,
  enabled,
  children,
}: {
  editor: Editor;
  /** One writes on the page (the list opens only then). */
  enabled: boolean;
  children: ReactNode;
}) {
  const host = usePageHost();
  const navigate = useNavigate();
  const [found, setFound] = useState<{ from: number; query: string } | null>(null);
  // Esc closed it: not again for this „/“ (typing on after it opens nothing).
  const dismissed = useRef<number | null>(null);
  const all = useMemo(() => options(host.createPage !== undefined), [host.createPage]);
  const shown = useMemo(() => {
    const q = (found?.query ?? '').trim().toLowerCase();
    if (!q) return all;
    // The block named so first („/Seite“ makes a page, not the list „Seiten“), then those it begins.
    const rank = (option: SlashOption) => {
      const label = option.label.toLowerCase();
      return label === q ? 0 : label.startsWith(q) ? 1 : 2;
    };
    return all
      .filter((option) => `${option.label} ${option.words}`.toLowerCase().includes(q))
      .sort((one, other) => rank(one) - rank(other));
  }, [all, found?.query]);
  const open = enabled && found !== null && shown.length > 0;

  useEffect(() => {
    const follow = () => {
      const next = editor.isEditable && editor.view.hasFocus() ? slashBefore(editor) : null;
      if (next && dismissed.current === next.from) return setFound(null);
      if (!next) dismissed.current = null;
      setFound((was) => (was?.from === next?.from && was?.query === next?.query ? was : next));
    };
    editor.on('transaction', follow);
    editor.on('blur', follow);
    return () => {
      editor.off('transaction', follow);
      editor.off('blur', follow);
    };
  }, [editor]);

  // What is picked: the „/…“ goes, the block comes.
  const choose = (option: SlashOption) => {
    const now = slashBefore(editor) ?? found;
    if (!now) return;
    setFound(null);
    const { state } = editor;
    editor.view.dispatch(state.tr.delete(now.from, state.selection.from));
    option.run({ editor, host, at: now.from, open: (href) => void navigate(href) });
  };

  // Under the „/“, as the page stands (its view is drawn before React is told).
  const at = useMemo(() => {
    if (!found) return null;
    const box = editor.view.coordsAtPos(found.from);
    return { left: box.left, top: box.top, height: box.bottom - box.top };
  }, [editor, found]);
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);

  return (
    <Autocomplete>
      <AutocompleteEditor
        open={open && !!at}
        list={list}
        onEscape={() => {
          dismissed.current = found?.from ?? null;
          setFound(null);
        }}
      >
        {(field) => (
          <SlashField editor={editor} field={field}>
            {children}
          </SlashField>
        )}
      </AutocompleteEditor>
      {open && at && (
        <>
          {/* The caret's box on the screen: what the popover hangs from. */}
          {createPortal(
            <span ref={anchor} aria-hidden className="pointer-events-none fixed" style={at} />,
            document.body,
          )}
          {/* shadcn's popover under the „/“; the list anew with each letter typed: the first
              option picked again. The caret stays in the text. */}
          <Popover triggerRef={anchor} isOpen isNonModal placement="bottom start">
            <ListBox
              key={found?.query}
              className="max-h-[inherit] overflow-y-auto"
              ref={list}
              aria-label="Blöcke"
              autoFocus="first"
              shouldFocusWrap
              onAction={(key) => {
                const option = shown.find((one) => one.label === key);
                if (option) choose(option);
              }}
            >
              {shown.map((option) => (
                <ListBoxItem key={option.label} id={option.label} textValue={option.label}>
                  <option.glyph />
                  {option.label}
                </ListBoxItem>
              ))}
            </ListBox>
          </Popover>
        </>
      )}
    </Autocomplete>
  );
}

/**
 * The page as the list's field: ProseMirror's element is no React one – what React Aria gives a
 * field goes onto it here (the list it opens, the option moved to); its keys pass this wrapper first.
 */
function SlashField({
  editor,
  field,
  children,
}: {
  editor: Editor;
  field: AutocompleteEditorField;
  children: ReactNode;
}) {
  const { ref } = field;
  useLayoutEffect(() => ref(editor.view.dom), [editor, ref]);
  const controls = field.aria['aria-controls'];
  const active = field.aria['aria-activedescendant'];
  const listing = field.aria['aria-expanded'];
  useLayoutEffect(() => {
    const dom = editor.view.dom;
    const set = (name: string, value: string | undefined) =>
      value ? dom.setAttribute(name, value) : dom.removeAttribute(name);
    set('aria-controls', listing ? controls : undefined);
    set('aria-activedescendant', listing ? active : undefined);
    set('aria-autocomplete', listing ? 'list' : undefined);
  }, [editor, listing, controls, active]);
  return (
    <div className="contents" onKeyDownCapture={field.onKeyDownCapture}>
      {children}
    </div>
  );
}
