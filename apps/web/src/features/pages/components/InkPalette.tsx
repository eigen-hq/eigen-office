import type { PageBackground } from '@slider/shared/page';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useFocusVisible } from 'react-aria/useFocusVisible';
import { ACCENT_COLOR_NAMES } from '@/lib/accent';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { GroupFold } from '@/components/motion';
import { SegmentedControl } from '@/components/segmented-control';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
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
import { PAGE_COLORS, setWordColor, wordColorOf } from '../lib/word-colors';
import { usePageHost } from './PageHost';
import { useScreenKeyboard } from '@/hooks/use-screen-keyboard';
import { useBarActions } from '@/lib/path-end';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { ColorSwatches } from '@/components/color-swatches';
import {
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  CopyIcon,
  CrosshairSimpleIcon,
  DotsNineIcon,
  EraserIcon,
  EyeIcon,
  GridNineIcon,
  HighlighterCircleIcon,
  KeyboardIcon,
  LassoIcon,
  PencilSimpleLineIcon,
  ScribbleIcon,
  SquareIcon,
  TextAaIcon,
  TrashIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * The tools of a page, always there for who may change it – the row under its title, from the
 * title's edge on, a quiet line without frames (the user, 2026-12-24): Rückgängig and Wiederholen
 * first (while the page is typable; on a phone in its dock while the keyboard is down – the user,
 * 2026-12-26), then „Ansehen“ (V, in hand as a page opens: it only reads),
 * „Schreiben“ (T, the mouse types and selects), Stift, Marker, Radierer, Lasso – icons, the one in
 * hand underlined as every page's tabs (the user, 2026-12-25) and with its word; at the right end
 * the tool's colour (writing: the words') and size, the eraser's way, and for what the lasso holds a
 * colour, „Löschen“ and its words as text. Nothing needs a keyboard. One pen for all pages
 * (`lib/pen.ts`).
 */

const TOOL_LOOK: Record<PenTool, { icon: PhosphorIcon; label: string; key?: string }> = {
  view: { icon: EyeIcon, label: t('Ansehen'), key: 'V' },
  select: { icon: KeyboardIcon, label: t('Schreiben'), key: 'T' },
  pen: { icon: PencilSimpleLineIcon, label: t('Stift') },
  marker: { icon: HighlighterCircleIcon, label: t('Marker') },
  eraser: { icon: EraserIcon, label: t('Radierer') },
  lasso: { icon: LassoIcon, label: t('Lasso') },
};
const TOOLS = PEN_TOOLS.map((tool) => {
  const { icon, label, key } = TOOL_LOOK[tool];
  return { value: tool, icon, label, title: key ? `${label} (${key})` : label, shortcut: key };
});
const ERASER_MODES = [
  { value: 'stroke', label: t('Ganze Striche'), icon: ScribbleIcon },
  { value: 'point', label: t('Genau'), icon: CrosshairSimpleIcon },
] as const satisfies readonly { value: EraserMode; label: string; icon: PhosphorIcon }[];
const GRIDS = [
  { value: 'grid-small', label: t('Klein') },
  { value: 'grid-medium', label: t('Mittel') },
  { value: 'grid-large', label: t('Groß') },
] as const satisfies readonly { value: PageBackground; label: string }[];
/** What the background's button shows: the one picked. */
const GROUND_ICONS: Record<PageBackground, PhosphorIcon> = {
  none: SquareIcon,
  dots: DotsNineIcon,
  'grid-small': GridNineIcon,
  'grid-medium': GridNineIcon,
  'grid-large': GridNineIcon,
};
const SIZE_NAMES = [t('Fein'), t('Mittel'), t('Breit', { context: 'stroke' })] as const;

export function InkPalette({
  editor,
  background,
  onBackground,
}: {
  editor: Editor;
  /** What the page's sheet shows under its words: the page's own, the same for everyone. */
  background: PageBackground;
  onBackground: (next: PageBackground) => void;
}) {
  const pen = usePen();
  const host = usePageHost();
  const readable = useInkRecognizer();
  const { isFocusVisible } = useFocusVisible();
  const [reading, setReading] = useState(false);
  // One's own changes only: the others' stay (the page's Yjs history, `Collaboration`).
  const { editable, canUndo, canRedo, textColor } = useEditorState({
    editor,
    selector: ({ editor: now }) => ({
      editable: now.isEditable,
      canUndo: now.can().undo(),
      canRedo: now.can().redo(),
      textColor: wordColorOf(now.state, 'textColor'),
    }),
  });

  // A phone's dock: undoing stands there, under the thumb, and the row has the room. It is gone while
  // the keyboard is up (over it, it hid the line being typed): then they are in the row.
  const bar = useBarActions();
  const typing = useScreenKeyboard();
  const dock = typing ? null : bar;
  const step = (way: 'undo' | 'redo') => {
    editor.commands[way]();
    // iOS closes the keyboard on the press: one goes on typing.
    if (typing) editor.commands.focus();
  };
  const steps = [
    {
      label: t('Rückgängig'),
      icon: <ArrowUUpLeftIcon />,
      can: canUndo,
      run: () => step('undo'),
    },
    {
      label: t('Wiederholen'),
      icon: <ArrowUUpRightIcon />,
      can: canRedo,
      run: () => step('redo'),
    },
  ];
  const { tool } = pen;
  const inkTool = inkToolOf(tool);
  const { size } = pen[inkTool];
  const color = tool === 'select' ? textColor : pen[inkTool].color;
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
    // Writing: the words selected, else what is typed from here on.
    if (tool === 'select') {
      setWordColor(editor, 'textColor', next);
      // Clicked: one goes on typing – a swatch takes the focus as it is picked. By key it keeps it.
      if (!isFocusVisible) requestAnimationFrame(() => editor.isDestroyed || editor.view.focus());
      return;
    }
    setPen((now) => ({ [inkTool]: { ...now[inkTool], color: next } }));
  };
  const pickSize = (next: number) =>
    setPen((now) => ({ [inkTool]: { ...now[inkTool], size: next } }));

  // ── What the lasso's handwriting says: copied, or turned into its text (as Notes does).

  const words = async (): Promise<string | null> => {
    setReading(true);
    const strokes = heldStrokes().flatMap(({ entries }) => entries);
    const said = await readStrokesNow(editor, strokes).finally(() => setReading(false));
    if (said === null) host.notify(t('Die Handschrift ließ sich nicht lesen.'), 'danger');
    else if (!said.trim()) host.notify(t('In der Auswahl steht kein Text.'), 'danger');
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
      .catch(async () => {
        const said = await read;
        if (said === null) return;
        await navigator.clipboard.writeText(said);
      })
      .catch(() => host.notify(t('Der Text ließ sich nicht kopieren.'), 'danger'));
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

  const onGrid = background.startsWith('grid');
  const grounds: MenuAction[] = [
    {
      label: t('Ohne'),
      icon: <SquareIcon />,
      picked: background === 'none',
      onSelect: () => onBackground('none'),
    },
    {
      label: t('Punkte'),
      icon: <DotsNineIcon />,
      picked: background === 'dots',
      onSelect: () => onBackground('dots'),
    },
    {
      label: t('Raster'),
      icon: <GridNineIcon />,
      picked: onGrid,
      // Clicked itself: a grid of the middle size, one there already stays.
      pickable: true,
      onSelect: () => onBackground(onGrid ? background : 'grid-medium'),
      submenu: GRIDS.map(({ value, label }) => ({
        label,
        icon: <GridNineIcon />,
        picked: background === value,
        onSelect: () => onBackground(value),
      })),
    },
  ];
  const sizes = SIZES[inkTool];
  // The words' while writing; the lasso's once it holds something to colour (the user, 2026-12-25).
  const colorShown =
    tool === 'select' || tool === 'pen' || tool === 'marker' || (tool === 'lasso' && holding);
  return (
    <Toolbar
      aria-label={t('Werkzeuge (Tab wechselt)')}
      bare
      // 4px around, taken back again: a focus ring is not cut by the scroll. No ground of its own: over
      // a head's picture it stood there as a box. On a phone it scrolls out to the window's edges (the
      // page's 8px, and the 2px its place begins in). Its buttons react as those in a page's head.
      className="page-palette page-head -m-1 min-w-0 flex-1 overflow-x-auto p-1 max-md:-mr-2 max-md:-ml-2.5 max-md:pr-2 max-md:pl-2.5"
      // The page keeps its caret and its selection while a tool is picked.
      onMouseDown={(event) => event.preventDefault()}
    >
      {!dock && (
        <>
          {steps.map(({ label, icon, can, run }) => (
            <Button
              key={label}
              aria-label={label}
              size="icon"
              isDisabled={!can || !editable}
              onPress={run}
              variant="ghost"
              title={label}
            >
              {icon}
            </Button>
          ))}
          <ToolbarSeparator />
        </>
      )}
      {dock &&
        editable &&
        createPortal(
          <>
            {steps.map(({ label, icon, can, run }) => (
              <BottomNavAction key={label} icon={icon} isDisabled={!can} onPress={run}>
                {label}
              </BottomNavAction>
            ))}
          </>,
          dock,
        )}
      <SegmentedControl
        label={t('Werkzeug')}
        pickedWord
        className="shrink-0"
        segments={TOOLS}
        value={tool}
        onChange={(next) => setPen({ tool: next })}
      />
      {/* What belongs to the tool in hand, at the row's right end (the user, 2026-12-25): the tools at
          the left keep their place. On a phone the row scrolls: a line where they meet. */}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <ToolbarSeparator className="sm:hidden" />
        <GroupFold open={colorShown}>
          <Toggle
            size="sm"
            aria-label={t('Farbe Text')}
            isSelected={color === 'text'}
            onChange={() => pickColor('text')}
          >
            <span className="size-4 rounded-full bg-foreground inset-ring inset-ring-accent" />
          </Toggle>
          <ColorSwatches
            label={t('Farben')}
            colors={PAGE_COLORS}
            value={color === 'text' ? null : color}
            swatchLabel={(swatch) =>
              t('Farbe {{accentColorNames}}', { accentColorNames: ACCENT_COLOR_NAMES[swatch] })
            }
            onChange={pickColor}
            className="shrink-0 gap-1"
          />
        </GroupFold>
        {/* The eraser's ways and the sizes as high as the tools: the bar keeps its height whatever
            tool is picked, the page under it stays put. */}
        <GroupFold open={tool === 'eraser'}>
          <SegmentedControl
            label={t('Radieren')}
            pickedWord
            className="shrink-0"
            segments={ERASER_MODES}
            value={pen.eraser}
            onChange={(next) => setPen({ eraser: next })}
          />
        </GroupFold>
        <GroupFold open={tool === 'pen' || tool === 'marker'}>
          <ToolbarSeparator />
          <SegmentedControl
            label={t('Stärke')}
            iconOnly
            className="shrink-0"
            segments={sizes.map((each, n) => ({
              value: String(each),
              label: SIZE_NAMES[n] ?? String(each),
              lead: (
                <span
                  className="rounded-full bg-current"
                  style={{ width: 4 + n * 3, height: 4 + n * 3 }}
                />
              ),
            }))}
            value={String(size)}
            onChange={(next) => pickSize(Number(next))}
          />
        </GroupFold>
        <GroupFold open={tool === 'lasso'}>
          <GroupFold open={colorShown}>
            <ToolbarSeparator />
          </GroupFold>
          <Button
            size="icon"
            aria-label={t('Löschen')}
            isDisabled={!holding}
            onPress={() => deleteHeld(editor)}
            variant="ghost"
            title={t('Löschen')}
          >
            <TrashIcon />
          </Button>
          {/* What the handwriting says – only where this device reads it (`lib/ink-read.ts`). */}
          {readable && (
            <>
              <Button
                size="icon"
                aria-label={t('Als Text kopieren')}
                isDisabled={!holding || reading}
                onPress={copyText}
                variant="ghost"
                title={t('Als Text kopieren')}
              >
                <CopyIcon />
              </Button>
              <Button
                size="icon"
                aria-label={t('In Text umwandeln')}
                isDisabled={!holding || reading}
                onPress={() => void toText()}
                variant="ghost"
                title={t('In Text umwandeln')}
              >
                <TextAaIcon />
              </Button>
            </>
          )}
        </GroupFold>
        {/* Right of the sizes, with every tool in hand; a line only where something stands before it –
            nothing does in „Ansehen“ (the user, 2026-12-26). */}
        <GroupFold open={tool !== 'view'}>
          <ToolbarSeparator />
        </GroupFold>
        <ActionMenu
          label={t('Hintergrund')}
          actions={grounds}
          triggerIcon={GROUND_ICONS[background]}
        />
      </div>
    </Toolbar>
  );
}
