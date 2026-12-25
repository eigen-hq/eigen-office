import { $createLinkNode, $isLinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from '@lexical/list';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
} from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import { $findMatchingParent } from '@lexical/utils';
import {
  $createParagraphNode,
  $createTextNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type TextFormatType,
} from 'lexical';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Toggle } from '@/components/ui/toggle';
import { Input } from '@/components/ui/input';
import {
  MailClearButton,
  MailColorButtons,
  MailFontMenus,
  MailMenuButton,
  MailParagraphButtons,
} from './rich-format-mail';
import {
  CheckIcon,
  CodeIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  QuotesIcon,
  TextBIcon,
  TextHOneIcon,
  TextHTwoIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextTIcon,
  TextUnderlineIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/*
 * The buttons that format rich text being typed in Lexical – a page (`FormatBar`) and a chat
 * message (`RichField`): bold, italic, underlined, struck through,
 * lists, two sizes of heading, a link; for a message also code and a quote. In the format bar's
 * look; where it floats is its owner's.
 */

type Block = 'paragraph' | 'h1' | 'h2' | 'ul' | 'ol' | 'quote';

/** The buttons without the pill around them – standing in a field („Aa“). */
function BareBar({ 'aria-label': label, children }: { 'aria-label': string; children: ReactNode }) {
  return (
    <div role="toolbar" aria-label={label} className="flex flex-wrap items-center gap-1">
      {children}
    </div>
  );
}

export function RichFormatToolbar({
  chat = false,
  mail = false,
  bare = false,
  onLinking,
}: {
  /** A message's: code and a quote too. */
  chat?: boolean;
  /**
   * A mail's, as Gmail's: a font, a size, colours, where a paragraph stands, a quote,
   * taking it all off (`rich-format-mail.tsx`) – no headings (the size is the mail's).
   */
  mail?: boolean;
  /** No pill of its own: it stands in a field. */
  bare?: boolean;
  /** The link's address is being typed (its field has the focus, the text not). */
  onLinking?: (linking: boolean) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const [state, setState] = useState<{ formats: Set<TextFormatType>; block: Block; link: boolean }>(
    { formats: new Set(), block: 'paragraph', link: false },
  );
  const [linking, setLinkingState] = useState<string | null>(null);
  const setLinking = (next: string | null) => {
    setLinkingState(next);
    onLinking?.(next !== null);
  };
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          const node = selection.anchor.getNode();
          const formats = new Set(
            (['bold', 'italic', 'underline', 'strikethrough', 'code'] as const).filter((format) =>
              selection.hasFormat(format),
            ),
          );
          const heading = $findMatchingParent(node, $isHeadingNode);
          const list = $findMatchingParent(node, $isListNode);
          const block: Block = list
            ? list.getListType() === 'number'
              ? 'ol'
              : 'ul'
            : heading
              ? (heading.getTag() as 'h1' | 'h2')
              : $findMatchingParent(node, $isQuoteNode)
                ? 'quote'
                : 'paragraph';
          setState({ formats, block, link: $findMatchingParent(node, $isLinkNode) !== null });
        }),
      ),
    [editor],
  );
  const format = (type: TextFormatType) => editor.dispatchCommand(FORMAT_TEXT_COMMAND, type);
  const block = (next: 'paragraph' | 'h1' | 'h2' | 'quote') =>
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      $setBlocksType(selection, () =>
        next === 'paragraph'
          ? $createParagraphNode()
          : next === 'quote'
            ? $createQuoteNode()
            : $createHeadingNode(next),
      );
    });
  // A list's button again: back to lines.
  const list = (kind: 'ul' | 'ol') =>
    state.block === kind
      ? editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined)
      : editor.dispatchCommand(
          kind === 'ul' ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
          undefined,
        );
  const button = (Icon: PhosphorIcon, label: string, on: boolean, run: () => void) =>
    // A mail's: on or off, in a button group (shadcn's toggle, as the group's outlined buttons).
    mail ? (
      <Toggle
        key={label}
        aria-label={label}
        variant="outline"
        size="sm"
        isSelected={on}
        // Back into the words, where the format went.
        onChange={() => {
          run();
          editor.focus();
        }}
      >
        <Icon />
      </Toggle>
    ) : (
      <Button
        key={label}
        aria-label={label}
        size="icon-sm"
        aria-pressed={on}
        // Keeps the caret in the text.
        onMouseDown={(event) => event.preventDefault()}
        onPress={() => {
          const words = editor.getRootElement();
          if (words?.contains(document.activeElement)) return run();
          // Pressed with the caret elsewhere (one of the tools beside it): into the words first.
          words?.focus({ preventScroll: true });
          editor.focus(run);
        }}
        variant={on ? 'secondary' : 'ghost'}
        title={label}
      >
        <Icon />
      </Button>
    );
  if (linking !== null)
    return (
      <form
        className={cn('flex items-center gap-1', !bare && 'p-1')}
        onSubmit={(event) => {
          event.preventDefault();
          // Not the message's form around it too: that would send it.
          event.stopPropagation();
          const url = linking.trim();
          setLinking(null);
          if (!/^https?:\/\//i.test(url)) return;
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection) && selection.isCollapsed()) {
              const link = $createLinkNode(url);
              link.append($createTextNode(url));
              selection.insertNodes([link]);
            }
          });
          editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
          editor.focus();
        }}
      >
        <Input
          autoFocus
          value={linking}
          placeholder="https://"
          aria-label="Adresse des Links"
          onChange={(event) => setLinking(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') {
              event.preventDefault();
              setLinking(null);
              editor.focus();
            }
          }}
          className="w-56"
        />
        <Button
          type="submit"
          aria-label="Link setzen"
          size="icon-sm"
          variant="ghost"
          title="Link setzen"
        >
          <CheckIcon />
        </Button>
      </form>
    );
  const Bar = bare ? BareBar : Toolbar;
  const marks = (
    <>
      {button(TextBIcon, 'Fett (⌘B)', state.formats.has('bold'), () => format('bold'))}
      {button(TextItalicIcon, 'Kursiv (⌘I)', state.formats.has('italic'), () => format('italic'))}
      {button(TextUnderlineIcon, 'Unterstrichen (⌘U)', state.formats.has('underline'), () =>
        format('underline'),
      )}
      {button(TextStrikethroughIcon, 'Durchgestrichen', state.formats.has('strikethrough'), () =>
        format('strikethrough'),
      )}
    </>
  );
  const lists = (
    <>
      {button(ListBulletsIcon, 'Aufzählung (- )', state.block === 'ul', () => list('ul'))}
      {button(ListNumbersIcon, 'Nummerierung (1. )', state.block === 'ol', () => list('ol'))}
      {(chat || mail) &&
        button(QuotesIcon, 'Zitat (> )', state.block === 'quote', () =>
          block(state.block === 'quote' ? 'paragraph' : 'quote'),
        )}
    </>
  );
  const link = button(LinkSimpleIcon, state.link ? 'Link entfernen' : 'Link', state.link, () =>
    state.link ? editor.dispatchCommand(TOGGLE_LINK_COMMAND, null) : setLinking(''),
  );
  // A mail's: one row – the words (how they look), then the paragraphs (where they stand);
  // it wraps only where the column is too narrow (the user, 2026-12-21).
  if (mail)
    return (
      <Bar aria-label="Text formatieren">
        <div className="flex flex-wrap gap-2">
          <MailFontMenus />
          <ButtonGroup>{marks}</ButtonGroup>
          <MailColorButtons />
          <MailClearButton />
          <MailParagraphButtons />
          <ButtonGroup>
            {/* Aufzählung or Nummerierung: one menu, its icon the list one is in (the user,
                2026-12-21); the picked one again takes the list off. */}
            <MailMenuButton
              icon={state.block === 'ol' ? ListNumbersIcon : ListBulletsIcon}
              label="Liste"
              items={(
                [
                  ['ul', 'Aufzählung (- )', ListBulletsIcon],
                  ['ol', 'Nummerierung (1. )', ListNumbersIcon],
                ] as const
              ).map(([kind, label, Icon]) => ({
                label,
                icon: <Icon />,
                run: () => list(kind),
              }))}
            />
            {button(QuotesIcon, 'Zitat (> )', state.block === 'quote', () =>
              block(state.block === 'quote' ? 'paragraph' : 'quote'),
            )}
          </ButtonGroup>
          <ButtonGroup>{link}</ButtonGroup>
        </div>
      </Bar>
    );
  return (
    <Bar aria-label="Text formatieren">
      {marks}
      {chat && button(CodeIcon, 'Code (`)', state.formats.has('code'), () => format('code'))}
      <ToolbarSeparator />
      {lists}
      <ToolbarSeparator />
      {(
        [
          ['paragraph', 'Text', TextTIcon],
          ['h2', 'Groß (## )', TextHTwoIcon],
          ['h1', 'Überschrift (# )', TextHOneIcon],
        ] as const
      ).map(([tag, label, icon]) => button(icon, label, state.block === tag, () => block(tag)))}
      <ToolbarSeparator />
      {link}
    </Bar>
  );
}
