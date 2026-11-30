import type { AccentColor } from '@slider/shared';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import { mergeRegister } from '@lexical/utils';
import {
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW,
  ElementNode,
  REDO_COMMAND,
  UNDO_COMMAND,
  type LexicalNode,
} from 'lexical';
import { useEffect, useState } from 'react';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import {
  cn,
  ColorSwatches,
  IconButton,
  SegmentedControl,
  Toolbar,
  ToolbarDivider,
  type IconName,
} from '@/ui';
import { parseInk, strokeKey, type InkColor, type InkStroke } from '../lib/ink';
import { $rewriteInk, deleteHeld, heldStrokes, INK_EDIT_TAG } from '../lib/ink-edit';
import { readStrokesNow, useInkRecognizer } from '../lib/ink-read';
import { $isRawBlockNode } from '../lib/nodes';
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

/*
 * The tools of a page, always there for who may change it – first in the row under its title (as
 * Figma's tool bar, top left): „Ansehen“ (V, in hand as a page opens: it only reads), „Schreiben“
 * (T, the mouse types and selects), Stift, Marker, Radierer, Lasso; Rückgängig and Wiederholen
 * (while the page is typable); the tool's colour and size, the eraser's way, and for what the lasso
 * holds a colour, „Löschen“ and its words as text. Nothing needs a keyboard. One pen for all pages
 * (`lib/pen.ts`).
 */

const TOOL_LOOK: Record<PenTool, { icon: IconName; label: string; key?: string }> = {
  view: { icon: 'cursor', label: 'Ansehen', key: 'V' },
  select: { icon: 'textFields', label: 'Schreiben', key: 'T' },
  pen: { icon: 'gesture', label: 'Stift' },
  marker: { icon: 'marker', label: 'Marker' },
  eraser: { icon: 'eraser', label: 'Radierer' },
  lasso: { icon: 'highlightAlt', label: 'Lasso' },
};
const TOOLS = PEN_TOOLS.map((tool) => ({ tool, ...TOOL_LOOK[tool] }));
const COLORS: AccentColor[] = ['red', 'blue', 'green', 'violet', 'yellow'];
const ERASER_MODES = [
  { value: 'stroke', label: 'Ganze Striche' },
  { value: 'point', label: 'Genau' },
] as const satisfies readonly { value: EraserMode; label: string }[];
const SIZE_NAMES = ['Fein', 'Mittel', 'Breit'] as const;

/** The key a stroke will have once written (`InkEntry.key`): its lines as the file has them. */

export function InkPalette() {
  const [editor] = useLexicalComposerContext();
  const pen = usePen();
  const editable = useLexicalEditable();
  const host = usePageHost();
  const readable = useInkRecognizer();
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [reading, setReading] = useState(false);
  useEffect(
    () =>
      mergeRegister(
        editor.registerCommand(
          CAN_UNDO_COMMAND,
          (can) => {
            setCanUndo(can);
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
        editor.registerCommand(
          CAN_REDO_COMMAND,
          (can) => {
            setCanRedo(can);
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
      ),
    [editor],
  );

  const { tool } = pen;
  const inkTool = inkToolOf(tool);
  const { color, size } = pen[inkTool];
  const holding = pen.held.size > 0;

  const recolor = (next: InkColor) => {
    const held = heldStrokes(editor);
    const kept = new Map<string, Set<string>>();
    editor.update(
      () => {
        for (const { key, entries } of held) {
          const changes = new Map<string, InkStroke[]>();
          const keys = new Set<string>();
          for (const entry of entries) {
            const stroke = { ...entry.stroke, color: next };
            changes.set(entry.key, [stroke]);
            keys.add(strokeKey(stroke));
          }
          $rewriteInk(key, changes);
          kept.set(key, keys);
        }
      },
      { tag: INK_EDIT_TAG },
    );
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
    const strokes = heldStrokes(editor).flatMap(({ entries }) => entries);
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
    const held = heldStrokes(editor);
    const said = await words();
    if (said === null || held.length === 0) return;
    editor.update(
      () => {
        const first = $getNodeByKey(held[0]!.key);
        if (!$isRawBlockNode(first)) return;
        // Ink over the text: the words go under the block it lies on; a drawing's own room: under it.
        let at: LexicalNode = first;
        if (parseInk(first.getText()).height === 0) {
          let next = first.getNextSibling();
          while ($isRawBlockNode(next) && next.__raw === 'ink') next = next.getNextSibling();
          if (next) at = next;
        }
        for (const line of said.split('\n').filter((each) => each.trim())) {
          const paragraph = $createParagraphNode().append($createTextNode(line.trim()));
          at.insertAfter(paragraph);
          at = paragraph;
        }
        if (at instanceof ElementNode) at.selectEnd();
        for (const { key, entries } of held)
          $rewriteInk(key, new Map(entries.map((entry) => [entry.key, []])));
      },
      { tag: INK_EDIT_TAG },
    );
    setPen({ held: NOTHING_HELD });
  };

  const sizes = SIZES[inkTool];
  const colorShown = tool !== 'eraser' && tool !== 'select' && tool !== 'view';
  return (
    <Toolbar
      label="Werkzeuge (Tab wechselt)"
      className="page-palette max-w-full min-w-0 overflow-x-auto"
      // The page keeps its caret and its selection while a tool is picked.
      onMouseDown={(event) => event.preventDefault()}
    >
      {TOOLS.map((option) => (
        <IconButton
          key={option.tool}
          size="sm"
          icon={option.icon}
          label={option.label}
          title={option.key ? `${option.label} (${option.key})` : undefined}
          aria-keyshortcuts={option.key}
          active={tool === option.tool}
          aria-pressed={tool === option.tool}
          onClick={() => setPen({ tool: option.tool })}
        />
      ))}
      <ToolbarDivider />
      <IconButton
        icon="undo"
        label="Rückgängig"
        size="sm"
        disabled={!canUndo || !editable}
        onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
      />
      <IconButton
        icon="redo"
        label="Wiederholen"
        size="sm"
        disabled={!canRedo || !editable}
        onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
      />
      {colorShown && (
        <>
          <ToolbarDivider />
          <button
            type="button"
            aria-label="Farbe Text"
            title="Farbe Text"
            aria-pressed={color === 'text'}
            onClick={() => pickColor('text')}
            className="flex size-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-hover"
          >
            <span
              className={cn(
                'size-4 rounded-full bg-fg inset-ring inset-ring-surface-4',
                color === 'text' && 'ring-2 ring-fg ring-offset-2 ring-offset-placeholder',
              )}
            />
          </button>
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
      {tool === 'eraser' && (
        <>
          <ToolbarDivider />
          <SegmentedControl
            bare
            label="Radieren"
            segments={ERASER_MODES}
            value={pen.eraser}
            onChange={(next) => setPen({ eraser: next })}
          />
        </>
      )}
      {(tool === 'pen' || tool === 'marker') && (
        <>
          <ToolbarDivider />
          {sizes.map((each, n) => (
            <button
              key={each}
              type="button"
              aria-label={SIZE_NAMES[n]}
              title={SIZE_NAMES[n]}
              aria-pressed={size === each}
              onClick={() => pickSize(each)}
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-hover',
                size === each && 'bg-selected',
              )}
            >
              <span
                className="rounded-full bg-fg"
                style={{ width: 4 + n * 3, height: 4 + n * 3 }}
              />
            </button>
          ))}
        </>
      )}
      {tool === 'lasso' && (
        <>
          <ToolbarDivider />
          <IconButton
            size="sm"
            icon="delete"
            label="Löschen"
            disabled={!holding}
            onClick={() => deleteHeld(editor)}
          />
          {/* What the handwriting says – only where this device reads it (`lib/ink-read.ts`). */}
          {readable && (
            <>
              <IconButton
                size="sm"
                icon="contentCopy"
                label="Als Text kopieren"
                disabled={!holding || reading}
                onClick={copyText}
              />
              <IconButton
                size="sm"
                icon="textSnippet"
                label="In Text umwandeln"
                disabled={!holding || reading}
                onClick={() => void toText()}
              />
            </>
          )}
        </>
      )}
    </Toolbar>
  );
}
