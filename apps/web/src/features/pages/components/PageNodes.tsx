import {
  isLiveKind,
  isOverInk,
  PAGE_EXTENSIONS,
  PAGE_FIELD,
  WEB_URL,
  type LiveKind,
  type PageCardSize,
  type PageLinkKind,
  type RawKind,
} from '@slider/shared/page';
import { Extension, InputRule, type AnyExtension } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { Gapcursor, Placeholder } from '@tiptap/extensions';
import type { Node as PMNode, NodeType, ResolvedPos } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';
import { accentColor } from '@/lib/accent';
import type { PageUser } from '../lib/collab';
import { blockDepth } from '../lib/blocks';
import { isOverInkNode, registerInk } from '../lib/ink-edit';
import { InkKeeper } from '../lib/ink-keep';
import { PageSteps, typedHere } from '../lib/steps';
import { pasteWebAddress } from '../lib/web-links';
import { diagramTurn, DiagramBlock } from './DiagramBlock';
import { DiagramEmbed } from './DiagramEmbed';
import { InkBlock } from './InkBlock';
import { InkOver } from './InkOver';
import { LiveBlock } from './LiveBlock';
import { PageCard } from './PageCard';
import { PageLinkChip } from './PageLinkChip';
import { RawBlock } from './RawBlock';
import { InkKeyContext, PageNodeContext } from './useBlockPick';
import { WebCardView, WebChipView } from './WebLink';

/*
 * The page's editor: the nodes every side knows (`PAGE_EXTENSIONS`, shared with the server) drawn
 * by the page's own views, bound to the page's Yjs document (`Collaboration`), the others' carets
 * (`CollaborationCaret`), and the page's typing shortcuts.
 */

/** A change typed here – not the others' coming in, nor the page as it is loaded. */
export { typedHere };

/** A node's view: its component, given the node's props through the context (`useBlockPick`). */
function view(Draw: ComponentType<{ node: NodeViewProps['node'] }>, inline = false) {
  function NodeView(props: NodeViewProps) {
    // A drawing is known by this key while it is drawn (`registerInk`): its place moves as one types.
    const [key] = useState(() => crypto.randomUUID());
    const wrapper = useRef<HTMLElement | null>(null);
    const ink = props.node.type.name === 'rawBlock' && props.node.attrs.raw === 'ink';
    const { editor, getPos } = props;
    useEffect(() => {
      if (!ink) return;
      const element = () => wrapper.current?.parentElement ?? null;
      const dom = element();
      if (dom) dom.dataset.inkKey = key;
      return registerInk(key, { editor, getPos, element });
    }, [ink, key, editor, getPos]);
    const Wrapper = NodeViewWrapper as unknown as ComponentType<{
      as: string;
      ref: (element: HTMLElement | null) => void;
      children: ReactNode;
    }>;
    return (
      <Wrapper
        as={inline ? 'span' : 'div'}
        ref={(element) => {
          wrapper.current = element;
        }}
      >
        <PageNodeContext.Provider value={props}>
          <InkKeyContext.Provider value={ink ? key : null}>
            <Draw node={props.node} />
          </InkKeyContext.Provider>
        </PageNodeContext.Provider>
      </Wrapper>
    );
  }
  // Atoms: the editor never types inside them; their own buttons, fields and drawing keep their events.
  return ReactNodeViewRenderer(NodeView, {
    as: inline ? 'span' : 'div',
    attrs: ({ node }) => ({
      class: inline
        ? 'page-inline'
        : isOverInkNode(node)
          ? 'page-block page-ink-over'
          : 'page-block',
    }),
    stopEvent: ({ event }) => {
      const target = event.target as HTMLElement | null;
      return !!target?.closest('input, textarea, button, select, a, [data-own-events]');
    },
  });
}

type Attrs = NodeViewProps['node']['attrs'];

const VIEWS: Record<string, ReturnType<typeof view>> = {
  pageLink: view(({ node }) => {
    const { kind, target, name } = node.attrs as Attrs & { kind: PageLinkKind };
    return <PageLinkChip kind={kind} target={String(target)} name={String(name)} />;
  }, true),
  webChip: view(({ node }) => <WebChipView url={String(node.attrs.url)} />, true),
  webCard: view(({ node }) => <WebCardView url={String(node.attrs.url)} />),
  liveBlock: view(({ node }) => <LiveBlock live={node.attrs.live as LiveKind} />),
  diagramEmbed: view(({ node }) => (
    <DiagramEmbed id={String(node.attrs.target)} name={String(node.attrs.name)} />
  )),
  pageCard: view(({ node }) => (
    <PageCard
      id={String(node.attrs.target)}
      name={String(node.attrs.name)}
      size={node.attrs.size as PageCardSize}
    />
  )),
  rawBlock: view(({ node }) => {
    const text = String(node.attrs.text);
    const raw = node.attrs.raw as RawKind;
    if (raw === 'diagram') return <DiagramBlock text={text} />;
    if (raw === 'ink') return isOverInk(text) ? <InkOver text={text} /> : <InkBlock text={text} />;
    return <RawBlock text={text} raw={raw} />;
  }),
};

const PAGE_LINK = /\[\[(file|folder|area|presentation):([0-9a-f-]{36})\|([^\]\n}]+)\]\]$/;
const DIAGRAM_LINE = /^\[\[file:([0-9a-f-]{36})\|([^\]\n}]+\.diagram)\]\]$/;

/** Whether what is typed up to `to` is all there is on the page, in the heading it began with. */
const startsEmptyPage = ($from: ResolvedPos, to: number) =>
  $from.doc.childCount === 1 &&
  $from.depth === 1 &&
  $from.parent.type.name === 'heading' &&
  $from.parentOffset === 0 &&
  to === $from.end();

/**
 * „- “, „1. “, „[ ] “ typed first on an empty page: the list. The page begins with a heading
 * (`emptyPage`), and no list takes one in – Tiptap's own rules, after this one, leave it a heading.
 */
const FirstLineLists = Extension.create({
  name: 'firstLineLists',
  // Before Tiptap's: one that does not fit has taken the mark out of the change already.
  priority: 1000,
  addInputRules() {
    const { nodes } = this.editor.schema;
    const list = (find: RegExp, type: NodeType, attrs: (match: RegExpMatchArray) => object) =>
      new InputRule({
        find,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if (!startsEmptyPage($from, range.to)) return null;
          const item = type.contentMatch.defaultType!;
          const { tr } = state;
          tr.replaceWith(
            $from.before(),
            $from.after(),
            type.create(null, item.create(attrs(match), nodes.paragraph!.create())),
          );
          tr.setSelection(TextSelection.create(tr.doc, $from.before() + 3));
        },
      });
    return [
      list(/^\s*[-+*]\s$/, nodes.bulletList!, () => ({})),
      list(/^1\.\s$/, nodes.orderedList!, () => ({})),
      list(/^\s*\[([ x])?\]\s$/, nodes.taskList!, (match) => ({ checked: match[1] === 'x' })),
    ];
  },
});

/** The blocks Markdown's way of typing makes beyond Tiptap's own (headings, lists, quotes …). */
const PageInputRules = Extension.create({
  name: 'pageInputRules',
  addInputRules() {
    const { schema } = this.editor;
    const { nodes, marks } = schema;
    const wholeLine = (find: RegExp, make: (match: RegExpMatchArray) => PMNode | null) =>
      new InputRule({
        find,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          const line = $from.parent.type === nodes.paragraph || startsEmptyPage($from, range.to);
          if (!line || blockDepth($from) !== $from.depth) return null;
          const node = make(match);
          if (!node) return null;
          state.tr.replaceWith($from.before(), $from.after(), node);
        },
      });
    return [
      // A diagram's link alone on its line: the diagram, drawn (anywhere else it stays a link).
      wholeLine(DIAGRAM_LINE, (match) =>
        nodes.diagramEmbed!.create({ target: match[1], name: match[2] }),
      ),
      // `{{dateien}}` and the other live blocks.
      wholeLine(/^\{\{\s*([a-zäöü]+)\s*\}\}$/, (match) =>
        isLiveKind(match[1] ?? '') ? nodes.liveBlock!.create({ live: match[1] }) : null,
      ),
      // `[[file:id|Name]]` – as the agents write a file.
      new InputRule({
        find: PAGE_LINK,
        handler: ({ state, range, match }) => {
          state.tr.replaceWith(
            range.from,
            range.to,
            nodes.pageLink!.create({ kind: match[1], target: match[2], name: match[3]!.trim() }),
          );
        },
      }),
      // A web address in a sentence: its chip at the space after it – never in a link's words.
      new InputRule({
        find: new RegExp(`(?:<(https?:\\/\\/[^\\s<>]+)>|(${WEB_URL})) $`),
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.spec.code) return null;
          if (state.doc.rangeHasMark(range.from, range.to, marks.link!)) return null;
          if (state.doc.rangeHasMark(range.from, range.to, marks.code!)) return null;
          const chip = nodes.webChip!.create({ url: match[1] ?? match[2], pointy: !!match[1] });
          state.tr.replaceWith(range.from, range.to, [chip, schema.text(' ')]);
        },
      }),
    ];
  },
});

/** Told on the page's element (`view.dom`) by Esc and ⌘↵ on a typable page: keep the text, let
 * go of the caret, „Ansehen“ again (`PageEditor`). */
export const PAGE_DONE = 'page-done';

/**
 * The page's own keys and clicks: Esc and ⌘↵ put the tool down (after the slash menu's, which
 * stands first), ⌘V of a web address makes a link, card or chip, a link in the text opens – in
 * „Ansehen“ by a click, while typing by ⌘-click –, a ```mermaid flowchart typed is drawn.
 */
const PageKeys = Extension.create({
  name: 'pageKeys',
  priority: 50,
  addKeyboardShortcuts() {
    const done = () => {
      if (!this.editor.isEditable) return false;
      this.editor.view.dom.dispatchEvent(new CustomEvent(PAGE_DONE));
      return true;
    };
    return { Escape: done, 'Mod-Enter': done };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('page-paste-web'),
        props: {
          handlePaste: (view, event) => {
            const data = event.clipboardData;
            const text = data?.getData('text/plain').trim() ?? '';
            if (!/^https?:\/\/\S+$/i.test(text) || data?.files.length) return false;
            const tr = pasteWebAddress(view.state, text);
            if (!tr) return false;
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
      diagramTurn(typedHere),
    ];
  },
});

interface PageEditorSetup {
  doc: Y.Doc;
  awareness: Awareness;
  user: PageUser | null;
  placeholder: string;
}

/** Carets of the others: their colour (a theme's, `accentColor`), their name over it. */
function caret(user: { name?: string; tone?: string }) {
  const color = accentColor((user.tone ?? 'blue') as Parameters<typeof accentColor>[0]);
  const element = document.createElement('span');
  element.className = 'page-caret';
  element.style.setProperty('--caret', color);
  const label = document.createElement('span');
  label.className = 'page-caret-name';
  label.textContent = user.name ?? '';
  element.append(label);
  return element;
}

export function pageEditorExtensions(setup: PageEditorSetup): AnyExtension[] {
  const drawn = PAGE_EXTENSIONS.map((extension) => {
    const draw = VIEWS[extension.name];
    return draw ? extension.extend({ addNodeView: () => draw }) : extension;
  });
  return [
    ...drawn,
    Collaboration.configure({ document: setup.doc, field: PAGE_FIELD }),
    CollaborationCaret.configure({
      provider: { awareness: setup.awareness },
      user: setup.user ?? {},
      render: caret,
      selectionRender: (user: { tone?: string }) => ({
        class: 'page-caret-selection',
        style: `--caret: ${accentColor((user.tone ?? 'blue') as Parameters<typeof accentColor>[0])}`,
      }),
    }),
    Placeholder.configure({ placeholder: setup.placeholder, showOnlyCurrent: false }),
    Gapcursor,
    FirstLineLists,
    PageInputRules,
    InkKeeper,
    PageSteps,
    PageKeys,
  ];
}
