import type { LiveKind } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { Icon, MenuItem, type IconName } from '@/ui';
import { keepPos, placeBlock } from '../lib/blocks';
import { newInk } from '../lib/ink';
import { usePageHost, type PageHost } from './PageHost';

/*
 * „/“ at the start of a line or after a space, on a page one may change: the blocks a page has, filtered by
 * what is typed after it (Notion's slash menu). Picked, the line becomes that block – or the block
 * goes in under it (a divider, a live block); „Seite“ makes a page beside this one and links it,
 * „Diagramm“ a diagram beside it, shown on the page and opened to be drawn.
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
  glyph: IconName;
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

const LIVE: { kind: LiveKind; label: string; icon: IconName; words: string }[] = [
  {
    kind: 'unterseiten',
    label: 'Seitenübersicht',
    icon: 'article',
    words: 'seiten unterseiten pages liste inhalt',
  },
  { kind: 'dateien', label: 'Dateien', icon: 'folderOpen', words: 'files ordner' },
  { kind: 'aufgaben', label: 'Aufgaben', icon: 'checkCircle', words: 'todos tasks' },
  { kind: 'personen', label: 'Personen', icon: 'groups', words: 'people team mitglieder' },
  { kind: 'termine', label: 'Termine', icon: 'event', words: 'kalender calendar events' },
];

function options(withPages: boolean, withDiagrams: boolean): SlashOption[] {
  const run = (label: string, glyph: IconName, words: string, act: (ctx: Ctx) => void) => ({
    label,
    glyph,
    words,
    run: act,
  });
  return [
    run('Text', 'textFields', 'absatz paragraph', ({ editor }) =>
      editor.chain().focus().setParagraph().run(),
    ),
    run('Überschrift 1', 'title', 'h1 heading titel', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 1 }).run(),
    ),
    run('Überschrift 2', 'title', 'h2 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 2 }).run(),
    ),
    run('Überschrift 3', 'title', 'h3 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 3 }).run(),
    ),
    run('Aufzählung', 'formatListBulleted', 'liste bullet ul', ({ editor }) =>
      editor.chain().focus().toggleBulletList().run(),
    ),
    run('Nummerierung', 'formatListNumbered', 'liste numbered ol', ({ editor }) =>
      editor.chain().focus().toggleOrderedList().run(),
    ),
    run('Checkliste', 'checklist', 'todo aufgabe check', ({ editor }) =>
      editor.chain().focus().toggleTaskList().run(),
    ),
    run('Zitat', 'formatQuote', 'quote', ({ editor }) =>
      editor.chain().focus().toggleBlockquote().run(),
    ),
    run('Hinweis', 'info', 'callout note box', ({ editor }) =>
      editor.chain().focus().setNode('callout', { tone: 'NOTE' }).run(),
    ),
    run('Code', 'code', 'codeblock', ({ editor }) => editor.chain().focus().setCodeBlock().run()),
    run(
      'Trennlinie',
      'lineSolid',
      'divider linie hr',
      block((nodes) => nodes.horizontalRule!.create()),
    ),
    run(
      'Zeichnung',
      'gesture',
      'zeichnen stift pen handschrift skizze ink draw',
      block((nodes) => nodes.rawBlock!.create({ text: newInk(), raw: 'ink' })),
    ),
    ...LIVE.map((live) =>
      run(
        live.label,
        live.icon,
        `${live.words} live`,
        block((nodes) => nodes.liveBlock!.create({ live: live.kind })),
      ),
    ),
    ...(withDiagrams
      ? [
          run(
            'Diagramm',
            'accountTree',
            'flussdiagramm flowchart ablauf schaubild abhängigkeiten zeichnung',
            ({ editor, host, at, open }) => {
              const place = keepPos(editor, at);
              const { nodes } = editor.schema;
              void host.createDiagram?.('Neues Diagramm').then((file) => {
                if (!file) return;
                placeLater(
                  editor,
                  place,
                  nodes.diagramEmbed!.create({ target: file.id, name: file.name }),
                );
                // Drawn at once, as a new diagram from Cloud: the page keeps it (sent before it closes).
                open(host.linkTo('file', file.id, file.name));
              });
            },
          ),
        ]
      : []),
    ...(withPages
      ? [
          run('Seite', 'article', 'page unterseite neu', ({ editor, host, at, open }) => {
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

const KEYS = new PluginKey('page-slash');

export function SlashMenu({ editor }: { editor: Editor }) {
  const host = usePageHost();
  const navigate = useNavigate();
  const [found, setFound] = useState<{ from: number; query: string } | null>(null);
  const [index, setIndex] = useState(0);
  // Esc closed it: not again for this „/“ (typing on after it opens nothing).
  /** The query last seen: typed on, the first option is picked again. */
  const typed = useRef<string | null>(null);
  const dismissed = useRef<number | null>(null);
  const all = useMemo(
    () => options(host.createPage !== undefined, host.createDiagram !== undefined),
    [host.createPage, host.createDiagram],
  );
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
  const open = found !== null && shown.length > 0;

  useEffect(() => {
    const follow = () => {
      const next = editor.isEditable && editor.view.hasFocus() ? slashBefore(editor) : null;
      if (next && dismissed.current === next.from) return setFound(null);
      if (!next) dismissed.current = null;
      // Typed on: the first option picked again.
      const query = next?.query ?? null;
      if (query !== typed.current) {
        typed.current = query;
        setIndex(0);
      }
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

  // The menu's keys before the page's (Enter would break the line, Esc put the tool down).
  const live = useRef({ open, shown, index, choose, found });
  useLayoutEffect(() => {
    live.current = { open, shown, index, choose, found };
  });
  useEffect(() => {
    const plugin = new Plugin({
      key: KEYS,
      props: {
        handleKeyDown(_view, event) {
          const { open: on, shown: list, index: at, choose: pick, found: where } = live.current;
          if (!on) return false;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setIndex((at + step + list.length) % list.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            const option = list[at];
            if (option) pick(option);
            return true;
          }
          if (event.key === 'Escape') {
            dismissed.current = where?.from ?? null;
            setFound(null);
            return true;
          }
          return false;
        },
      },
    });
    editor.registerPlugin(plugin, (mine, plugins) => [mine, ...plugins]);
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(KEYS);
    };
  }, [editor]);

  // Under the „/“, as the page stands (its view is drawn before React is told).
  const at = useMemo(() => {
    if (!found) return null;
    const box = editor.view.coordsAtPos(found.from);
    return { left: box.left, top: box.bottom };
  }, [editor, found]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (!open || !at) return null;
  return createPortal(
    <div
      ref={list}
      data-popover-panel=""
      className="glass-elevated page-slash-menu fixed z-(--z-raised) rounded-panel p-1"
      style={{ left: at.left, top: at.top }}
      role="listbox"
      aria-label="Blöcke"
    >
      {shown.map((option, position) => (
        <MenuItem
          key={option.label}
          role="option"
          aria-selected={index === position}
          selected={index === position}
          size="sm"
          icon={<Icon name={option.glyph} size={18} />}
          onMouseEnter={() => setIndex(position)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(option)}
        >
          {option.label}
        </MenuItem>
      ))}
    </div>,
    document.body,
  );
}
