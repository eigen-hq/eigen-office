import {
  Fragment,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { Placement } from 'react-aria-components';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { Button, type ButtonSize } from './Button';
import { Icon, type IconName } from '@/components/icon';
import { IconButton, type IconButtonSize, type IconButtonVariant } from './IconButton';
import {
  ContextMenu as ContextMenuContent,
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
import { cn } from '@/lib/utils';
import { useMenuButton } from './hooks/useMenuButton';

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

const FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Where Tab stops in `root`, in order (the open menu's own layer aside). */
const tabStops = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.closest('[hidden], [inert], [data-floating-menu]') &&
      element.getClientRects().length > 0,
  );

/** A `position` utility without variant (`absolute`, `fixed`, `sticky`) among the classes. */
const isPositioned = (className: string | undefined) =>
  className?.split(/\s+/).some((token) => /^(absolute|fixed|sticky)$/.test(token)) ?? false;

interface MenuProps {
  /** Accessible name of the trigger, e.g. "Aktionen für „Q4 Strategie“". */
  label: string;
  actions: readonly MenuAction[];
  className?: string;
  /** Size of the `IconButton` trigger: `sm` 32px (default), `compact` 28px, … */
  triggerSize?: IconButtonSize;
  /** Look of the trigger: **ghost**, or `glass` over images (a card thumbnail). */
  triggerVariant?: IconButtonVariant;
  triggerClassName?: string;
  /**
   * A text button instead of the "…" icon, e.g. "Konto verbinden" with a chevron. `label` then
   * only names the menu. A node may hide its text on narrow screens (`max-sm:sr-only`).
   */
  triggerText?: ReactNode;
  /** The text trigger's leading icon, e.g. `add` for "Hinzufügen" – the icon trigger's in place of "…". */
  triggerIcon?: IconName;
  /** The icon trigger's shape – `round` among a call's buttons. */
  triggerShape?: 'square' | 'round';
  /** The text trigger's size: `sm` (default), `toolbar` next to a filter. */
  triggerTextSize?: ButtonSize;
  /** The text trigger shows a spinner and can't be opened, e.g. while an upload runs. */
  triggerLoading?: boolean;
  /** The first item is marked on open by a click too – the one meant most often (↵ picks it). */
  pickFirst?: boolean;
}

/**
 * Icon-triggered action menu (shadcn's dropdown menu on React Aria): Enter/Space/↓ opens and
 * focuses the first item, ↑/↓/Home/End and the first letters move, Escape/Tab close.
 */
export function Menu({
  label,
  actions,
  className,
  triggerSize = 'sm',
  triggerVariant,
  triggerClassName,
  triggerText,
  triggerIcon,
  triggerShape,
  triggerTextSize = 'sm',
  triggerLoading,
  pickFirst = false,
}: MenuProps) {
  const { open, close, triggerRef, triggerProps, menuId, focusFirst } = useMenuButton();

  return (
    // `relative` unless the caller places the wrapper itself (`absolute top-2 right-2` on a card).
    <div className={cn(!isPositioned(className) && 'relative', className)}>
      {triggerText ? (
        <Button
          variant="secondary"
          size={triggerTextSize}
          icon={triggerIcon}
          trailingIcon="expandMore"
          loading={triggerLoading}
          className={triggerClassName}
          {...triggerProps}
        >
          {triggerText}
        </Button>
      ) : (
        <IconButton
          icon={triggerIcon ?? 'moreVert'}
          label={label}
          shape={triggerShape}
          size={triggerSize}
          variant={triggerVariant}
          className={triggerClassName}
          {...triggerProps}
        />
      )}
      <MenuPopover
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
export function ContextMenu({ label, actions, at, onClose }: ContextMenuProps) {
  return <MenuPopover label={label} actions={actions} open onClose={onClose} at={at} />;
}

interface MenuPopoverProps {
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
 * The open menu, on a layer of its own in `<body>` – or in the element shown fullscreen (the
 * viewer, F): nothing outside shows. Over a React Aria modal it stays visible and pressable as a
 * top layer (`data-react-aria-top-layer`).
 * The layer counts as an overlay (`inOverlay`) and as a floating menu (`data-floating-menu`),
 * the press that closes the menu outside included.
 */
export function MenuPopover({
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
}: MenuPopoverProps) {
  // While open, the page's keys step back (`overlayOpen`).
  useOpenOverlay(open, 'menu');
  const [container, setContainer] = useState<Element | null>(null);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const atX = at?.x;
  const atY = at?.y;
  useLayoutEffect(() => {
    if (!open) return;
    const from =
      atX !== undefined && atY !== undefined
        ? (document.elementFromPoint(atX, atY) ?? document.activeElement)
        : triggerRef?.current;
    const full = document.fullscreenElement;
    setContainer(full && from && full.contains(from) ? full : document.body);
  }, [open, atX, atY, triggerRef]);
  // Kept once there (`container`), so the menu can play its way out.
  if (!container) return null;

  const context = at !== undefined;
  const Content = context ? ContextMenuContent : DropdownMenu;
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

  // A portal still bubbles React events to its owner: a press in a right click's menu must not
  // also reach the slide it was opened on (and place a comment there).
  const stop = (event: SyntheticEvent) => {
    if (context) event.stopPropagation();
  };

  return createPortal(
    <div
      ref={setLayer}
      className="contents"
      data-floating-menu=""
      // Over an open React Aria modal (`Dialog`) it stays reachable: what is added outside a modal
      // is hidden unless marked as its own layer.
      data-react-aria-top-layer="true"
      {...{ [OVERLAY_ATTR]: '' }}
      onClick={stop}
      onPointerDown={(event) => {
        stop(event);
        // Top layer: React Aria counts a press here as inside and leaves the menu open – a press
        // beside the menu (on its underlay) closes it.
        if (!(event.target as Element).closest('[data-slot$="-menu-content"]')) onClose();
      }}
      onPointerUp={stop}
      onMouseDown={stop}
      onContextMenu={(event) => {
        // No browser menu over the menu; a right click beside it closes it.
        event.preventDefault();
        event.stopPropagation();
        if (!(event.target as Element).closest('[data-slot$="-menu-content"]')) onClose();
      }}
      onFocus={(event) => {
        // React Aria focuses the menu itself before its first item and, opened without a pointer
        // (a screen reader's click), drops the item's focus when the menu's came first.
        const entered = !event.currentTarget.contains(event.relatedTarget as Node | null);
        if (focusFirst && entered && event.target.getAttribute('role') === 'menu') {
          event.target
            .querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
            ?.focus();
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        // Tab leaves the menu (it does not go round in it): on to the control after the trigger
        // (Shift+Tab: before it), as if the menu had never been open.
        event.preventDefault();
        onClose();
        const trigger = triggerRef?.current;
        if (!trigger) return;
        const step = event.shiftKey ? -1 : 1;
        // Once closed: open, the page outside the menu is inert.
        requestAnimationFrame(() => {
          const stops = tabStops(trigger.closest('[data-modal]') ?? document.body);
          const at = stops.indexOf(trigger);
          // Hung from no stop (a folded bar's row): the focus goes back where it was.
          if (at >= 0) (stops[at + step] ?? trigger).focus();
        });
      }}
    >
      {layer && (
        <Content
          id={id}
          aria-label={label}
          autoFocus={focusFirst ? 'first' : true}
          placement={context ? 'bottom start' : placement}
          // Wide as its longest item, not as the trigger (shadcn's `--trigger-width`).
          className={cn('w-auto', className)}
          popover={{
            isOpen: open,
            onOpenChange: (next) => {
              if (!next) onClose();
            },
            UNSTABLE_portalContainer: layer,
            // Its root is a dialog (React Aria) – named as the menu.
            'aria-label': label,
            ...(at
              ? { triggerRef: { current: layer }, getTargetRect: () => new DOMRect(at.x, at.y) }
              : { triggerRef: triggerRef! }),
            ...{ 'data-popover-panel': '' },
          }}
        >
          {groups.map((group, index) => (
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
          ))}
        </Content>
      )}
    </div>,
    container,
  );
}
