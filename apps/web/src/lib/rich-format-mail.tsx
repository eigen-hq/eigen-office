import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelectionStyleValueForProperty, $patchStyleText } from '@lexical/selection';
import { $findMatchingParent } from '@lexical/utils';
import {
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  FORMAT_ELEMENT_COMMAND,
  INDENT_CONTENT_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type ElementFormatType,
  type LexicalEditor,
} from 'lexical';
import { useEffect, useId, useRef, useState } from 'react';
import { Dialog } from 'react-aria-components';
import type { CloudAreaColor } from '@slider/shared';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverTrigger } from '@/components/ui/popover';
import { AreaColorPicker } from '@/components/area-color-picker';
import { areaColor } from '@/lib/accent';
import {
  CaretDownIcon,
  CheckIcon,
  HighlighterIcon,
  TextAUnderlineIcon,
  TextAaIcon,
  TextAlignCenterIcon,
  TextAlignLeftIcon,
  TextAlignRightIcon,
  TextHTwoIcon,
  TextIndentIcon,
  TextOutdentIcon,
  TextTSlashIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * What a mail's bar has beyond a message's (`RichFormatToolbar` `mail`), as Gmail's and Outlook's:
 * a font and a size, the words' colour and their ground, where a paragraph stands
 * and how far in, and taking all that off again. Written as inline styles (`$patchStyleText`,
 * Lexical's element formats) – what a mail's HTML part keeps (`rich-html.ts`).
 */

/** Fonts every mail program has (a web font of ours would not be there): Gmail's choice. */
const FONTS: readonly { label: string; css: string }[] = [
  { label: t('Sans Serif'), css: 'Arial, Helvetica, sans-serif' },
  { label: t('Serif'), css: "Georgia, 'Times New Roman', serif" },
  { label: t('Feste Breite'), css: "'Courier New', Courier, monospace" },
  { label: t('Breit'), css: "'Arial Black', Arial, sans-serif" },
  { label: t('Schmal'), css: "'Arial Narrow', Arial, sans-serif" },
  { label: t('Garamond'), css: "Garamond, 'Times New Roman', serif" },
  { label: t('Georgia'), css: 'Georgia, serif' },
  { label: t('Tahoma'), css: 'Tahoma, Verdana, sans-serif' },
  { label: t('Trebuchet MS'), css: "'Trebuchet MS', Arial, sans-serif" },
  { label: t('Verdana'), css: 'Verdana, Geneva, sans-serif' },
];

/** Gmail's four sizes; „Normal“ is none of its own (the reader's). */
const SIZES: readonly { label: string; css: string }[] = [
  { label: t('Klein'), css: '12px' },
  { label: t('Normal'), css: '' },
  { label: t('Groß'), css: '18px' },
  { label: t('Riesig'), css: '28px' },
];

const ALIGNS: readonly { label: string; format: ElementFormatType; icon: PhosphorIcon }[] = [
  { label: t('Linksbündig'), format: 'left', icon: TextAlignLeftIcon },
  { label: t('Zentriert'), format: 'center', icon: TextAlignCenterIcon },
  { label: t('Rechtsbündig'), format: 'right', icon: TextAlignRightIcon },
];

interface Picked {
  font: string;
  size: string;
  color: string;
  ground: string;
  align: ElementFormatType;
}

/** Where the caret is: its words' style and its paragraph's place. */
function usePicked(editor: LexicalEditor): Picked {
  const [picked, setPicked] = useState<Picked>({
    font: '',
    size: '',
    color: '',
    ground: '',
    align: 'left',
  });
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          const style = (name: string) => $getSelectionStyleValueForProperty(selection, name, '');
          const anchor = selection.anchor.getNode();
          const block = $findMatchingParent(
            anchor,
            (node) =>
              $isElementNode(node) && !node.isInline() && $isRootOrShadowRoot(node.getParent()),
          );
          setPicked({
            font: style('font-family'),
            size: style('font-size'),
            color: style('color'),
            ground: style('background-color'),
            align: ($isElementNode(block) && block.getFormatType()) || 'left',
          });
        }),
      ),
    [editor],
  );
  return picked;
}

/** A colour as the reader's mail program takes it: an accent of ours as its value, not a token. */
function cssColor(color: CloudAreaColor): string {
  const probe = document.createElement('span');
  probe.style.color = areaColor(color);
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

/** A button of the bar, as a message's (`RichFormatToolbar`): the caret stays in the words. */
function BarButton({
  icon: Icon,
  label,
  run,
}: {
  icon: PhosphorIcon;
  label: string;
  run: () => void;
}) {
  return (
    <Button
      aria-label={label}
      size="icon-sm"
      onMouseDown={(event) => event.preventDefault()}
      onPress={run}
      variant="ghost"
      title={label}
    >
      <Icon />
    </Button>
  );
}

/**
 * Back into the words once a menu or panel of the bar has closed: React Aria hands the focus
 * back to its button (Escape, a pick), which would stand there ringed – here it goes on to the
 * words, where one goes on typing.
 */
function useBackToWords() {
  const [editor] = useLexicalComposerContext();
  const button = useRef<HTMLButtonElement>(null);
  return {
    button,
    closed: () => {
      const target = button.current;
      if (!target) return;
      const back = () => editor.focus();
      target.addEventListener('focus', back, { once: true });
      // Closed by a press elsewhere: the focus is there, not coming back to the button.
      setTimeout(() => target.removeEventListener('focus', back), 1000);
    },
  };
}

/**
 * A button opening a menu of choices – shadcn's dropdown menu straight on the button, as
 * `ActionMenu`'s.
 */
export function MailMenuButton({
  icon: Icon,
  label,
  text,
  items,
}: {
  icon: PhosphorIcon;
  label: string;
  /** Shown on the button in place of its icon – what is picked now (the font's name). */
  text?: string;
  items: readonly { label: string; icon: React.ReactNode; run: () => void }[];
}) {
  const { button, closed } = useBackToWords();
  return (
    <DropdownMenuTrigger
      onOpenChange={(open) => {
        if (!open) closed();
      }}
    >
      <Button
        ref={button}
        aria-label={text ? `${label}: ${text}` : label}
        size={text ? 'sm' : 'icon-sm'}
        variant="ghost"
        title={label}
        onMouseDown={(event) => event.preventDefault()}
      >
        {text ?? <Icon />}
        {text && <CaretDownIcon data-icon="inline-end" />}
      </Button>
      <DropdownMenu aria-label={label} placement="bottom start" className="w-max">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            id={item.label}
            textValue={item.label}
            onAction={item.run}
          >
            {item.icon}
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

/** A style on the words picked (or on what is typed next, at the caret); `null` takes it off. */
function useStyle(editor: LexicalEditor) {
  return (styles: Record<string, string | null>) => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) $patchStyleText(selection, styles);
    });
    editor.focus();
  };
}

/** Schriftart, Schriftgröße. */
export function MailFontMenus() {
  const [editor] = useLexicalComposerContext();
  const picked = usePicked(editor);
  const style = useStyle(editor);
  return (
    <>
      <MailMenuButton
        icon={TextAaIcon}
        label={t('Schriftart')}
        text={FONTS.find((font) => font.css === picked.font)?.label ?? FONTS[0]!.label}
        items={FONTS.map(({ label, css }) => ({
          label,
          icon: picked.font === css ? <CheckIcon /> : null,
          run: () => style({ 'font-family': css }),
        }))}
      />
      <MailMenuButton
        icon={TextHTwoIcon}
        label={t('Schriftgröße')}
        items={SIZES.map(({ label, css }) => ({
          label,
          icon: picked.size === css ? <CheckIcon /> : null,
          run: () => style({ 'font-size': css || null }),
        }))}
      />
    </>
  );
}

/** One colour of the words: the swatches and one's own (`AreaColorPicker`), or none. */
function ColorButton({
  icon: Icon,
  label,
  value,
  onChange,
}: {
  /** Drawn in the colour picked – what the button sets shows on it. */
  icon: PhosphorIcon;
  label: string;
  /** The words' colour now – checked among the swatches. */
  value: string;
  onChange: (color: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const { button, closed } = useBackToWords();
  return (
    <PopoverTrigger
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) closed();
      }}
    >
      <Button
        ref={button}
        aria-label={label}
        size="icon-sm"
        variant="ghost"
        title={label}
        onMouseDown={(event) => event.preventDefault()}
      >
        {value ? <Icon style={{ color: value }} /> : <Icon />}
      </Button>
      <Popover placement="top" className="w-auto">
        <Dialog aria-labelledby={labelId} className="flex flex-col gap-2 outline-none">
          <span id={labelId} className="text-muted-foreground">
            {label}
          </span>
          <AreaColorPicker
            labelledBy={labelId}
            none
            value={(value || null) as CloudAreaColor | null}
            onChange={(color) => onChange(color ? cssColor(color) : null)}
            onDone={() => {
              setOpen(false);
              closed();
            }}
          />
        </Dialog>
      </Popover>
    </PopoverTrigger>
  );
}

/** Textfarbe, Hintergrundfarbe. */
export function MailColorButtons() {
  const [editor] = useLexicalComposerContext();
  const picked = usePicked(editor);
  const style = useStyle(editor);
  return (
    <>
      <ColorButton
        icon={TextAUnderlineIcon}
        label={t('Textfarbe')}
        value={picked.color}
        onChange={(color) => style({ color })}
      />
      <ColorButton
        icon={HighlighterIcon}
        label={t('Hintergrundfarbe')}
        value={picked.ground}
        onChange={(color) => style({ 'background-color': color })}
      />
    </>
  );
}

/** Ausrichtung (a menu), Einzug weniger und mehr. */
export function MailParagraphButtons() {
  const [editor] = useLexicalComposerContext();
  const picked = usePicked(editor);
  const current = ALIGNS.find((one) => one.format === picked.align) ?? ALIGNS[0]!;
  return (
    <>
      <MailMenuButton
        icon={current.icon}
        label={t('Ausrichtung')}
        items={ALIGNS.map(({ label, format, icon: Icon }) => ({
          label,
          icon: <Icon />,
          run: () => {
            editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, format);
            editor.focus();
          },
        }))}
      />
      <BarButton
        icon={TextOutdentIcon}
        label={t('Einzug verkleinern')}
        run={() => editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)}
      />
      <BarButton
        icon={TextIndentIcon}
        label={t('Einzug vergrößern')}
        run={() => editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)}
      />
    </>
  );
}

/** Formatierung entfernen: the words picked plain again, their paragraphs left and not in. */
export function MailClearButton() {
  const [editor] = useLexicalComposerContext();
  return (
    <BarButton
      icon={TextTSlashIcon}
      label={t('Formatierung entfernen')}
      run={() =>
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          for (const node of selection.getNodes()) {
            if ($isTextNode(node)) {
              node.setFormat(0);
              node.setStyle('');
            }
            const block = $isElementNode(node)
              ? node
              : $findMatchingParent(node, (one) => $isElementNode(one) && !one.isInline());
            if ($isElementNode(block) && !$isRootOrShadowRoot(block)) {
              block.setFormat('left');
              block.setIndent(0);
            }
          }
        })
      }
    />
  );
}
