import type { KeyboardEvent, ReactNode, Ref } from 'react';
import {
  Link as LinkPrimitive,
  NavigationTree,
  NavigationTreeItem,
  NavigationTreeItemContent,
  type Key,
  type LinkProps,
  type NavigationTreeItemContentRenderProps,
  type NavigationTreeItemProps,
  type NavigationTreeItemRenderProps,
  type NavigationTreeProps,
} from 'react-aria-components';
import { isTextTarget } from '@/lib/dom';
import { Icon } from '@/components/icon';
import {
  SidebarMenuAction,
  SidebarMenuBadge,
  sidebarMenuButtonVariants,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

/*
 * A side bar's links, nested (areas under areas): React Aria's NavigationTree in shadcn's sidebar
 * menu look (`components/ui/sidebar.tsx`). One Tab stop; ↑ ↓ walk the rows, → ← open and close one
 * with rows under it, Enter follows its link (⌘-click and „In neuem Tab öffnen“ the real address –
 * `app/AriaRouter`). The row whose `href` is `selectedRoute` is the current one (`aria-current`,
 * `isCurrent`). A row is its `TreeLink` and what stands beside it (`TreeExpandButton`, a count) –
 * drops, a menu and anything else React Aria does not pass go on an element of the row's own.
 */

export type { Key };

export type TreeProps<T extends object> = Omit<NavigationTreeProps<T>, 'className'> & {
  className?: string;
  ref?: Ref<HTMLDivElement>;
};

/**
 * A field in a row (a name typed where it will stand) keeps its arrow keys: React Aria's row takes
 * them first (capture) to walk the tree. Stopped above it, they move the caret only.
 */
const keepFieldKeys = (event: KeyboardEvent<HTMLElement>) => {
  if (
    event.key.startsWith('Arrow') &&
    isTextTarget(event.target) &&
    // Not a field in what a row opens over the page (a menu, the colours): its keys bubble here too.
    event.currentTarget.contains(event.target as Node)
  )
    event.stopPropagation();
};

/** The keys a row uses: the arrows walk and open, Enter follows, Tab steps on. */
const ROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']);

/**
 * Every other key (Esc, ⌘A, a page's shortcuts, Shift+F10 for a menu around the tree) goes on as
 * from beside the tree: React Aria's row stops each key from what is in it – as React Aria does
 * with ↑ ↓, a copy is sent from the tree's parent; a page that takes it takes the key.
 */
const passOn = (event: KeyboardEvent<HTMLElement>) => {
  if (
    event.defaultPrevented ||
    ROW_KEYS.has(event.key) ||
    isTextTarget(event.target) ||
    !event.currentTarget.contains(event.target as Node)
  )
    return;
  const beside = event.currentTarget.closest('[role="treegrid"]')?.parentElement;
  if (!beside) return;
  const copy = new globalThis.KeyboardEvent(event.type, event.nativeEvent);
  beside.dispatchEvent(copy);
  if (copy.defaultPrevented) event.preventDefault();
};

/** The tree: its rows in a column. */
export function Tree<T extends object>({ className, ...props }: TreeProps<T>) {
  return (
    <div className="contents" onKeyDownCapture={keepFieldKeys}>
      <NavigationTree
        {...props}
        className={cn('flex w-full min-w-0 flex-col gap-0.5 outline-none', className)}
      />
    </div>
  );
}

export type TreeItemRenderProps = NavigationTreeItemRenderProps;
export type TreeRowRenderProps = NavigationTreeItemContentRenderProps;

export type TreeItemProps = Omit<NavigationTreeItemProps, 'className' | 'children'> & {
  /** The row's own look, by its state (`isCurrent`, `isExpanded` …). */
  className?: string | ((state: TreeItemRenderProps) => string);
  /** What the row shows: its `TreeLink`, what stands beside it – or by its state. */
  row: ReactNode | ((state: TreeRowRenderProps) => ReactNode);
  /** The rows under it (shown while it is open). */
  children?: ReactNode;
};

/** One row (shadcn's sidebar menu button), the rows under it after it. */
export function TreeItem({ className, row, children, ...props }: TreeItemProps) {
  return (
    <NavigationTreeItem
      {...props}
      className={(state) =>
        cn(
          sidebarMenuButtonVariants(),
          'relative outline-none data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-focus',
          typeof className === 'function' ? className(state) : className,
        )
      }
    >
      <NavigationTreeItemContent>
        {(state) => (
          <div className="contents" onKeyDown={passOn}>
            {typeof row === 'function' ? row(state) : row}
          </div>
        )}
      </NavigationTreeItemContent>
      {children}
    </NavigationTreeItem>
  );
}

/** The row's link: its `href` and `aria-current` come from the row (`TreeItem`). */
export function TreeLink({
  className,
  ...props
}: Omit<LinkProps, 'className' | 'href'> & { className?: string }) {
  return <LinkPrimitive {...props} className={cn('outline-none', className)} />;
}

/**
 * Opens and closes the rows under a row (React Aria's `slot="chevron"`), at the row's end –
 * shadcn's sidebar menu action.
 */
export function TreeExpandButton({
  isExpanded,
  label,
  className,
}: {
  isExpanded: boolean;
  /** Its name, open and closed: what it opens or closes. */
  label: string;
  className?: string;
}) {
  return (
    <SidebarMenuAction
      slot="chevron"
      aria-label={label}
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'icon-xs' }),
        'w-6 text-muted-foreground',
        className,
      )}
    >
      <Icon name={isExpanded ? 'expandMore' : 'chevronRight'} size={16} />
    </SidebarMenuAction>
  );
}

/** A row's count at its end (what is open, unread) – shadcn's sidebar menu badge. */
export function TreeCount({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <SidebarMenuBadge className={cn('px-0 font-normal text-fg-subtle', className)}>
      {count}
    </SidebarMenuBadge>
  );
}
