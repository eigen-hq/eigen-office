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
import { ListBox, ListBoxHeader, ListBoxItem, ListBoxSection } from '@/components/ui/list-box';
import { Popover } from '@/components/ui/popover';
import { keepPos, placeBlock } from '../lib/blocks';
import { holdTyping, typeHeld } from '../lib/type-ahead';
import { usePageHost, type PageHost, type PageTarget } from './PageHost';
import {
  CalendarBlankIcon,
  CheckCircleIcon,
  CodeIcon,
  FileTextIcon,
  FolderOpenIcon,
  InfoIcon,
  LinkIcon,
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
import { t } from '@/lib/i18n';

/*
 * „/“ at the start of a line or after a space, on a page one may change: the blocks a page has, filtered by
 * what is typed after it (Notion's slash menu). Picked, the line becomes that block – or the block
 * goes in under it (a divider, a live block); „Seite“ makes a page beside this one, links it and
 * opens it to be written, „Seite verlinken“ goes on with „[[“. That, also typed by itself, lists what is
 * there to link – notes, pages, the areas' own pages (the user, 2026-12-28) –, filtered as one types;
 * picked, the link stands in the text. The list is React Aria's
 * ListBox in an Autocomplete whose field is the page itself (`AutocompleteEditor`): ↑ ↓ move the pick
 * while the caret stays in the text, ↵ or ⇥ takes it, Esc closes it.
 */

interface Ctx {
  editor: Editor;
  host: PageHost;
  /** Where the menu was opened (the line it stood in). */
  at: number;
  /** Goes to a place of the app (a page just made, to write it). */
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

/** A block made after a wait (a page), at the menu's line however the page changed. */
function placeLater(editor: Editor, at: () => number, node: PMNode) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(placeBlock(editor.state.tr, at(), node, true));
}

const LIVE: { kind: LiveKind; label: string; icon: PhosphorIcon; words: string }[] = [
  {
    kind: 'unterseiten',
    label: t('Seitenübersicht'),
    icon: FileTextIcon,
    words: 'seiten unterseiten pages liste inhalt',
  },
  { kind: 'dateien', label: t('Dateien'), icon: FolderOpenIcon, words: 'files ordner' },
  { kind: 'aufgaben', label: t('Aufgaben'), icon: CheckCircleIcon, words: 'todos tasks' },
  { kind: 'personen', label: t('Personen'), icon: UsersIcon, words: 'people team mitglieder' },
  {
    kind: 'termine',
    label: t('Termine'),
    icon: CalendarBlankIcon,
    words: 'kalender calendar events',
  },
];

function options(): SlashOption[] {
  const run = (label: string, glyph: PhosphorIcon, words: string, act: (ctx: Ctx) => void) => ({
    label,
    glyph,
    words,
    run: act,
  });
  return [
    run(t('Text'), TextTIcon, 'absatz paragraph', ({ editor }) =>
      editor.chain().focus().setParagraph().run(),
    ),
    run(t('Überschrift 1'), TextHOneIcon, 'h1 heading titel', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 1 }).run(),
    ),
    run(t('Überschrift 2'), TextHOneIcon, 'h2 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 2 }).run(),
    ),
    run(t('Überschrift 3'), TextHOneIcon, 'h3 heading', ({ editor }) =>
      editor.chain().focus().setHeading({ level: 3 }).run(),
    ),
    run(t('Aufzählung'), ListBulletsIcon, 'liste bullet ul', ({ editor }) =>
      editor.chain().focus().toggleBulletList().run(),
    ),
    run(t('Nummerierung'), ListNumbersIcon, 'liste numbered ol', ({ editor }) =>
      editor.chain().focus().toggleOrderedList().run(),
    ),
    run(t('Checkliste'), ListChecksIcon, 'todo aufgabe check', ({ editor }) =>
      editor.chain().focus().toggleTaskList().run(),
    ),
    run(t('Zitat'), QuotesIcon, 'quote', ({ editor }) =>
      editor.chain().focus().toggleBlockquote().run(),
    ),
    run(t('Hinweis'), InfoIcon, 'callout note box', ({ editor }) =>
      editor.chain().focus().setNode('callout', { tone: 'NOTE' }).run(),
    ),
    run(t('Code'), CodeIcon, 'codeblock', ({ editor }) =>
      editor.chain().focus().setCodeBlock().run(),
    ),
    run(
      t('Trennlinie'),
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
    run(t('Seite'), FileTextIcon, 'page unterseite neu', ({ editor, host, at, open }) => {
      const place = keepPos(editor, at);
      const { nodes } = editor.schema;
      // What is typed from now on is the new page's.
      const held = holdTyping();
      void host.createPage(t('Neue Seite')).then((page) => {
        if (!page) {
          if (!editor.isDestroyed) typeHeld(editor.view, held);
          return;
        }
        held.page = page.id;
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
    run(t('Seite verlinken'), LinkIcon, 'link notiz startseite bereich verweis', ({ editor }) => {
      editor.view.dispatch(editor.state.tr.insertText('[['));
      editor.view.focus();
    }),
  ];
}

const OPTIONS = options();

/** What is typed before the caret to open a list: which one, where it begins and what follows. */
interface Found {
  list: 'blocks' | 'pages';
  from: number;
  query: string;
}

/** „/…“ or „[[…“ typed before the caret. */
function typedBefore(editor: Editor): Found | null {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return null;
  const $at = selection.$from;
  if (!$at.parent.isTextblock || $at.parent.type.spec.code) return null;
  const before = $at.parent.textBetween(0, $at.parentOffset, undefined, '￼');
  const link = /\[\[([^\n[\]|￼]{0,60})$/.exec(before);
  if (link) return { list: 'pages', from: $at.pos - link[0].length, query: link[1]! };
  const match = /(?:^|\s)\/([^\n/￼]{0,24})$/.exec(before);
  if (!match) return null;
  return { list: 'blocks', from: $at.pos - match[1]!.length - 1, query: match[1]! };
}

/** As many of a group as one looks through; more are found by typing. */
const GROUP_SHOWN = 30;

/** Those with every word typed in their title or place, by group – titles that begin so first. */
function targetsSaying(targets: readonly PageTarget[], query: string) {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const groups = new Map<string, PageTarget[]>();
  for (const target of targets) {
    const said = `${target.title} ${target.place ?? ''}`.toLowerCase();
    if (!words.every((word) => said.includes(word))) continue;
    groups.set(target.group, [...(groups.get(target.group) ?? []), target]);
  }
  const begins = (target: PageTarget) => Number(target.title.toLowerCase().startsWith(q));
  return [...groups].map(([group, found]) => ({
    group,
    found: found.sort((one, other) => begins(other) - begins(one)).slice(0, GROUP_SHOWN),
  }));
}
const targetKey = (target: PageTarget) => `${target.kind}:${target.id}`;

/**
 * The page's text (`children`, the editor) with its „/“ and „[[“ lists: the keys go to the list before the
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
  const [found, setFound] = useState<Found | null>(null);
  // Esc closed it: not again for this „/“ (typing on after it opens nothing).
  const dismissed = useRef<number | null>(null);
  const shown = useMemo(() => {
    const q = (found?.query ?? '').trim().toLowerCase();
    if (!q) return OPTIONS;
    // The block named so first („/Seite“ makes a page, not the list „Seiten“), then those it begins.
    const rank = (option: SlashOption) => {
      const label = option.label.toLowerCase();
      return label === q ? 0 : label.startsWith(q) ? 1 : 2;
    };
    return OPTIONS.filter((option) =>
      `${option.label} ${option.words}`.toLowerCase().includes(q),
    ).sort((one, other) => rank(one) - rank(other));
  }, [found?.query]);
  const linking = found?.list === 'pages';
  const linkable = useMemo(
    () => (found?.list === 'pages' ? targetsSaying(host.targets, found.query) : []),
    [found, host.targets],
  );
  const open = enabled && found !== null && (linking ? linkable : shown).length > 0;

  useEffect(() => {
    const follow = () => {
      const next = editor.isEditable && editor.view.hasFocus() ? typedBefore(editor) : null;
      if (next && dismissed.current === next.from) return setFound(null);
      if (!next) dismissed.current = null;
      setFound((was) =>
        was?.from === next?.from && was?.query === next?.query && was?.list === next?.list
          ? was
          : next,
      );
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
    const now = typedBefore(editor) ?? found;
    if (!now) return;
    setFound(null);
    const { state } = editor;
    editor.view.dispatch(state.tr.delete(now.from, state.selection.from));
    option.run({ editor, host, at: now.from, open: (href) => void navigate(href) });
  };

  /** The „[[…“ becomes the link. */
  const link = ({ kind, id, name }: PageTarget) => {
    const now = typedBefore(editor) ?? found;
    if (!now) return;
    setFound(null);
    const { state } = editor;
    const node = editor.schema.nodes.pageLink!.create({ kind, target: id, name });
    editor.view.dispatch(state.tr.replaceWith(now.from, state.selection.from, node));
    editor.view.focus();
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
              key={`${found?.list} ${found?.query}`}
              className="max-h-[inherit] overflow-y-auto"
              ref={list}
              aria-label={linking ? t('Seiten und Notizen') : t('Blöcke')}
              autoFocus="first"
              shouldFocusWrap
              onAction={(key) => {
                if (linking) {
                  const target = linkable
                    .flatMap((each) => each.found)
                    .find((each) => targetKey(each) === key);
                  if (target) link(target);
                  return;
                }
                const option = shown.find((one) => one.label === key);
                if (option) choose(option);
              }}
            >
              {linking
                ? linkable.map(({ group, found: targets }) => (
                    <ListBoxSection key={group} id={group}>
                      <ListBoxHeader>{group}</ListBoxHeader>
                      {targets.map((target) => (
                        <ListBoxItem
                          key={targetKey(target)}
                          id={targetKey(target)}
                          textValue={target.title}
                        >
                          {target.mark}
                          <span className="min-w-0 flex-1 truncate">{target.title}</span>
                          {target.place && (
                            <span className="max-w-1/2 truncate text-xs text-muted-foreground">
                              {target.place}
                            </span>
                          )}
                        </ListBoxItem>
                      ))}
                    </ListBoxSection>
                  ))
                : shown.map((option) => (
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
