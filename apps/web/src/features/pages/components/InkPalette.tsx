import type { AccentColor } from '@slider/shared';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useState } from 'react';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import { SegmentedControl } from '@/components/segmented-control';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';
import { type IconName, Icon } from '@/components/icon';
import { parseInk, strokeKey, type InkColor, type InkStroke } from '../lib/ink';
import { deleteHeld, heldStrokes, INK_EDIT, inkOf, rewriteInk } from '../lib/ink-edit';
import { readStrokesNow, useInkRecognizer } from '../lib/ink-read';
import {
  inkToolOf,
  NOTHING_HELD,
  PEN_TOOLS,
  setPen,
  SIZES,
  usePen,
  type EraserMode,
  type PenTool,
} from '../lib/pen';
import { usePageHost } from './PageHost';
import { Button } from '@/components/ui/button';
import { ColorSwatches } from '@/components/color-swatches';

/*
 * The tools of a page, always there for who may change it – first in the row under its title (as
 * Figma's tool bar, top left): „Ansehen“ (V, in hand as a page opens: it only reads), „Schreiben“
 * (T, the mouse types and selects), Stift, Marker, Radierer, Lasso; Rückgängig and Wiederholen
 * (while the page is typable); the tool's colour and size, the eraser's way, and for what the lasso
 * holds a colour, „Löschen“ and its words as text. Nothing needs a keyboard. One pen for all pages
 * (`lib/pen.ts`).
 */

const TOOL_LOOK: Record<PenTool, { icon: IconName; label: string; key?: string }> = {
  view: { icon: 'visibility', label: 'Ansehen', key: 'V' },
  select: { icon: 'edit', label: 'Schreiben', key: 'T' },
  pen: { icon: 'gesture', label: 'Stift' },
  marker: { icon: 'marker', label: 'Marker' },
  eraser: { icon: 'eraser', label: 'Radierer' },
  lasso: { icon: 'highlightAlt', label: 'Lasso' },
};
/** The tools as a row of choices – the one look every such row has (`SegmentedControl`). */
const TOOLS = PEN_TOOLS.map((tool) => {
  const { icon, label, key } = TOOL_LOOK[tool];
  return { value: tool, icon, label, title: key ? `${label} (${key})` : label, shortcut: key };
});
const COLORS: AccentColor[] = ['red', 'blue', 'green', 'violet', 'yellow'];
const ERASER_MODES = [
  { value: 'stroke', label: 'Ganze Striche' },
  { value: 'point', label: 'Genau' },
] as const satisfies readonly { value: EraserMode; label: string }[];
const SIZE_NAMES = ['Fein', 'Mittel', 'Breit'] as const;

/** The key a stroke will have once written (`InkEntry.key`): its lines as the file has them. */

export function InkPalette({ editor }: { editor: Editor }) {
  const pen = usePen();
  const host = usePageHost();
  const readable = useInkRecognizer();
  const [reading, setReading] = useState(false);
  // One's own changes only: the others' stay (the page's Yjs history, `Collaboration`).
  const { editable, canUndo, canRedo } = useEditorState({
    editor,
    selector: ({ editor: now }) => ({
      editable: now.isEditable,
      canUndo: now.can().undo(),
      canRedo: now.can().redo(),
    }),
  });

  const { tool } = pen;
  const inkTool = inkToolOf(tool);
  const { color, size } = pen[inkTool];
  const holding = pen.held.size > 0;

  const recolor = (next: InkColor) => {
    const held = heldStrokes();
    const kept = new Map<string, Set<string>>();
    const tr = editor.state.tr.setMeta(INK_EDIT, true);
    for (const { key, entries } of held) {
      const changes = new Map<string, InkStroke[]>();
      const keys = new Set<string>();
      for (const entry of entries) {
        const stroke = { ...entry.stroke, color: next };
        changes.set(entry.key, [stroke]);
        keys.add(strokeKey(stroke));
      }
      rewriteInk(tr, key, changes);
      kept.set(key, keys);
    }
    if (tr.docChanged) editor.view.dispatch(tr);
    setPen({ held: kept });
  };

  const pickColor = (next: InkColor) => {
    if (tool === 'lasso' && holding) {
      recolor(next);
      return;
    }
    setPen((now) => {
      const forTool = inkToolOf(now.tool);
      return {
        [forTool]: { ...now[forTool], color: next },
        tool: now.tool === 'pen' || now.tool === 'marker' ? now.tool : forTool,
      };
    });
  };
  const pickSize = (next: number) =>
    setPen((now) => ({ [inkToolOf(now.tool)]: { ...now[inkToolOf(now.tool)], size: next } }));

  // ── What the lasso's handwriting says: copied, or turned into its text (as Notes does).

  const words = async (): Promise<string | null> => {
    setReading(true);
    const strokes = heldStrokes().flatMap(({ entries }) => entries);
    const said = await readStrokesNow(editor, strokes).finally(() => setReading(false));
    if (said === null) host.notify('Die Handschrift ließ sich nicht lesen.', 'danger');
    else if (!said.trim()) host.notify('In der Auswahl steht kein Text.');
    return said?.trim() ? said.trim() : null;
  };
  const copyText = () => {
    // Asked while the click still counts (Safari): the text follows once read.
    const read = words();
    const blob = read.then((said) => {
      if (said === null) throw new Error('Nothing to copy');
      return new Blob([said], { type: 'text/plain' });
    });
    navigator.clipboard
      .write([new ClipboardItem({ 'text/plain': blob })])
      .then(() => host.notify('Text kopiert'))
      .catch(async () => {
        const said = await read;
        if (said === null) return;
        await navigator.clipboard.writeText(said);
        host.notify('Text kopiert');
      })
      .catch(() => host.notify('Der Text ließ sich nicht kopieren.', 'danger'));
  };
  /** The words as lines of text where the drawing is, the strokes read gone. */
  const toText = async () => {
    const held = heldStrokes();
    const said = await words();
    const first = held[0] ? inkOf(held[0].key) : null;
    if (said === null || !first || editor.isDestroyed) return;
    const { doc } = editor.state;
    // Ink over the text: the words go under the block it lies on; a drawing's own room: under it.
    let after = first.pos + first.node.nodeSize;
    if (parseInk(String(first.node.attrs.text)).height === 0) {
      let next = doc.nodeAt(after);
      while (next?.type.name === 'rawBlock' && next.attrs.raw === 'ink') {
        after += next.nodeSize;
        next = doc.nodeAt(after);
      }
      if (next) after += next.nodeSize;
    }
    const lines = said
      .split('\n')
      .filter((each) => each.trim())
      .map((line) => editor.schema.nodes.paragraph!.create(null, editor.schema.text(line.trim())));
    const tr = editor.state.tr.setMeta(INK_EDIT, true).insert(after, lines);
    const end = after + lines.reduce((size, line) => size + line.nodeSize, 0) - 1;
    for (const { key, entries } of held)
      rewriteInk(tr, key, new Map(entries.map((entry) => [entry.key, []])));
    tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.slice(1).map(end))));
    editor.view.dispatch(tr);
    editor.view.focus();
    setPen({ held: NOTHING_HELD });
  };

  const sizes = SIZES[inkTool];
  const colorShown = tool !== 'eraser' && tool !== 'select' && tool !== 'view';
  return (
    <Toolbar
      aria-label="Werkzeuge (Tab wechselt)"
      // 36px high (its 28px buttons) as every page's row of choices beside it: level with
      // „Aktuell“ in the side bar, 4px in from its picture's edges.
      className="page-palette max-w-full min-w-0 overflow-x-auto rounded-control!"
      // The page keeps its caret and its selection while a tool is picked.
      onMouseDown={(event) => event.preventDefault()}
    >
      <SegmentedControl
        bare="pill"
        iconOnly
        label="Werkzeug"
        segments={TOOLS}
        value={tool}
        onChange={(next) => setPen({ tool: next })}
      />
      <ToolbarSeparator />
      <Button
        aria-label="Rückgängig"
        size="icon-sm"
        isDisabled={!canUndo || !editable}
        onPress={() => editor.commands.undo()}
        variant="ghost"
        title="Rückgängig"
      >
        <Icon name="undo" />
      </Button>
      <Button
        aria-label="Wiederholen"
        size="icon-sm"
        isDisabled={!canRedo || !editable}
        onPress={() => editor.commands.redo()}
        variant="ghost"
        title="Wiederholen"
      >
        <Icon name="redo" />
      </Button>
      {colorShown && (
        <>
          <ToolbarSeparator />
          <Button
            variant="ghost"
            aria-label="Farbe Text"
            title="Farbe Text"
            aria-pressed={color === 'text'}
            onPress={() => pickColor('text')}
            className="size-7 rounded-full px-0"
          >
            <span
              className={cn(
                'size-4 rounded-full bg-fg inset-ring inset-ring-surface-4',
                color === 'text' && 'ring-2 ring-fg ring-offset-2 ring-offset-placeholder',
              )}
            />
          </Button>
          <ColorSwatches
            variant="dot"
            label="Farben"
            colors={COLORS}
            value={color === 'text' ? null : color}
            swatchLabel={(swatch) => `Farbe ${ACCENT_COLOR_NAMES[swatch]}`}
            onChange={pickColor}
            className="shrink-0 gap-1"
          />
        </>
      )}
      {/* The eraser's ways and the sizes in 28px segments as the tools': the row stays 36 high
          whatever tool is picked, the page under it stays put. */}
      {tool === 'eraser' && (
        <>
          <ToolbarSeparator />
          <SegmentedControl
            bare="pill"
            size="sm"
            label="Radieren"
            segments={ERASER_MODES}
            value={pen.eraser}
            onChange={(next) => setPen({ eraser: next })}
          />
        </>
      )}
      {(tool === 'pen' || tool === 'marker') && (
        <>
          <ToolbarSeparator />
          <SegmentedControl
            bare="pill"
            size="sm"
            iconOnly
            label="Stärke"
            segments={sizes.map((each, n) => ({
              value: String(each),
              label: SIZE_NAMES[n] ?? String(each),
              lead: (
                <span
                  className="rounded-full bg-fg"
                  style={{ width: 4 + n * 3, height: 4 + n * 3 }}
                />
              ),
            }))}
            value={String(size)}
            onChange={(next) => pickSize(Number(next))}
          />
        </>
      )}
      {tool === 'lasso' && (
        <>
          <ToolbarSeparator />
          <Button
            size="icon-sm"
            aria-label="Löschen"
            isDisabled={!holding}
            onPress={() => deleteHeld(editor)}
            variant="ghost"
            title="Löschen"
          >
            <Icon name="delete" />
          </Button>
          {/* What the handwriting says – only where this device reads it (`lib/ink-read.ts`). */}
          {readable && (
            <>
              <Button
                size="icon-sm"
                aria-label="Als Text kopieren"
                isDisabled={!holding || reading}
                onPress={copyText}
                variant="ghost"
                title="Als Text kopieren"
              >
                <Icon name="contentCopy" />
              </Button>
              <Button
                size="icon-sm"
                aria-label="In Text umwandeln"
                isDisabled={!holding || reading}
                onPress={() => void toText()}
                variant="ghost"
                title="In Text umwandeln"
              >
                <Icon name="textSnippet" />
              </Button>
            </>
          )}
        </>
      )}
    </Toolbar>
  );
}
