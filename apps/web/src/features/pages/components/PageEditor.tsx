import type { Author, WriterOpened } from '@slider/shared';
import {
  backgroundOfY,
  fileOfY,
  setBackgroundY,
  watchBackgroundY,
  type PageBackground,
} from '@slider/shared/page';
import { useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { useMe } from '@/lib/api';
import { writerKeys } from '@/lib/api/writer';
import { isTextTarget, tabStep } from '@/lib/dom';
import { PageCollab, pageUser, type PageSyncState } from '../lib/collab';
import { watchEditable } from '../lib/ink-edit';
import { heldFor, typeHeld, typesForAnother } from '../lib/type-ahead';
import {
  type PenTool,
  keepPageTool,
  NOTHING_HELD,
  PEN_TOOLS,
  pageTool,
  penState,
  setPen,
  subscribePen,
  usePen,
} from '../lib/pen';
import { BlockHandle } from './BlockHandle';
import { FormatBar } from './FormatBar';
import { InkPalette } from './InkPalette';
import { InkReader } from './InkReader';
import { usePageHost } from './PageHost';
import { typedHere } from '../lib/steps';
import { PAGE_DONE, pageEditorExtensions } from './PageNodes';
import { PenCatcher } from './PenCatcher';
import { SlashMenu } from './SlashMenu';
import { PageEditingContext, PageMayEditContext } from './useBlockPick';
import { usePageScale } from './usePageScale';
import { WebLinkBar } from './WebLinkBar';
import './page.css';
import { overlayOpen } from '@/lib/overlays';
import { t } from '@/lib/i18n';

/*
 * A page: a Markdown file in Cloud, shown as Notion shows a page – typed in by everyone on it at
 * once. While it is open its truth is a Yjs document shared through the server (`lib/collab.ts`),
 * which writes the file from it; the others' carets show where they type. Its tools stand in the
 * row under the title (`tools`) for whoever may change the file, and the tool in hand is the only
 * mode (a page opened again in the tab has the tool it was left with): „Ansehen“ (as a page first
 * opens) reads – a click selects words, follows a link, nothing else;
 * „Schreiben“ makes the same page typable where it stands: nothing moves, nothing appears around it
 * but the caret, the slash menu („/“), the format bar over selected words and the bar over a picked
 * web address; Esc and ⌘↵ go back to „Ansehen“. Stift, Marker, Radierer and Lasso draw on the
 * typable page. A page opens with the tool it was left with in this tab; the first time a page just
 * made, and a place's Startseite no one wrote yet, open with „Schreiben“ in hand. Who may only read gets „Ansehen“, no tools. What is typed goes at once; opening,
 * reading, picking a tool, leaving write nothing.
 */

interface PageEditorProps {
  /**
   * The page; `null` for a place's Startseite no one wrote yet – typable all the same, its file
   * made as it is first typed in (`onTyped`). Given its file then, the editor goes on as it is:
   * what was typed meanwhile stays and becomes the page's document (`PageCollab.adopt`).
   */
  opened: WriterOpened | null;
  /** Its name for a screen reader while there is no file (`opened` null). */
  label?: string;
  /** Where the drawing tools stand – the row under the title (`PageRow`). */
  tools?: HTMLElement | null;
  /** Just made: „Schreiben“ in hand and the caret in it at once. */
  fresh?: boolean;
  /**
   * What the tool it is left with is kept by for the tab (`keepPageTool`): its file, a place's
   * Startseite its place (it has no file before it is written). None: not kept.
   */
  toolKey?: string;
  /** Told as the page turns typable („Schreiben“ or a drawing tool) and back („Ansehen“). */
  onWriting?: (writing: boolean) => void;
  /** The page without a file typed in (each change until it has one): what stands in it now, as Markdown. */
  onTyped?: (markdown: () => string) => void;
  onSync?: (state: PageSyncState) => void;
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
  return <PageBody key={began === NO_FILE ? NO_FILE : id} {...props} />;
}

function PageBody(props: PageEditorProps) {
  const { opened, onSync } = props;
  const host = usePageHost();
  const me = useMe().data?.viewer.author;
  const id = opened?.document.id ?? null;
  const canEdit = opened ? opened.document.permissions.canEdit : true;
  const [collab, setCollab] = useState<PageCollab | null>(null);
  // Bumped as the page's document is first there, or replaced by the server's: drawn anew.
  const [generation, setGeneration] = useState(0);

  const onState = useEffectEvent((state: PageSyncState) => onSync?.(state));
  const about = useEffectEvent(() =>
    opened && me
      ? { workspaceId: opened.document.workspaceId, title: opened.document.title, by: me }
      : null,
  );
  // Asked for anew, the page says that it is gone – nobody types on where nothing is kept.
  const queryClient = useQueryClient();
  const onGone = useEffectEvent(() => {
    if (id) void queryClient.resetQueries({ queryKey: writerKeys.document(id) });
  });
  const onRefused = useEffectEvent((message: string) => host.notify(message, 'danger'));

  // ── The page's document ───────────────────────────────────────────────────
  useEffect(() => {
    const page = new PageCollab(id, {
      canEdit,
      me: null,
      onState,
      onRefused,
      about,
      onGone,
      // There (first, or another lineage): shown, the editor made anew on it.
      onDoc: () => {
        setCollab(page);
        setGeneration((now) => now + 1);
      },
    });
    page.start();
    const leave = () => page.leave();
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) page.back();
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', back);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', back);
      page.dispose();
    };
    // One document per page opened (keyed by it); its file given later is adopted below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The file made for the page typed in without one: the document typed goes to it.
  useEffect(() => {
    if (id && collab) void collab.adopt(id);
  }, [id, collab]);
  useEffect(() => {
    collab?.setMe(canEdit && me ? pageUser(me) : null);
  }, [collab, canEdit, me]);

  // The page's frame, empty until its document is there (nothing to show before).
  if (!collab?.ready) return <div className="page-frame" />;
  return <PageView key={generation} {...props} collab={collab} me={canEdit && me ? me : null} />;
}

function PageView(props: PageEditorProps & { collab: PageCollab; me: Author | null }) {
  const { opened, label, tools, fresh = false, toolKey, onTyped, onWriting, collab, me } = props;
  const navigate = useNavigate();
  const frame = useRef<HTMLDivElement>(null);
  const { pan, fit, sheet, ground } = usePageScale(frame);
  const { doc } = collab;
  const background = useSyncExternalStore(
    useCallback((changed) => watchBackgroundY(doc, changed), [doc]),
    () => backgroundOfY(doc),
  );
  const [sheetElement, setSheetElement] = useState<HTMLDivElement | null>(null);
  useEffect(() => setSheetElement(sheet.current), [sheet]);
  const tool = usePen().tool;
  const canEdit = opened ? opened.document.permissions.canEdit : true;
  // The tool it opens with: the one it was left with in this tab; the first time „Ansehen“ (a page
  // just made, a Startseite not written yet „Schreiben“). A page just made too: a note goes from
  // beside its list to a page of its own as the window narrows, the pen still in hand.
  const [opensWith] = useState<PenTool>(
    () =>
      (toolKey && canEdit ? pageTool(toolKey) : undefined) ??
      (writesAtOnce(props) ? 'select' : 'view'),
  );
  const name = opened?.document.title ?? label ?? t('Seite');
  const hint = t('Schreib etwas oder „/“ für Blöcke');

  const editor = useEditor({
    extensions: pageEditorExtensions({
      doc: collab.doc,
      awareness: collab.awareness,
      user: me ? pageUser(me) : null,
      placeholder: hint,
    }),
    // Typable from the first paint unless it opens in „Ansehen“ (only who may write there is shown
    // it to type in).
    editable: canEdit && opensWith !== 'view',
    editorProps: {
      attributes: { class: 'page-body', 'aria-label': name, 'aria-placeholder': hint },
    },
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
  });
  const [editing, setEditing] = useState(editor.isEditable);

  // Esc, ⌘↵: nothing picked, no caret – a picked block let go too – and „Ansehen“ again.
  useEffect(() => {
    const element = editor.view.dom;
    const done = () => {
      collab.flush();
      editor.commands.blur();
      window.getSelection()?.removeAllRanges();
      setPen({ tool: 'view' });
    };
    element.addEventListener(PAGE_DONE, done);
    return () => element.removeEventListener(PAGE_DONE, done);
  }, [collab, editor]);

  // ── Ansehen and Schreiben: the tool in hand ───────────────────────────────
  // The palette only once this page's tool is in hand: drawn with the last page's „Ansehen“ first,
  // its buttons would fade over to it.
  const [toolSet, setToolSet] = useState(false);
  useEffect(() => {
    // The pens keep their colours and sizes; what the lasso held was the last page's.
    setPen({ tool: opensWith, held: NOTHING_HELD });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the palette waits for the pen store
    setToolSet(true);
    // Just made: the caret in it at once. Any other page opens without one, as it reads.
    if (canEdit && fresh && opensWith === 'select') {
      // Typed since „/Seite“, while it was made and opened.
      const held = opened && heldFor(opened.document.id);
      // The next „/Seite“ picked before this one opened: its words are not this page's.
      if (typesForAnother(held)) editor.commands.setTextSelection(editor.state.doc.content.size);
      else editor.commands.focus('end');
      if (held) typeHeld(editor.view, held);
    }
    // Any tool but „Ansehen“ makes the page typable – for who may change it.
    const follow = () => {
      if (toolKey && canEdit) keepPageTool(toolKey, penState().tool);
      const writing = canEdit && penState().tool !== 'view';
      if (writing === editor.isEditable) return;
      editor.setEditable(writing);
      // Back to „Ansehen“: what was typed goes now.
      if (!writing) collab.flush();
      // „Schreiben“ from „Ansehen“: the caret in the page at once – not for a
      // drawing tool.
      else if (penState().tool === 'select') editor.commands.focus();
    };
    const off = subscribePen(follow);
    return () => {
      off();
      // What the lasso holds is this page's: let go as it closes; the next page takes its own tool.
      setPen({ tool: 'view', held: NOTHING_HELD });
    };
    // Once per page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);
  const writing = useEffectEvent((now: boolean) => {
    setEditing(now);
    onWriting?.(now);
  });
  // Opened typable (the tool it was left with): said once, the title typable too.
  const sayOpened = useEffectEvent(() => onWriting?.(editor.isEditable));
  useEffect(() => {
    sayOpened();
    return watchEditable(editor, writing);
  }, [editor]);

  // The caret leaves the page: what is typed goes now.
  useEffect(() => {
    const leave = () => collab.flush();
    editor.on('blur', leave);
    return () => {
      editor.off('blur', leave);
    };
  }, [editor, collab]);

  // The page without a file: each change asks for one, with what stands by then.
  const typed = useEffectEvent((markdown: () => string) => onTyped?.(markdown));
  useEffect(() => {
    if (opened) return;
    const markdown = () =>
      fileOfY(doc, [])
        .map((line) => line.text)
        .join('\n');
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged && typedHere(transaction)) typed(markdown);
    };
    editor.on('transaction', onTransaction);
    // Its background picked: kept too, so the page is there with it when opened again.
    const offBackground = watchBackgroundY(doc, () => typed(markdown));
    return () => {
      editor.off('transaction', onTransaction);
      offBackground();
    };
  }, [editor, opened, doc]);

  // A link in the text opens – in „Ansehen“ by a click, while typing by ⌘-click: one into the app
  // where one is (as every link in the app), one out of it in a new tab. The links of blocks and
  // chips are their own (`stopEvent`).
  useEffect(() => {
    const root = editor.view.dom;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest('a.page-anchor[href]');
      if (!(anchor instanceof HTMLAnchorElement) || anchor.closest('.page-block, .page-inline'))
        return;
      const mod = event.metaKey || event.ctrlKey;
      if (editor.isEditable && !mod) return;
      event.preventDefault();
      const url = new URL(anchor.href, window.location.href);
      if (url.origin === window.location.origin && !mod && !event.shiftKey) {
        void navigate(url.pathname + url.search + url.hash);
      } else window.open(url.href, '_blank', 'noopener');
    };
    root.addEventListener('click', onClick, true);
    return () => root.removeEventListener('click', onClick, true);
  }, [editor, navigate]);

  // The keys with the caret outside the text (reading, the Pencil drew, a tool was picked): V and T
  // take „Ansehen“ and „Schreiben“, Tab steps through the tools, ⌘Z and ⇧⌘Z go back and forth on a
  // typable page, Esc puts the tool down – „Ansehen“ again, once nothing is held (the lasso lets go
  // first, `PenCatcher`) and no panel beside the page took it.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTextTarget(event.target)) return;
      // A dialog open answers its own keys, a panel beside the page (focus in it) its own.
      if (overlayOpen({ kinds: ['dialog'] })) return;
      if (event.target instanceof Element && event.target.closest('aside, [role="dialog"]')) return;
      const root = editor.view.dom;
      const editable = editor.isEditable;
      if (editable && event.target instanceof Node && root.contains(event.target)) return;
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
        if (key === 'y' || event.shiftKey) editor.commands.redo();
        else editor.commands.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, canEdit]);

  return (
    <div ref={frame} className="page-frame" data-editing={editing || undefined}>
      <div ref={pan} className="page-pan">
        <div ref={ground} aria-hidden className="page-ground" data-ground={background} />
        <div ref={fit} className="page-fit">
          <div ref={sheet} className="page-sheet">
            <PageEditingContext.Provider value={editing}>
              {/* „/“ at a line's start: the blocks to put there, the keys to them first. */}
              <PageMayEditContext.Provider value={canEdit}>
                <SlashMenu editor={editor} enabled={editing}>
                  <EditorContent editor={editor} className="contents" />
                </SlashMenu>
              </PageMayEditContext.Provider>
            </PageEditingContext.Provider>
            {/* The grips beside the blocks while one writes (not with a drawing tool in hand). */}
            {editing && tool === 'select' && <BlockHandle editor={editor} sheet={sheetElement} />}
          </div>
        </div>
      </div>
      <PageTools
        editor={editor}
        editing={editing}
        canEdit={canEdit}
        doc={doc}
        background={background}
        tools={toolSet ? tools : null}
      />
    </div>
  );
}

/** What stands round the page while it is typable, and the drawing tools in the row under the title. */
function PageTools({
  editor,
  editing,
  canEdit,
  doc,
  background,
  tools,
}: {
  editor: Editor;
  editing: boolean;
  canEdit: boolean;
  doc: PageCollab['doc'];
  background: PageBackground;
  tools?: HTMLElement | null;
}) {
  return (
    <>
      <PenCatcher editor={editor} onEdit={canEdit ? () => setPen({ tool: 'pen' }) : undefined} />
      {canEdit && <InkReader editor={editor} />}
      {editing && <FormatBar editor={editor} />}
      {editing && <WebLinkBar editor={editor} />}
      {/* The drawing tools in the row under the title: the editor's own, put there by a portal. */}
      {canEdit &&
        tools &&
        createPortal(
          <InkPalette
            editor={editor}
            background={background}
            onBackground={(next) => setBackgroundY(doc, next)}
          />,
          tools,
        )}
    </>
  );
}
