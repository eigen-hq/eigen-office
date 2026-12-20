import { Fragment, type ReactNode } from 'react';
import { LinkCard, LinkChip } from '@/lib/links';
import { cn } from '@/lib/utils';
import { RICH_THEME as THEME } from './rich-theme';
import { CheckIcon } from '@phosphor-icons/react';

/*
 * Rich text shown without its editor (the chat's answers): Lexical's serialised state walked into
 * elements – safe by construction, links only http(s). A bare address (a link whose words are its
 * address) is its chip, alone in a paragraph its card; named links stay words (`lib/links`).
 */

type Serialized = {
  type?: string;
  children?: Serialized[];
  text?: string;
  format?: number;
  tag?: string;
  listType?: string;
  url?: string;
  /** A task list's item (`- [ ]` / `- [x]`). */
  checked?: boolean;
};

/** Lexical's format bits. */
const BOLD = 1;
const ITALIC = 2;
const STRIKE = 4;
const UNDERLINE = 8;

/** A sticker's rich text shown (no editor): its state walked into elements, safe by construction. */
export function RichText({
  rich,
  className,
  renderText = plain,
}: {
  rich: Record<string, unknown>;
  className?: string;
  /** A text run's content, drawn as the place wants it (named things as chips). */
  renderText?: (text: string) => ReactNode;
}) {
  const root = (rich as { root?: Serialized }).root;
  return <div className={className}>{render(root?.children ?? [], renderText)}</div>;
}

const plain = (text: string) => text;

const WEB = /^https?:\/\//i;

/** A link whose words are its own address – written bare, not named. */
function bareUrl(node: Serialized | undefined): string | null {
  if (!node || (node.type !== 'link' && node.type !== 'autolink')) return null;
  const url = node.url ?? '';
  if (!WEB.test(url)) return null;
  const words = (node.children ?? []).map((child) => child.text ?? '').join('');
  return words === url || words === url.replace(/^https?:\/\//i, '') ? url : null;
}

function render(nodes: Serialized[], text: (text: string) => ReactNode): ReactNode {
  return nodes.map((node, index) => <Fragment key={index}>{renderNode(node, text)}</Fragment>);
}

function renderNode(node: Serialized, text: (text: string) => ReactNode): ReactNode {
  const children = render(node.children ?? [], text);
  switch (node.type) {
    case 'text': {
      const bits = node.format ?? 0;
      return (
        <span
          className={cn(
            bits & BOLD && THEME.text.bold,
            bits & ITALIC && THEME.text.italic,
            bits & UNDERLINE && !(bits & STRIKE) && THEME.text.underline,
            bits & STRIKE && !(bits & UNDERLINE) && THEME.text.strikethrough,
            bits & UNDERLINE && bits & STRIKE && THEME.text.underlineStrikethrough,
          )}
        >
          {text(node.text ?? '')}
        </span>
      );
    }
    case 'linebreak':
      return <br />;
    case 'link':
    case 'autolink': {
      const bare = bareUrl(node);
      if (bare) return <LinkChip url={bare} className="nodrag" />;
      return WEB.test(node.url ?? '') ? (
        <a
          href={node.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(THEME.link, 'nodrag')}
        >
          {children}
        </a>
      ) : (
        children
      );
    }
    case 'heading':
      return node.tag === 'h1' ? (
        <p className={THEME.heading.h1}>{children}</p>
      ) : (
        <p className={THEME.heading.h2}>{children}</p>
      );
    case 'list':
      return node.listType === 'number' ? (
        <ol className={THEME.list.ol}>{children}</ol>
      ) : (
        <ul className={THEME.list.ul}>{children}</ul>
      );
    case 'listitem': {
      // A task list's item: its box before it, a ticked one struck and faint (as on a page).
      if (typeof node.checked === 'boolean') {
        return (
          <li
            className={cn(
              THEME.list.listitem,
              'relative list-none',
              node.checked && 'text-muted-foreground line-through',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'absolute top-[0.27em] -left-[1.2em] flex size-[0.9em] items-center justify-center rounded-[3px]',
                node.checked
                  ? 'bg-foreground text-[var(--secondary)]'
                  : 'shadow-[inset_0_0_0_1.5px_var(--muted-foreground)]',
              )}
            >
              {node.checked && <CheckIcon className="size-3 shrink-0" />}
            </span>
            <span className="sr-only">{node.checked ? 'Erledigt: ' : 'Offen: '}</span>
            {children}
          </li>
        );
      }
      // An item that only holds the list under it: no bullet of its own (Lexical's nesting).
      const holder = node.children?.length === 1 && node.children[0]?.type === 'list';
      return (
        <li className={cn(THEME.list.listitem, holder && THEME.list.nested.listitem)}>
          {children}
        </li>
      );
    }
    default: {
      const lone = node.children?.length === 1 ? bareUrl(node.children[0]) : null;
      if (lone) {
        return (
          <div className={cn(THEME.paragraph, 'py-0.5')}>
            <LinkCard url={lone} className="nodrag" fallback={<LinkChip url={lone} />} />
          </div>
        );
      }
      return <p className={THEME.paragraph}>{node.children?.length ? children : <br />}</p>;
    }
  }
}
