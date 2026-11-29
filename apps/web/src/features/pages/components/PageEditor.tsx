import type { WriterOpened, WriterStep } from '@slider/shared';
import { CheckListPlugin } from '@lexical/react/LexicalCheckListPlugin';
import { ClickableLinkPlugin } from '@lexical/react/LexicalClickableLinkPlugin';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { TabIndentationPlugin } from '@lexical/react/LexicalTabIndentationPlugin';
import { mergeRegister } from '@lexical/utils';
import {
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type EditorThemeClasses,
} from 'lexical';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';
import { documentLiveUrl, fetchDocument, sendDocumentEdit, writerKeys } from '@/lib/api/writer';
import { isTextTarget, tabStep } from '@/lib/dom';
import { INK_READ_TAG } from '../lib/ink-read';
import { PEN_TOOLS, penState, setPen } from '../lib/pen';
import { PageSync, type PageSyncState } from '../lib/sync';
import { PAGE_NODES, PAGE_TRANSFORMERS } from '../lib/transformers';
import { PageAgent } from './PageAgent';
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
 * A page: a Markdown file in Cloud, read as Notion shows a page. Lesen is how it opens – a click
 * in it selects words, follows a link, nothing else. Bearbeiten (the owner's button) makes the
 * same page typable where it stands: nothing moves, nothing appears around it but the caret, the
 * slash menu („/“), the format bar over selected words and the bar over a picked web address.
 * Esc and ⌘↵ go back to Lesen. What is typed is in the file 600 ms later (`sync.ts`); someone
 * else's typing comes in as it is saved.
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
  opened: WriterOpened;
  editing: boolean;
  /** Esc or ⌘↵ in Bearbeiten: back to Lesen. */
  onDone: () => void;
  /** Bearbeiten from Lesen – the Pencil put down on the page (`PenCatcher`); absent: not to be edited. */
  onEdit?: () => void;
  onSync?: (state: PageSyncState) => void;
  /** Shown in an empty page while it is typed in. */
  placeholder?: string;
}

export function PageEditor(props: PageEditorProps) {
  const id = props.opened.document.id;
  return (
    <LexicalComposer
      key={id}
      initialConfig={{
        namespace: `page-${id}`,
        nodes: PAGE_NODES,
        theme: THEME,
        editable: false,
        onError: (error) => {
          console.error(error);
        },
      }}
    >
      <PageBody {...props} />
    </LexicalComposer>
  );
}

function PageBody({ opened, editing, onDone, onEdit, onSync, placeholder }: PageEditorProps) {
  const [editor] = useLexicalComposerContext();
  const host = usePageHost();
  const sync = useRef<PageSync | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const { pan, fit, sheet } = usePageScale(frame);
  const queryClient = useQueryClient();
  const id = opened.document.id;

  const onState = useEffectEvent((state: PageSyncState) => onSync?.(state));
  const onRefused = useEffectEvent((message: string) => host.notify(message, 'danger'));

  // ── The file and the editor ───────────────────────────────────────────────
  useEffect(() => {
    const page = new PageSync(editor, opened.content, {
      send: (input) => sendDocumentEdit(id, input),
      refetch: () => fetchDocument(id).then((fresh) => fresh.content),
      onState,
      onRefused,
    });
    sync.current = page;
    page.load();
    const off = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, tags }) => {
      // What a drawing says, read on the device (`InkReader`), is sent in Lesen too.
      if (tags.has('page-load') || (!editor.isEditable() && !tags.has(INK_READ_TAG))) return;
      if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
      page.changed();
    });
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

  // ── Lesen and Bearbeiten ──────────────────────────────────────────────────
  useEffect(() => {
    editor.setEditable(editing);
    // Bearbeiten for the Pencil's stroke: no caret, the page stays where it was touched.
    if (editing && !penState().start) editor.focus();
    else sync.current?.flush();
  }, [editor, editing]);

  const done = useEffectEvent(() => onDone());
  useEffect(
    () =>
      mergeRegister(
        // Above RichText's own Esc (it blurs), below the slash menu's (NORMAL): an open menu closes first.
        editor.registerCommand(
          KEY_ESCAPE_COMMAND,
          () => {
            if (!editor.isEditable()) return false;
            done();
            return true;
          },
          COMMAND_PRIORITY_LOW,
        ),
        editor.registerCommand(
          KEY_ENTER_COMMAND,
          (event) => {
            if (!event || !(event.metaKey || event.ctrlKey) || !editor.isEditable()) return false;
            event.preventDefault();
            done();
            return true;
          },
          COMMAND_PRIORITY_HIGH,
        ),
      ),
    [editor],
  );
  // The same keys with the caret outside the text (the Pencil opened Bearbeiten, a drawing tool
  // was picked): Esc and ⌘↵ end Bearbeiten, ⌘Z and ⇧⌘Z go back and forth, Tab steps through
  // the tools (as the viewer's „Werkzeuge (Tab wechselt)“).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !editor.isEditable() || isTextTarget(event.target)) return;
      // A dialog open answers its own keys, a panel beside the page (focus in it) its own.
      if (document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('aside, [role="dialog"]')) return;
      const root = editor.getRootElement();
      if (root && event.target instanceof Node && root.contains(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const step = tabStep(event);
      if (step) {
        event.preventDefault();
        const at = PEN_TOOLS.indexOf(penState().tool);
        setPen({ tool: PEN_TOOLS[(at + step + PEN_TOOLS.length) % PEN_TOOLS.length]! });
      } else if (event.key === 'Escape') {
        // A panel beside the page listening on the window too (the side bar, a preview, an
        // event) closes first, heard before this or after: Bearbeiten ends once none took it.
        window.setTimeout(() => {
          if (!event.defaultPrevented && editor.isEditable()) done();
        });
      } else if (mod && event.key === 'Enter') {
        event.preventDefault();
        done();
      } else if (mod && !event.altKey && (key === 'z' || key === 'y')) {
        event.preventDefault();
        const redo = key === 'y' || event.shiftKey;
        editor.dispatchCommand(redo ? REDO_COMMAND : UNDO_COMMAND, undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor]);

  // ── The others ────────────────────────────────────────────────────────────
  useEffect(() => {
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
        // The AI began or ended on a comment (the agent bar's): how it went is read anew.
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

  const canAsk = opened.document.permissions.canEdit;
  return (
    // Bearbeiten: room under the last line for the drawing tools and the agent bar floating over it.
    <div
      ref={frame}
      className={editing && canAsk ? 'page-frame pb-44' : 'page-frame'}
      data-editing={editing || undefined}
    >
      <div ref={pan} className="page-pan">
        <div ref={fit} className="page-fit">
          <div ref={sheet} className="page-sheet">
            <RichTextPlugin
              contentEditable={
                <ContentEditable
                  className="page-body"
                  aria-label={opened.document.title}
                  aria-placeholder={placeholder ?? 'Schreib etwas oder „/“ für Blöcke'}
                  placeholder={(isEditable) =>
                    isEditable ? (
                      <div className="page-placeholder">
                        {placeholder ?? 'Schreib etwas oder „/“ für Blöcke'}
                      </div>
                    ) : null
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
      <MarkdownShortcutPlugin transformers={PAGE_TRANSFORMERS} />
      <PenCatcher onEdit={onEdit} />
      {canAsk && <InkReader />}
      {editing && <SlashMenu />}
      {editing && <DiagramPlugin />}
      {editing && <FormatBar />}
      {editing && <WebLinkBar />}
      {editing && canAsk && (
        <PageAgent
          editor={editor}
          sync={sync}
          document={opened.document}
          frame={frame}
          tools={<InkPalette />}
        />
      )}
    </div>
  );
}
