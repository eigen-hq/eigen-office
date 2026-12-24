import type { AccentColor } from '@slider/shared';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useState, type JSX, type ReactNode } from 'react';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import { cn } from '@/lib/utils';
import { ButtonGroup } from '@/components/ui/button-group';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toolbar } from '@/components/ui/toolbar';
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
import { Toggle } from '@/components/ui/toggle';
import { ColorSwatches } from '@/components/color-swatches';
import {
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  CopyIcon,
  CrosshairSimpleIcon,
  EraserIcon,
  EyeIcon,
  HighlighterCircleIcon,
  KeyboardIcon,
  LassoIcon,
  PencilSimpleLineIcon,
  ScribbleIcon,
  TextAaIcon,
  TrashIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/*
 * The tools of a page, always there for who may change it – the row under its title, from the
 * title's edge on, in groups of joined buttons without a frame round them (the user, 2026-12-24): Rückgängig and
 * Wiederholen first, at its left end (while the page is typable), then with their words where
 * there is room „Ansehen“ (V, in hand as a page opens: it only reads),
 * „Schreiben“ (T, the mouse types and selects), Stift, Marker, Radierer, Lasso; the tool's colour
 * and size, the eraser's way, and for what the lasso holds a colour, „Löschen“ and its words as
 * text. Nothing needs a keyboard. One pen for all pages (`lib/pen.ts`).
 */

const TOOL_LOOK: Record<PenTool, { icon: PhosphorIcon; label: string; key?: string }> = {
  view: { icon: EyeIcon, label: 'Ansehen', key: 'V' },
  select: { icon: KeyboardIcon, label: 'Schreiben', key: 'T' },
  pen: { icon: PencilSimpleLineIcon, label: 'Stift' },
  marker: { icon: HighlighterCircleIcon, label: 'Marker' },
  eraser: { icon: EraserIcon, label: 'Radierer' },
  lasso: { icon: LassoIcon, label: 'Lasso' },
};
const TOOLS = PEN_TOOLS.map((tool) => {
  const { icon: Icon, label, key } = TOOL_LOOK[tool];
  return {
    value: tool,
    lead: <Icon data-icon="inline-start" />,
    label,
    title: key ? `${label} (${key})` : label,
    shortcut: key,
  };
});
const COLORS: AccentColor[] = ['red', 'blue', 'green', 'violet', 'yellow'];
const ERASER_MODES = [
  {
    value: 'stroke',
    label: 'Ganze Striche',
    lead: <ScribbleIcon data-icon="inline-start" />,
  },
  { value: 'point', label: 'Genau', lead: <CrosshairSimpleIcon data-icon="inline-start" /> },
] as const satisfies readonly { value: EraserMode; label: string; lead: ReactNode }[];
/** On the page's ground: its dots do not show through the buttons. */
const GROUP = 'shrink-0 rounded-lg bg-background';
const SIZE_NAMES = ['Fein', 'Mittel', 'Breit'] as const;

/**
 * One of a few as shadcn's toggle group, its buttons joined (the user, 2026-12-24: „im button group
 * look“) – in this bar only; elsewhere such rows are `SegmentedControl` or `ValueChoice`.
 */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly {
    value: T;
    label: string;
    /** Before the word; the word then shows only where the bar has the room for all of them. */
    lead?: ReactNode;
    title?: string;
    shortcut?: string | undefined;
    /** Never its word, only `lead`. */
    leadOnly?: boolean;
  }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      spacing={0}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = options.find((option) => keys.has(option.value));
        if (next) onChange(next.value);
      }}
      className={GROUP}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          id={option.value}
          render={(props) => (
            <button
              {...(props as JSX.IntrinsicElements['button'])}
              title={option.title ?? option.label}
              aria-keyshortcuts={option.shortcut}
            />
          )}
        >
          {option.lead}
          <span
            className={cn(
              option.lead && 'sr-only',
              option.lead && !option.leadOnly && '@3xl:not-sr-only',
            )}
          >
            {option.label}
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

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
      bare
      // 4px around, taken back again: a focus ring is not cut by the scroll.
      className="page-palette @container -m-1 min-w-0 flex-1 overflow-x-auto p-1"
      // The page keeps its caret and its selection while a tool is picked.
      onMouseDown={(event) => event.preventDefault()}
    >
      <ButtonGroup aria-label="Verlauf" className={GROUP}>
        <Button
          aria-label="Rückgängig"
          size="icon"
          isDisabled={!canUndo || !editable}
          onPress={() => editor.commands.undo()}
          variant="outline"
          title="Rückgängig"
        >
          <ArrowUUpLeftIcon />
        </Button>
        <Button
          aria-label="Wiederholen"
          size="icon"
          isDisabled={!canRedo || !editable}
          onPress={() => editor.commands.redo()}
          variant="outline"
          title="Wiederholen"
        >
          <ArrowUUpRightIcon />
        </Button>
      </ButtonGroup>
      <Choice
        label="Werkzeug"
        options={TOOLS}
        value={tool}
        onChange={(next) => setPen({ tool: next })}
      />
      {colorShown && (
        <div className="flex shrink-0 items-center">
          <Toggle
            size="sm"
            aria-label="Farbe Text"
            isSelected={color === 'text'}
            onChange={() => pickColor('text')}
          >
            <span className="size-4 rounded-full bg-foreground inset-ring inset-ring-accent" />
          </Toggle>
          <ColorSwatches
            variant="dot"
            label="Farben"
            colors={COLORS}
            value={color === 'text' ? null : color}
            swatchLabel={(swatch) => `Farbe ${ACCENT_COLOR_NAMES[swatch]}`}
            onChange={pickColor}
            className="shrink-0 gap-1"
          />
        </div>
      )}
      {/* The eraser's ways and the sizes as high as the tools: the bar keeps its height whatever
          tool is picked, the page under it stays put. */}
      {tool === 'eraser' && (
        <Choice
          label="Radieren"
          options={ERASER_MODES}
          value={pen.eraser}
          onChange={(next) => setPen({ eraser: next })}
        />
      )}
      {(tool === 'pen' || tool === 'marker') && (
        <Choice
          label="Stärke"
          options={sizes.map((each, n) => ({
            value: String(each),
            label: SIZE_NAMES[n] ?? String(each),
            leadOnly: true,
            lead: (
              <span
                className="rounded-full bg-foreground"
                style={{ width: 4 + n * 3, height: 4 + n * 3 }}
              />
            ),
          }))}
          value={String(size)}
          onChange={(next) => pickSize(Number(next))}
        />
      )}
      {tool === 'lasso' && (
        <ButtonGroup aria-label="Auswahl" className={GROUP}>
          <Button
            size="icon"
            aria-label="Löschen"
            isDisabled={!holding}
            onPress={() => deleteHeld(editor)}
            variant="outline"
            title="Löschen"
          >
            <TrashIcon />
          </Button>
          {/* What the handwriting says – only where this device reads it (`lib/ink-read.ts`). */}
          {readable && (
            <>
              <Button
                size="icon"
                aria-label="Als Text kopieren"
                isDisabled={!holding || reading}
                onPress={copyText}
                variant="outline"
                title="Als Text kopieren"
              >
                <CopyIcon />
              </Button>
              <Button
                size="icon"
                aria-label="In Text umwandeln"
                isDisabled={!holding || reading}
                onPress={() => void toText()}
                variant="outline"
                title="In Text umwandeln"
              >
                <TextAaIcon />
              </Button>
            </>
          )}
        </ButtonGroup>
      )}
    </Toolbar>
  );
}
