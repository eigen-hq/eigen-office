import * as React from 'react';
import { createPortal } from 'react-dom';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import {
  composeRenderProps,
  Header as HeaderPrimitive,
  MenuItem as MenuItemPrimitive,
  Menu as MenuPrimitive,
  MenuSection as MenuSectionPrimitive,
  MenuTrigger as MenuTriggerPrimitive,
  OverlayTriggerStateContext,
  Popover as PopoverPrimitive,
  PopoverContext,
  Separator as SeparatorPrimitive,
  SubmenuTrigger as SubmenuTriggerPrimitive,
  type MenuItemProps as MenuItemPrimitiveProps,
  type MenuSectionProps as MenuSectionPrimitiveProps,
  type PopoverProps as PopoverPrimitiveProps,
  useSlottedContext,
} from 'react-aria-components';
import { Icon } from '@/components/icon';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { MODAL_ATTR } from '@/hooks/use-modal';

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

/**
 * Ours: the layer an open menu lives on (shadcn's dropdown and context menu), in `<body>` – or in
 * the element shown fullscreen (the viewer, F): nothing outside shows. Over a React Aria modal it
 * stays visible and pressable as a top layer (`data-react-aria-top-layer`): a press beside the
 * menu (on its underlay) closes it, a right click beside it too (no browser menu over a menu).
 * It counts as an overlay (`inOverlay`, `useOpenOverlay`) and as a floating menu
 * (`data-floating-menu`). Tab leaves the menu – on to the control after the trigger (Shift+Tab:
 * before it), as if it had never been open. `focusFirst`: the first item takes the focus (opened
 * by a key), else the menu itself, so ↑/↓ still work. A context menu's events stay its own (a
 * portal still bubbles them to its owner – a press in it must not place a comment on the slide).
 */
function MenuLayer({
  isOpen,
  onClose,
  triggerRef,
  at,
  focusFirst = false,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<Element | null> | undefined;
  /** A context menu's viewport point (its events stay inside). */
  at?: { x: number; y: number } | undefined;
  focusFirst?: boolean | undefined;
  children: (layer: HTMLDivElement) => React.ReactNode;
}) {
  // While open, the page's keys step back (`overlayOpen`).
  useOpenOverlay(isOpen, 'menu');
  const [container, setContainer] = React.useState<Element | null>(null);
  const [layer, setLayer] = React.useState<HTMLDivElement | null>(null);
  const atX = at?.x;
  const atY = at?.y;
  React.useLayoutEffect(() => {
    if (!isOpen) return;
    const from =
      atX !== undefined && atY !== undefined
        ? (document.elementFromPoint(atX, atY) ?? document.activeElement)
        : triggerRef?.current;
    const full = document.fullscreenElement;
    setContainer(full && from && full.contains(from) ? full : document.body);
  }, [isOpen, atX, atY, triggerRef]);
  // Kept once there (`container`), so the menu can play its way out.
  if (!container) return null;
  const context = at !== undefined;
  const stop = (event: React.SyntheticEvent) => {
    if (context) event.stopPropagation();
  };
  const inMenu = (target: EventTarget) =>
    (target as Element).closest(
      '[data-slot$="-menu-content"], [data-slot$="-menu-sub-content"]',
    ) !== null;

  return createPortal(
    <div
      ref={setLayer}
      className="contents"
      data-floating-menu=""
      data-react-aria-top-layer="true"
      {...{ [OVERLAY_ATTR]: '' }}
      onClick={stop}
      onPointerDown={(event) => {
        stop(event);
        // Top layer: React Aria counts a press here as inside and leaves the menu open.
        if (!inMenu(event.target)) onClose();
      }}
      onPointerUp={stop}
      onMouseDown={stop}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!inMenu(event.target)) onClose();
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
        event.preventDefault();
        onClose();
        const trigger = triggerRef?.current;
        if (!(trigger instanceof HTMLElement)) return;
        const step = event.shiftKey ? -1 : 1;
        // Once closed: open, the page outside the menu is inert.
        requestAnimationFrame(() => {
          const stops = tabStops(trigger.closest(`[${MODAL_ATTR}]`) ?? document.body);
          const index = stops.indexOf(trigger);
          // Hung from no stop (a folded bar's row): the focus goes back where it was.
          if (index >= 0) (stops[index + step] ?? trigger).focus();
        });
      }}
    >
      {layer && children(layer)}
    </div>,
    container,
  );
}

function DropdownMenuTrigger({ ...props }: React.ComponentProps<typeof MenuTriggerPrimitive>) {
  return <MenuTriggerPrimitive data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuPopover({
  'data-slot': dataSlot = 'dropdown-menu-content',
  placement = 'bottom start',
  offset = 4,
  crossOffset = 0,
  className,
  popover,
  children,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive<object>>, 'children' | 'className'> &
  Pick<React.ComponentProps<typeof PopoverPrimitive>, 'placement' | 'offset' | 'crossOffset'> & {
    'data-slot'?: string;
    className?: string;
    children?: React.ReactNode;
    /** Ours: the rest of the popover's props (open state, anchor, portal) for a menu without trigger. */
    popover?: Omit<PopoverPrimitiveProps, 'children' | 'className' | 'style'>;
  }) {
  return (
    <PopoverPrimitive
      data-slot={dataSlot}
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      {...popover}
      className={cn(
        'z-50 w-(--trigger-width) min-w-32 origin-(--trigger-anchor-point) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:overflow-hidden data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2 **:data-[slot$=-item]:data-focused:bg-foreground/10',
        className,
      )}
    >
      <MenuPrimitive
        className="max-h-[inherit] overflow-x-hidden overflow-y-auto outline-hidden"
        {...props}
      >
        {children}
      </MenuPrimitive>
    </PopoverPrimitive>
  );
}

function DropdownMenu({
  popover,
  focusFirst,
  autoFocus,
  ...props
}: React.ComponentProps<typeof DropdownMenuPopover> & {
  /** Ours: the first item takes the focus (opened by a key, or the one meant most often). */
  focusFirst?: boolean;
}) {
  // Ours: on its own layer (`MenuLayer`) – open state and trigger from `popover` (a menu without
  // trigger) or from the `DropdownMenuTrigger` around it.
  const triggerState = React.useContext(OverlayTriggerStateContext);
  const triggerContext = useSlottedContext(PopoverContext);
  const isOpen = popover?.isOpen ?? triggerState?.isOpen ?? false;
  const onOpenChange = popover?.onOpenChange;
  return (
    <MenuLayer
      isOpen={isOpen}
      onClose={() => (onOpenChange ? onOpenChange(false) : triggerState?.close())}
      triggerRef={popover?.triggerRef ?? triggerContext?.triggerRef}
      focusFirst={focusFirst}
    >
      {(layer) => (
        <DropdownMenuPopover
          autoFocus={focusFirst ? 'first' : (autoFocus ?? true)}
          {...props}
          popover={{
            ...popover,
            UNSTABLE_portalContainer: layer,
            ...{ 'data-popover-panel': '' },
          }}
        />
      )}
    </MenuLayer>
  );
}

/**
 * Ours: the menu's items standing in place – in a panel that is open already (a popover's rows,
 * the account panel), no layer or popover of its own. React Aria's Menu: ↑ ↓ Home End and the
 * first letters move, ↵ and a press pick (`onAction`, also on the picked one of a
 * `selectionMode="single"` row of choices), one Tab stop.
 */
function DropdownMenuInline<T extends object>({
  className,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive<T>>, 'className'> & { className?: string }) {
  return (
    <MenuPrimitive
      data-slot="dropdown-menu-inline"
      className={cn(
        // Its items as tall and inset as the panel's buttons beside them (shadcn's `default`).
        'flex flex-col outline-hidden *:data-[slot=dropdown-menu-item]:min-h-8 *:data-[slot=dropdown-menu-item]:px-2.5 **:data-[slot$=-item]:data-focused:bg-foreground/10',
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuGroup({
  ...props
}: Omit<MenuSectionPrimitiveProps<object>, 'children'> & {
  children?: React.ReactNode;
}) {
  return <MenuSectionPrimitive data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof HeaderPrimitive> & {
  inset?: boolean;
}) {
  return (
    <HeaderPrimitive
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        'px-1.5 py-1 text-xs font-medium text-muted-foreground data-inset:pl-7',
        className,
      )}
      {...props}
    />
  );
}

const dropdownMenuItemVariants = cva(
  'group/dropdown-menu-item relative flex cursor-default items-center outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      selectionMode: {
        none: "gap-1.5 rounded-md px-1.5 py-1 text-sm focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
        single:
          "gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 [&_svg:not([class*='size-'])]:size-4",
        multiple:
          "gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 [&_svg:not([class*='size-'])]:size-4",
      },
    },
  },
);

function DropdownMenuItem({
  className,
  inset,
  variant = 'default',
  children,
  ...props
}: MenuItemPrimitiveProps<object> & {
  inset?: boolean;
  variant?: 'default' | 'destructive';
}) {
  return (
    <MenuItemPrimitive
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      textValue={typeof children === 'string' ? children : props.textValue}
      className={composeRenderProps(className, (className, { selectionMode }) =>
        cn(dropdownMenuItemVariants({ selectionMode }), className),
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected, selectionMode }) => (
        <>
          {selectionMode !== 'none' ? (
            <span
              className="pointer-events-none absolute right-2 flex items-center justify-center"
              data-slot={
                selectionMode === 'single'
                  ? 'dropdown-menu-radio-item-indicator'
                  : 'dropdown-menu-checkbox-item-indicator'
              }
            >
              {isSelected ? <Icon name="check" /> : null}
            </span>
          ) : null}
          {children}
        </>
      ))}
    </MenuItemPrimitive>
  );
}

function DropdownMenuSub({ ...props }: React.ComponentProps<typeof SubmenuTriggerPrimitive>) {
  return <SubmenuTriggerPrimitive data-slot="dropdown-menu-sub" {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: MenuItemPrimitiveProps<object> & {
  inset?: boolean;
}) {
  return (
    <MenuItemPrimitive
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      textValue={typeof children === 'string' ? children : props.textValue}
      className={cn(
        "flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children) => (
        <>
          {children}
          <Icon name="chevronRight" className="ml-auto" />
        </>
      ))}
    </MenuItemPrimitive>
  );
}

function DropdownMenuSubContent({
  placement = 'end top',
  crossOffset = -3,
  offset = 0,
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPopover>) {
  return (
    <DropdownMenuPopover
      data-slot="dropdown-menu-sub-content"
      className={cn(
        'w-auto min-w-[96px] rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-100',
        className,
      )}
      placement={placement}
      crossOffset={crossOffset}
      offset={offset}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground',
        className,
      )}
      {...props}
    />
  );
}

export {
  MenuLayer,
  DropdownMenuTrigger,
  DropdownMenu,
  DropdownMenuInline,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
