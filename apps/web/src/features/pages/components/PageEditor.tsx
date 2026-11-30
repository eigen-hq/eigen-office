import type { WriterOpened, WriterStep } from '@slider/shared';
import { CheckListPlugin } from '@lexical/react/LexicalCheckListPlugin';
import { ClickableLinkPlugin } from '@lexical/react/LexicalClickableLinkPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { TabIndentationPlugin } from '@lexical/react/LexicalTabIndentationPlugin';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import { mergeRegister } from '@lexical/utils';
import {
  $setSelection,
  BLUR_COMMAND,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type EditorThemeClasses,
} from 'lexical';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { documentLiveUrl, fetchDocument, sendDocumentEdit, writerKeys } from '@/lib/api/writer';
import { isTextTarget, tabStep } from '@/lib/dom';
import { PageCodec } from '../lib/codec';
import { INK_READ_TAG } from '../lib/ink-read';
import { NOTHING_HELD, PEN_TOOLS, penState, setPen, subscribePen } from '../lib/pen';
import { PageSync, type PageSyncState } from '../lib/sync';
import { PAGE_NODES, PAGE_TRANSFORMERS } from '../lib/transformers';
import { DiagramPlugin } from './DiagramBlock';
import { FormatBar } from './FormatBar';
import { InAppLinks } from './InAppLinks';
import { InkPalette } from './InkPalette';
import { InkReader } from './InkReader';
import { usePageHost } from './PageHost';
import { PenCatcher } from './PenCatcher';
import { SlashMenu } from './SlashMenu';
import { usePageScale } from './usePageScale';
import { WebLinkBar } from './WebLinkBar';
import './page.css';

/*
 * A page: a Markdown file in Cloud, shown as Notion shows a page. Its tools stand in the row under
 * the title (`tools`) for whoever may change the file, and the tool in hand is the only mode:
 * „Ansehen“ (as a page opens) reads – a click selects words, follows a link, nothing else;
 * „Schreiben“ makes the same page typable where it stands: nothing moves, nothing appears around it
 * but the caret, the slash menu („/“), the format bar over selected words and the bar over a picked
 * web address; Esc and ⌘↵ go back to „Ansehen“. Stift, Marker, Radierer and Lasso draw on the
 * typable page. A page just made, and a place's Startseite no one wrote yet, open with „Schreiben“
 * in hand. Who may only read gets „Ansehen“, no tools. What is typed is in the file 600 ms later,
 * or as „Ansehen“ is taken or the caret leaves the page (`sync.ts`) – only what changed; opening,
 * reading, picking a tool, leaving write nothing. Someone else's typing comes in as it is saved.
 */

const THEME: EditorThemeClasses = {
  paragraph: 'page-p',
  heading: {
    h1: 'page-h1',
    h2: 'page-h2',
    h3: 'page-h3',
    h4: 'page-h4',
    h5: 'page-h4',
    h6: 'page-h4',
  },
  quote: 'page-quote',
  list: {
    ul: 'page-ul',
    ol: 'page-ol',
    listitem: 'page-li',
    listitemChecked: 'page-li-check page-li-checked',
    listitemUnchecked: 'page-li-check',
    nested: { listitem: 'page-li-nested' },
    checklist: 'page-checklist',
  },
  link: 'page-anchor',
  code: 'page-code',
  hr: 'page-rule',
  hrSelected: 'page-picked',
  text: {
    bold: 'page-bold',
    italic: 'page-italic',
    underline: 'page-underline',
    strikethrough: 'page-strike',
    underlineStrikethrough: 'page-underline page-strike',
    code: 'page-inline-code',
  },
};

type LiveEvent = { type: 'step'; step: WriterStep } | { type: 'restored' } | { type: string };

const RECONNECT_MS = 3000;

export interface PageEditorProps {
  /**
   * The page; `null` for a place's Startseite no one wrote yet – typable all the same, its file
   * made as it is first typed in (`onTyped`). Given its file then, the editor goes on as it is:
   * what was typed meanwhile stays and is sent, the caret stays where it is (`PageSync.adopt`).
   */
  opened: WriterOpened | null;
  /** Its name for a screen reader while there is no file (`opened` null). */
  label?: string;
  /** Where the drawing tools stand – the row under the title (`PageRow`). */
  tools?: HTMLElement | null;
  /** Just made: „Schreiben“ in hand and the caret in it at once. */
  fresh?: boolean;
  /** Told as the page turns typable („Schreiben“ or a drawing tool) and back („Ansehen“). */
  onWriting?: (writing: boolean) => void;
  /** The page without a file typed in (each change until it has one): what stands in it now, as Markdown. */
  onTyped?: (markdown: () => string) => void;
  onSync?: (state: PageSyncState) => void;
  /** Shown in an empty page. */
  placeholder?: string;
}

/** The editor's key while the page has no file. */
const NO_FILE = 'new';

/** Opened with „Schreiben“ in hand: a page just made, a Startseite no one wrote yet. */
const writesAtOnce = ({ opened, fresh = false }: PageEditorProps) =>
  opened ? opened.document.permissions.canEdit && fresh : true;

export function PageEditor(props: PageEditorProps) {
  const id = props.opened?.document.id ?? NO_FILE;
  // Begun without a file: the same editor once it has one.
  const [began] = useState(id);
  return (
    <LexicalComposer
      key={began === NO_FILE ? NO_FILE : id}
      initialConfig={{
        namespace: `page-${id}`,
        nodes: PAGE_NODES,
        theme: THEME,
        // „Ansehen“ as it opens – „Schreiben“ from the first paint for a page just made and for one
        // without a file yet (only who may write there is shown it to type in).
        editable: writesAtOnce(props),
        onError: (error) => {
          console.error(error);
        },
      }}
    >
      <PageBody {...props} />
    </LexicalComposer>
  );
}

function PageBody(props: PageEditorProps) {
  const { opened, label, tools, fresh = false, onTyped, onSync, onWriting, placeholder } = props;
  const [editor] = useLexicalComposerContext();
  const host = usePageHost();
  const sync = useRef<PageSync | null>(null);
  /** Typed in before its file was there: taken over once it is (`adopt`), not read anew. */
  const typedBefore = useRef(false);
  const frame = useRef<HTMLDivElement>(null);
  const { pan, fit, sheet } = usePageScale(frame);
  const queryClient = useQueryClient();
  const id = opened?.document.id ?? NO_FILE;
  const canEdit = opened ? opened.document.permissions.canEdit : true;
  const editing = useLexicalEditable();

  const onState = useEffectEvent((state: PageSyncState) => onSync?.(state));
  const onRefused = useEffectEvent((message: string) => host.notify(message, 'danger'));
  const typed = useEffectEvent((markdown: () => string) => onTyped?.(markdown));

  // ── The file and the editor ───────────────────────────────────────────────
  useEffect(() => {
    if (!opened) {
      typedBefore.current = true;
      // No file yet: nothing to send – a change asks for one, with what stands by then.
      const codec = new PageCodec();
      const markdown = () =>
        editor
          .getEditorState()
          .read(() => codec.$lines())
          .map((line) => line.text)
          .join('\n');
      return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
        if (dirtyElements.size > 0 || dirtyLeaves.size > 0) typed(markdown);
      });
    }
    const page = new PageSync(editor, opened.content, {
      send: (input) => sendDocumentEdit(id, input),
      refetch: () => fetchDocument(id).then((fresh) => fresh.content),
      onState,
      onRefused,
    });
    sync.current = page;
    const adopting = typedBefore.current;
    typedBefore.current = false;
    if (!adopting) page.load();
    const off = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, tags }) => {
      // What a drawing says, read on the device (`InkReader`), is sent for who may only read too.
      if (tags.has('page-load') || (!editor.isEditable() && !tags.has(INK_READ_TAG))) return;
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
      page.changed();
    });
    if (adopting) page.adopt();
    const leave = () => page.flush();
    window.addEventListener('pagehide', leave);
    return () => {
      off();
      window.removeEventListener('pagehide', leave);
      page.dispose();
      sync.current = null;
    };
    // The file read once per page: what comes after comes as steps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, id]);

  // ── Ansehen and Schreiben: the tool in hand ───────────────────────────────
  useEffect(() => {
    // A page opens with „Ansehen“ in hand (a page just made, a Startseite not written yet with
    // „Schreiben“); the pens keep their colours and sizes.
    setPen({ tool: writesAtOnce(props) ? 'select' : 'view', held: NOTHING_HELD });
    // Just made: the caret in it at once. Any other page opens without one, as it reads.
    if (canEdit && fresh) editor.focus();
    // Any tool but „Ansehen“ makes the page typable – for who may change it.
    const follow = () => {
      const writing = canEdit && penState().tool !== 'view';
      if (writing === editor.isEditable()) return;
      editor.setEditable(writing);
      // Back to „Ansehen“: what was typed goes now, not 600 ms later.
      if (!writing) sync.current?.flush();
      // „Schreiben“ from „Ansehen“: the caret in the page at once, as the old Bearbeiten – not
      // for the Pencil's stroke (it takes „Schreiben“ itself), nor for a drawing tool.
      else if (penState().tool === 'select' && !penState().start) editor.focus();
    };
    const off = subscribePen(follow);
    return () => {
      off();
      // What the lasso holds is this page's: let go as it closes; the next page opens in „Ansehen“.
      setPen({ tool: 'view', held: NOTHING_HELD });
    };
    // Once per page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);
  const writing = useEffectEvent((now: boolean) => onWriting?.(now));
  useEffect(() => editor.registerEditableListener(writing), [editor]);

  // Esc, ⌘↵: nothing picked, no caret – a picked block let go too – and „Ansehen“ again.
  const deselect = useEffectEvent(() => {
    sync.current?.flush();
    editor.update(() => $setSelection(null), { discrete: true });
    editor.blur();
    setPen({ tool: 'view' });
  });
  useEffect(
    () =>
      mergeRegister(
        // The caret leaves the page: what is typed goes now, not 600 ms later.
        editor.registerCommand(
          BLUR_COMMAND,
          () => {
            sync.current?.flush();
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
        // Esc and ⌘↵ keep the text, let go of the caret and go back to „Ansehen“ (as Figma puts a
        // tool down). Above RichText's own Esc, below the slash menu's (NORMAL): an open menu
        // closes first.
        editor.registerCommand(
          KEY_ESCAPE_COMMAND,
          () => {
            if (!editor.isEditable()) return false;
            deselect();
            return true;
          },
          COMMAND_PRIORITY_LOW,
        ),
        editor.registerCommand(
          KEY_ENTER_COMMAND,
          (event) => {
            if (!event || !(event.metaKey || event.ctrlKey) || !editor.isEditable()) return false;
            event.preventDefault();
            deselect();
            return true;
          },
          COMMAND_PRIORITY_HIGH,
        ),
      ),
    [editor],
  );
  // The keys with the caret outside the text (reading, the Pencil drew, a tool was picked): V and T
  // take „Ansehen“ and „Schreiben“ (as Reader's „Auswählen (V)“ and „Text (T)“), Tab steps through
  // the tools (as the viewer's „Werkzeuge (Tab wechselt)“), ⌘Z and ⇧⌘Z go back and forth on a
  // typable page, Esc puts the tool down – „Ansehen“ again, once nothing is held (the lasso lets go
  // first, `PenCatcher`) and no panel beside the page took it.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTextTarget(event.target)) return;
      // A dialog open answers its own keys, a panel beside the page (focus in it) its own.
      if (document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('aside, [role="dialog"]')) return;
      const root = editor.getRootElement();
      const editable = editor.isEditable();
      if (editable && root && event.target instanceof Node && root.contains(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const step = tabStep(event);
      if (step) {
        event.preventDefault();
        const at = PEN_TOOLS.indexOf(penState().tool);
        setPen({ tool: PEN_TOOLS[(at + step + PEN_TOOLS.length) % PEN_TOOLS.length]! });
      } else if (!mod && !event.altKey && !event.shiftKey && (key === 'v' || key === 't')) {
        event.preventDefault();
        setPen({ tool: key === 'v' ? 'view' : 'select' });
      } else if (event.key === 'Escape' && !mod) {
        // A panel listening on the window too (the side bar, a preview) closes first, heard
        // before this or after.
        window.setTimeout(() => {
          const { tool, held } = penState();
          if (!event.defaultPrevented && tool !== 'view' && held.size === 0) {
            setPen({ tool: 'view' });
          }
        });
      } else if (editable && mod && !event.altKey && (key === 'z' || key === 'y')) {
        event.preventDefault();
        const redo = key === 'y' || event.shiftKey;
        editor.dispatchCommand(redo ? REDO_COMMAND : UNDO_COMMAND, undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, canEdit]);

  // ── The others ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (id === NO_FILE) return;
    let source: EventSource | null = null;
    let timer = 0;
    let down = false;
    let closed = false;
    const open = () => {
      const stream = new EventSource(documentLiveUrl(id), { withCredentials: true });
      source = stream;
      stream.addEventListener('open', () => {
        if (!down) return;
        down = false;
        void sync.current?.resync();
      });
      stream.addEventListener('document', (message) => {
        const event = JSON.parse((message as MessageEvent<string>).data) as LiveEvent;
        if (event.type === 'step' && 'step' in event) sync.current?.remote(event.step);
        else if (event.type === 'restored') void sync.current?.resync();
        // The AI began or ended on a comment: how it went is read anew.
        else if (event.type === 'comments') {
          void queryClient.invalidateQueries({ queryKey: writerKeys.aiProposals(id) });
        }
      });
      stream.addEventListener('error', () => {
        down = true;
        if (stream.readyState === EventSource.CLOSED && !closed) {
          timer = window.setTimeout(open, RECONNECT_MS);
        }
      });
    };
    open();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      source?.close();
    };
  }, [id, queryClient]);

  const name = opened?.document.title ?? label ?? 'Seite';
  const hint = placeholder ?? 'Schreib etwas oder „/“ für Blöcke';
  return (
    <div ref={frame} className="page-frame" data-editing={editing || undefined}>
      <div ref={pan} className="page-pan">
        <div ref={fit} className="page-fit">
          <div ref={sheet} className="page-sheet">
            <RichTextPlugin
              contentEditable={
                <ContentEditable
                  className="page-body"
                  aria-label={name}
                  aria-placeholder={hint}
                  placeholder={(isEditable) =>
                    isEditable ? <div className="page-placeholder">{hint}</div> : null
                  }
                />
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
          </div>
        </div>
      </div>
      <HistoryPlugin />
      <ListPlugin />
      <CheckListPlugin />
      <TabIndentationPlugin />
      <InAppLinks />
      <ClickableLinkPlugin />
      {/* The format bar's „Link“ (`TOGGLE_LINK_COMMAND`) – without it the button made nothing. */}
      <LinkPlugin />
      <MarkdownShortcutPlugin transformers={PAGE_TRANSFORMERS} />
      <PenCatcher onEdit={canEdit ? () => setPen({ tool: 'select' }) : undefined} />
      {canEdit && <InkReader />}
      {editing && <SlashMenu />}
      {editing && <DiagramPlugin />}
      {editing && <FormatBar />}
      {editing && <WebLinkBar />}
      {/* The drawing tools in the row under the title: the editor's own, put there by a portal. */}
      {canEdit && tools && createPortal(<InkPalette />, tools)}
    </div>
  );
}
