import type { ComponentProps, HTMLAttributes, MouseEvent, ReactNode } from 'react';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from './shadcn/item';
import { cn } from './shadcn/utils';

export type ListRowVariant = 'divided' | 'hover' | 'flush';

export interface RowListProps extends HTMLAttributes<HTMLDivElement> {
  /** Same variant as its rows. */
  variant?: ListRowVariant;
}

/** The list around `ListRow`s – shadcn's item group (`ui/shadcn/item.tsx`, `role="list"`). */
export function RowList({ variant = 'divided', className, ...props }: RowListProps) {
  // Divided rows draw their own rule and stand one under the other.
  return <ItemGroup className={cn(variant === 'divided' && 'gap-0', className)} {...props} />;
}

/** shadcn's item sizes for our insets (kept as props for our own look later). */
const ITEM_SIZE = { sm: 'sm', md: 'default', wide: 'sm', header: 'sm' } as const;

const TITLE_TONES = {
  fg: '',
  muted: 'text-muted-foreground',
  subtle: 'text-muted-foreground',
} as const;

export interface ListRowProps {
  /**
   * `divided`: a rule between rows (account logins, passkeys). `hover` (members) and `flush`
   * (invites): shadcn's plain item for now.
   */
  variant?: ListRowVariant;
  /** Inset: `md` shadcn's default item, the others its `sm` (our own insets come later). */
  padding?: keyof typeof ITEM_SIZE;
  /** Avatar or `IconTile`. */
  leading?: ReactNode;
  title: ReactNode;
  /** Next to the title, e.g. a `Badge`. */
  badge?: ReactNode;
  /** Second line (shadcn's item description), truncated. */
  subtitle?: ReactNode;
  /** Native tooltip on the whole subtitle line (e.g. the exact creation date). */
  subtitleTitle?: string;
  /** `tight`: 2px between title and subtitle (passkeys); default none. */
  textGap?: 'none' | 'tight';
  /** After the text, e.g. a `Select`, a `Badge`, a `Button` or a `Menu`. */
  trailing?: ReactNode;
  /**
   * Fixed 32px cell at the end for an optional icon button, so rows with and without one keep
   * their columns aligned. Rendered whenever the prop is given (also `null` / `false`).
   */
  actionSlot?: ReactNode;
  /** Title size: `sm` 14px (account), `body` 13px (workspace lists). */
  size?: 'sm' | 'body';
  /** `normal` for secondary lists (invites). */
  titleWeight?: 'medium' | 'normal';
  /** Defaults to `muted` when `dimmed`, else `fg`. */
  titleTone?: keyof typeof TITLE_TONES;
  /** Not connected / unavailable: muted title, faded leading. */
  dimmed?: boolean;
  /** `div` outside a list (e.g. the account menu header). */
  as?: 'li' | 'div';
  /** Layout only; the look comes from the props. */
  className?: string;
  /** Right click: the row's menu at the pointer (`ContextMenu`), as its `trailing` one. */
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  /** On the row itself: what picks it with others (`selectableItemProps`). */
  itemProps?: HTMLAttributes<HTMLElement>;
}

/**
 * A row in a settings list – shadcn's item (`ui/shadcn/item.tsx`): leading tile or avatar as its
 * media, title + subtitle, trailing controls as its actions.
 */
export function ListRow({
  variant = 'divided',
  padding = 'sm',
  leading,
  title,
  badge,
  subtitle,
  subtitleTitle,
  textGap = 'none',
  trailing,
  actionSlot,
  size = 'sm',
  titleWeight = 'medium',
  titleTone,
  dimmed = false,
  as = 'li',
  className,
  onContextMenu,
  itemProps,
}: ListRowProps) {
  return (
    <Item
      // Our rows' handlers take any element; React Aria's link props type `onFocus` narrower.
      {...(itemProps as ComponentProps<typeof Item>)}
      role={as === 'li' ? 'listitem' : itemProps?.role}
      size={ITEM_SIZE[padding]}
      onContextMenu={onContextMenu}
      className={cn(
        'flex-nowrap',
        // A rule under each but the last (shadcn's border is the row's own, so no `divide-y`).
        variant === 'divided' && 'rounded-none border-0 border-b border-border last:border-b-0',
        className,
      )}
    >
      {leading && (
        <ItemMedia className={cn(dimmed && 'opacity-60')} data-slot="leading">
          {leading}
        </ItemMedia>
      )}
      <ItemContent className={cn('min-w-0', textGap === 'tight' ? 'gap-0.5' : 'gap-0')}>
        <ItemTitle
          className={cn(
            'max-w-full min-w-0',
            size === 'body' && 'text-body',
            titleWeight === 'normal' && 'font-normal',
            TITLE_TONES[titleTone ?? (dimmed ? 'muted' : 'fg')],
          )}
        >
          <span className="truncate">{title}</span>
          {badge}
        </ItemTitle>
        {subtitle !== undefined && (
          <ItemDescription className="line-clamp-none truncate" title={subtitleTitle}>
            {subtitle}
          </ItemDescription>
        )}
      </ItemContent>
      {trailing && <ItemActions>{trailing}</ItemActions>}
      {actionSlot !== undefined && (
        <ItemActions className="w-8 shrink-0 justify-end" data-slot="action">
          {actionSlot}
        </ItemActions>
      )}
    </Item>
  );
}
