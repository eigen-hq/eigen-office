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
  type EditorThemeClasses,
} from 'lexical';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';
import { documentLiveUrl, fetchDocument, sendDocumentEdit, writerKeys } from '@/lib/api/writer';
import { INK_READ_TAG } from '../lib/ink-read';
import { penState } from '../lib/pen';
import { PageSync, type PageSyncState } from '../lib/sync';
import { PAGE_NODES, PAGE_TRANSFORMERS } from '../lib/transformers';
import { PageAgent } from './PageAgent';
import { DiagramPlugin } from './DiagramBlock';
import { FormatBar } from './FormatBar';
import { InAppLinks } from './InAppLinks';
import { InkReader } from './InkReader';
import { usePageHost } from './PageHost';
import { PenCatcher } from './PenCatcher';
import { SlashMenu } from './SlashMenu';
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

/** The page's own width (px): its lines break the same on every screen. */
const PAGE_WIDTH = 800;
/** Wider room shows it larger, but not beyond this. */
const MAX_SCALE = 1.25;

/**
 * The fixed page scaled to the room it has: the sheet stays PAGE_WIDTH wide inside (same line
 * breaks everywhere) and is drawn at `scale` – a transform, not `zoom` (iOS Safari wraps zoomed
 * text anew). Its box outside takes the scaled size, so the page under it flows as before. What
 * lies over the page at its own size (a drawing's tools, `InkRail`) hangs outside the sheet.
 */
function usePageScale(frame: RefObject<HTMLDivElement | null>) {
  const fit = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = frame.current;
    const box = fit.current;
    const page = sheet.current;
    if (!room || !box || !page) return;
    const measure = () => {
      const scale = Math.min(MAX_SCALE, room.clientWidth / PAGE_WIDTH) || 1;
      page.style.transform = `scale(${scale})`;
      box.style.width = `${PAGE_WIDTH * scale}px`;
      box.style.height = `${page.offsetHeight * scale}px`;
    };
    measure();
    // Set in the next frame: the frame's own height follows the box (no resize loop).
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    });
    observer.observe(room);
    observer.observe(page);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameId);
    };
  }, [frame]);
  return { fit, sheet };
}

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
  const { fit, sheet } = usePageScale(frame);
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
    // Bearbeiten: room under the last line for the agent bar floating over it.
    <div
      ref={frame}
      className={editing && canAsk ? 'page-frame pb-32' : 'page-frame'}
      data-editing={editing || undefined}
    >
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
        <PageAgent editor={editor} sync={sync} document={opened.document} frame={frame} />
      )}
    </div>
  );
}
