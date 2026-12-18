import { Fragment, type ReactNode, type RefObject } from 'react';
import type { Placement } from 'react-aria-components';
import { Icon, type IconName } from '@/components/icon';
import { Button, type ButtonProps } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { useMenuButton } from '@/hooks/use-menu-button';
import { cn } from '@/lib/utils';

export interface MenuAction {
  label: string;
  /** Tells apart actions with the same label (two agents of one name); the label by default. */
  key?: string;
  /** An icon name or any node, e.g. a brand mark. */
  icon: IconName | ReactNode;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  /** Greyed out and skipped by the arrow keys, with `title` as the reason. */
  disabled?: boolean;
  title?: string;
  /** A line above it: the start of another group (a call's agents, then its people). */
  divider?: boolean;
  /** A caption over the group it starts (the first action, or one with `divider`). */
  heading?: string;
}

/** A `position` utility without variant (`absolute`, `fixed`, `sticky`) among the classes. */
const isPositioned = (className: string | undefined) =>
  className?.split(/\s+/).some((token) => /^(absolute|fixed|sticky)$/.test(token)) ?? false;

interface MenuProps {
  /** Accessible name of the trigger, e.g. "Aktionen für „Q4 Strategie“". */
  label: string;
  actions: readonly MenuAction[];
  className?: string;
  /** Size of the icon trigger: `icon` 32px (default), `icon-sm` 28px, … */
  triggerSize?: 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg' | 'icon-xl';
  /** Look of the trigger: **ghost**, or `outline` over images (a card thumbnail). */
  triggerVariant?: ButtonProps['variant'];
  triggerClassName?: string;
  /**
   * A text button instead of the "…" icon, e.g. "Konto verbinden" with a chevron. `label` then
   * only names the menu. A node may hide its text on narrow screens (`max-sm:sr-only`).
   */
  triggerText?: ReactNode;
  /** The text trigger's leading icon, e.g. `add` for "Hinzufügen" – the icon trigger's in place of "…". */
  triggerIcon?: IconName;
  /** The text trigger shows a spinner and can't be opened, e.g. while an upload runs. */
  triggerLoading?: boolean;
  /** The first item is marked on open by a click too – the one meant most often (↵ picks it). */
  pickFirst?: boolean;
}

/**
 * The app's one action menu (CLAUDE.md „one behaviour everywhere“): a list of `MenuAction`s in
 * shadcn's dropdown menu on React Aria, from a "…" or text trigger – groups by `divider`, a
 * `heading`, danger tone, disabled with its reason. Enter/Space/↓ opens and focuses the first
 * item, ↑/↓/Home/End and the first letters move, Escape/Tab close.
 */
export function ActionMenu({
  label,
  actions,
  className,
  triggerSize = 'icon',
  triggerVariant = 'ghost',
  triggerClassName,
  triggerText,
  triggerIcon,
  triggerLoading,
  pickFirst = false,
}: MenuProps) {
  const { open, close, triggerRef, triggerProps, menuId, focusFirst } = useMenuButton();

  return (
    // `relative` unless the caller places the wrapper itself (`absolute top-2 right-2` on a card).
    <div className={cn(!isPositioned(className) && 'relative', className)}>
      {triggerText ? (
        <Button
          variant="outline"
          isPending={triggerLoading}
          {...triggerProps}
          className={triggerClassName}
        >
          {triggerLoading ? (
            <Spinner data-icon="inline-start" />
          ) : (
            triggerIcon && <Icon name={triggerIcon} data-icon="inline-start" />
          )}
          {triggerText}
          <Icon name="expandMore" data-icon="inline-end" />
        </Button>
      ) : (
        <Button
          aria-label={label}
          size={triggerSize}
          variant={triggerVariant}
          {...triggerProps}
          title={label}
          className={triggerClassName}
        >
          <Icon name={triggerIcon ?? 'moreVert'} />
        </Button>
      )}
      <ActionMenuPopover
        id={menuId}
        label={label}
        actions={actions}
        open={open}
        onClose={close}
        triggerRef={triggerRef}
        focusFirst={focusFirst || pickFirst}
      />
    </div>
  );
}

interface ContextMenuProps {
  /** Accessible name, e.g. "Aktionen für „Q4 Strategie“". */
  label: string;
  actions: readonly MenuAction[];
  /** Viewport point of the right click. */
  at: { x: number; y: number };
  onClose: () => void;
}

/**
 * The same menu at the pointer, for a right click (shadcn's context menu on React Aria). Mounted
 * while open; moved back inside the viewport near the edges.
 */
export function ActionContextMenu({ label, actions, at, onClose }: ContextMenuProps) {
  return <ActionMenuPopover label={label} actions={actions} open onClose={onClose} at={at} />;
}

interface ActionMenuPopoverProps {
  id?: string;
  label: string;
  actions: readonly MenuAction[];
  open: boolean;
  onClose: () => void;
  /** The trigger it hangs from – focus goes back to it; without, `at` places it. */
  triggerRef?: RefObject<HTMLElement | null>;
  /** A viewport point instead of the trigger (a right click): shadcn's context menu. */
  at?: { x: number; y: number };
  /** Focus the first item (keyboard, `pickFirst`) or only the menu itself, so ↑/↓ still work. */
  focusFirst?: boolean;
  /** Under the trigger, right edges in line (default) – `bottom start` for left edges. */
  placement?: Placement;
  className?: string;
}

/**
 * The open menu of `actions` – at its trigger (shadcn's dropdown menu) or at a point (its context
 * menu). Both stand on their own layer (`MenuLayer` in `components/ui/dropdown-menu.tsx`). A pick
 * closes it and hands the focus back to the trigger before the action runs, so a dialog it opens
 * gives the focus back there.
 */
export function ActionMenuPopover({
  id,
  label,
  actions,
  open,
  onClose,
  triggerRef,
  at,
  focusFirst = false,
  placement = 'bottom end',
  className,
}: ActionMenuPopoverProps) {
  const context = at !== undefined;
  const Item = context ? ContextMenuItem : DropdownMenuItem;
  const Separator = context ? ContextMenuSeparator : DropdownMenuSeparator;
  const Group = context ? ContextMenuGroup : DropdownMenuGroup;
  const Label = context ? ContextMenuLabel : DropdownMenuLabel;

  const select = (action: MenuAction) => {
    onClose();
    // Focus goes back to the trigger first, so a dialog opened by the action restores it on close.
    triggerRef?.current?.focus();
    action.onSelect();
  };

  // A group starts at the first action and at each `divider`.
  const groups = actions.reduce<MenuAction[][]>((all, action, index) => {
    if (index === 0 || action.divider) all.push([]);
    all[all.length - 1]!.push(action);
    return all;
  }, []);

  const items = groups.map((group, index) => (
    <Fragment key={group[0]!.key ?? group[0]!.label}>
      {index > 0 && <Separator />}
      <Group>
        {group[0]!.heading && <Label>{group[0]!.heading}</Label>}
        {group.map((action) => (
          <Item
            key={action.key ?? action.label}
            id={action.key ?? action.label}
            textValue={action.label}
            variant={action.tone === 'danger' ? 'destructive' : 'default'}
            isDisabled={action.disabled}
            // Disabled, it still takes the pointer: its `title` tells why.
            className="data-disabled:pointer-events-auto"
            onAction={() => select(action)}
          >
            {typeof action.icon === 'string' ? (
              <Icon name={action.icon as IconName} />
            ) : (
              action.icon
            )}
            <span title={action.title}>{action.label}</span>
          </Item>
        ))}
      </Group>
    </Fragment>
  ));
  const popover = {
    isOpen: open,
    onOpenChange: (next: boolean) => {
      if (!next) onClose();
    },
    // Its root is a dialog (React Aria) – named as the menu.
    'aria-label': label,
  };

  return at ? (
    <ContextMenu
      at={at}
      id={id}
      aria-label={label}
      focusFirst={focusFirst}
      // Wide as its longest item, not as the trigger (shadcn's `--trigger-width`).
      className={cn('w-auto', className)}
      popover={popover}
    >
      {items}
    </ContextMenu>
  ) : (
    <DropdownMenu
      id={id}
      aria-label={label}
      focusFirst={focusFirst}
      placement={placement}
      className={cn('w-auto', className)}
      popover={{ ...popover, ...(triggerRef && { triggerRef }) }}
    >
      {items}
    </DropdownMenu>
  );
}
