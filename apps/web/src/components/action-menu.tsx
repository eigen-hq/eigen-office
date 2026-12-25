import { Fragment, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button as ButtonPrimitive, PopoverContext } from 'react-aria-components';
import { PageAction } from '@/components/page-action';
import { PickSubTrigger } from '@/components/pick-sub-trigger';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { edgeOf, MENU_GAP, useHeldMenu, type MenuPlace } from '@/hooks/use-row-menu';
import { askAt } from '@/lib/asked-at';
import { useBarMenu, useInBar } from '@/lib/path-end';
import { cn } from '@/lib/utils';
import {
  CaretDownIcon,
  DotsThreeVerticalIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

export interface MenuAction {
  label: string;
  /** Tells apart actions with the same label (two agents of one name); the label by default. */
  key?: string;
  /** An icon name or any node, e.g. a brand mark. */
  icon: ReactNode;
  onSelect: () => void;
  tone?: 'default' | 'danger';
  /** Greyed out and skipped by the arrow keys, with `title` as the reason. */
  disabled?: boolean;
  title?: string;
  /** A line above it: the start of another group (a call's agents, then its people). */
  divider?: boolean;
  /** A caption over the group it starts (the first action, or one with `divider`). */
  heading?: string;
  /**
   * Opens a menu of its own beside it (shadcn's sub menu) instead of acting; `onSelect` unused –
   * but with `pickable`, where a click acts and only the pointer over it opens the menu.
   */
  submenu?: readonly MenuAction[];
  pickable?: boolean;
  /**
   * A switch: on or off, shown by shadcn's check, a pick turns it (`onSelect`). Its group (from
   * its `divider`) holds switches only.
   */
  checked?: boolean;
  /**
   * One of several, of which one is on: shown by the same check, a pick closes the menu. Its group
   * (from its `divider`) holds only such.
   */
  picked?: boolean;
  /**
   * Its group (from its `divider`) stands side by side, each its icon alone with the label as its
   * name – the emoji of a message's menu.
   */
  tile?: boolean;
  /** Gets and loses the focus – by the arrow keys or the pointer: a preview of what it picks. */
  onFocusChange?: (focused: boolean) => void;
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
  triggerSize?: 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg';
  /** Look of the trigger: **ghost**, or `outline` over images (a card thumbnail). */
  triggerVariant?: React.ComponentProps<typeof Button>['variant'];
  triggerClassName?: string;
  /**
   * A text button instead of the "…" icon, e.g. "Konto verbinden" with a chevron. `label` then
   * only names the menu. A node may hide its text on narrow screens (`max-sm:sr-only`).
   */
  triggerText?: ReactNode;
  /**
   * The text trigger's icon after the words in place of the chevron, e.g. `add` for „Neue Regel“
   * (what makes something new has its icon on the right) – the icon trigger's in place of "…".
   */
  triggerIcon?: PhosphorIcon;
  /** Under its icon in the phone's bar (`PageAction`). */
  triggerWord?: string;
  /** The first item is marked on open by a click too – the one meant most often (↵ picks it). */
  pickFirst?: boolean;
  /**
   * The thing itself as the trigger – shadcn's small button in `triggerVariant` with this in it, no
   * chevron (a person on a mail: their name opens what one can do with them).
   */
  triggerChip?: ReactNode;
  /** The tooltip on the thing as trigger (`triggerChip`), e.g. the address. */
  triggerTitle?: string;
  /**
   * `triggerChip` as plain words, no button's look – React Aria's bare button with shadcn's focus
   * ring; its words' look from `triggerClassName` (a mail's sender, as the list shows it).
   */
  triggerPlain?: boolean;
  /**
   * Which edge of the trigger the menu hangs from: `start` where the trigger stands at the left or
   * on a tile.
   */
  align?: 'start' | 'end';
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
  triggerVariant,
  triggerClassName,
  triggerText,
  triggerIcon: TriggerIcon,
  triggerWord = TriggerIcon ? label : 'Mehr',
  pickFirst = false,
  triggerChip,
  triggerTitle,
  triggerPlain = false,
  align = triggerChip ? 'start' : 'end',
}: MenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inBar = useInBar();
  const barMenu = useBarMenu();
  const items = useActionItems(actions, false, triggerRef);
  // The thing's own trigger (`triggerChip`): what it stands for in shadcn's tooltip on hover.
  const tip = (trigger: ReactNode) =>
    triggerTitle ? (
      <TooltipTrigger>
        {trigger}
        <Tooltip>{triggerTitle}</Tooltip>
      </TooltipTrigger>
    ) : (
      trigger
    );

  return (
    // `relative` unless the caller places the wrapper itself (`absolute top-2 right-2` on a card).
    <div
      className={cn(
        !isPositioned(className) && 'relative',
        className,
        inBar && 'flex min-w-0 flex-1',
      )}
    >
      {/* shadcn's dropdown menu: Enter/Space/↓ open it with the first item focused, a click with
          the menu itself (React Aria's MenuTrigger). */}
      <DropdownMenuTrigger>
        {inBar ? (
          <PageAction
            ref={triggerRef}
            icon={TriggerIcon ? <TriggerIcon /> : <DotsThreeVerticalIcon />}
            label={label}
            word={triggerWord}
          />
        ) : triggerChip && triggerPlain ? (
          tip(
            <ButtonPrimitive
              ref={triggerRef}
              aria-label={label}
              className={cn(
                'min-w-0 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                triggerClassName,
              )}
            >
              {triggerChip}
            </ButtonPrimitive>,
          )
        ) : triggerChip ? (
          tip(
            <Button
              ref={triggerRef}
              variant={triggerVariant ?? 'ghost'}
              size="sm"
              className={triggerClassName}
            >
              {triggerChip}
            </Button>,
          )
        ) : triggerText ? (
          <Button
            ref={triggerRef}
            variant={triggerVariant ?? 'outline'}
            className={triggerClassName}
          >
            {triggerText}
            {TriggerIcon ? (
              <TriggerIcon data-icon="inline-end" />
            ) : (
              <CaretDownIcon data-icon="inline-end" />
            )}
          </Button>
        ) : (
          <Button
            ref={triggerRef}
            aria-label={label}
            size={triggerSize}
            variant={triggerVariant ?? 'ghost'}
            title={label}
            className={triggerClassName}
          >
            {TriggerIcon ? <TriggerIcon /> : <DotsThreeVerticalIcon />}
          </Button>
        )}
        <DropdownMenu
          aria-label={label}
          {...(pickFirst && { autoFocus: 'first' as const })}
          // A thing as its trigger (`triggerChip`): under it from its left edge, as a name's menu.
          placement={align === 'start' ? 'bottom start' : 'bottom end'}
          // Wide as its longest item, not as the trigger (shadcn's `--trigger-width`). `w-max`, not
          // `w-auto`: near the window's edge an auto width shrinks to the room between where React
          // Aria first puts it and the edge, then grows once moved – in Safari a menu sliding in and
          // rewrapping.
          className="w-max"
          {...barMenu}
        >
          {items}
        </DropdownMenu>
      </DropdownMenuTrigger>
    </div>
  );
}

/**
 * A button of its own whose press opens `actions` under it – an action with a `submenu` standing
 * as a button (the selection bar's „Status“). `children`: the button, shadcn's as it is.
 */
export function ActionMenuButton({
  label,
  actions,
  children,
}: {
  label: string;
  actions: readonly MenuAction[];
  children: ReactNode;
}) {
  const items = useActionItems(actions, false);
  return (
    <DropdownMenuTrigger>
      {children}
      <DropdownMenu aria-label={label} placement="bottom start" className="w-max">
        {items}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}

interface ContextMenuProps {
  /** Accessible name, e.g. "Aktionen für „Q4 Strategie“". */
  label: string;
  actions: readonly MenuAction[];
  /** Where in the window: the point of the right click, or the box of what is held. */
  at: MenuPlace;
  onClose: () => void;
}

/**
 * The same menu at the pointer, for a right click (shadcn's context menu on React Aria). Mounted
 * while open; moved back inside the viewport near the edges.
 */
export function ActionContextMenu({ label, actions, at, onClose }: ContextMenuProps) {
  const items = useActionItems(actions, true, undefined, onClose);
  // A right click has no trigger: a point of no size where it was, for the popover to hang from –
  // held, as large as what is held, from whose right edge it hangs where that stands at the right.
  const point = useRef<HTMLSpanElement>(null);
  const { x, y, width = 0, height = 0, held } = useHeldMenu(at, onClose);
  const atRight = width > 0 && x + width / 2 > window.innerWidth * 0.6;
  return (
    <>
      {/* In the page, not the row: in a virtualizer's row (Post) `fixed` counts from that row. */}
      {createPortal(
        <span
          ref={point}
          aria-hidden
          className="pointer-events-none fixed"
          style={{ left: x, top: y, width, height }}
        />,
        document.body,
      )}
      {/* The open state and anchor, as React Aria's MenuTrigger hands them to the popover. */}
      <PopoverContext
        value={{
          isOpen: true,
          onOpenChange: (next: boolean) => {
            if (!next) onClose();
          },
          triggerRef: point,
          containerPadding: edgeOf(at),
          // Under what is held, whatever room there is: the rest is scrolled to (`useRowMenu`).
          ...(height > 0 && { shouldFlip: false }),
          // Held, the page behind scrolls and takes both along: the room under it anew each time.
          ...(held && {
            isNonModal: true,
            maxHeight: Math.max(0, window.innerHeight - y - height - MENU_GAP - edgeOf(at)),
          }),
          trigger: 'MenuTrigger',
        }}
      >
        <ContextMenu
          aria-label={label}
          autoFocus
          onClose={onClose}
          placement={atRight ? 'bottom end' : 'bottom start'}
          // Hardly any room under what is held: it runs out of the window, not pressed flat.
          className={cn('w-max', held && 'min-h-(--row-height)')}
        >
          {items}
        </ContextMenu>
      </PopoverContext>
    </>
  );
}

/**
 * The items of `actions` – groups by `divider`, a `heading`, danger tone, disabled with its reason.
 * A pick hands the focus back to the trigger before the action runs, so a dialog it opens gives the
 * focus back there; a question it asks takes the menu's place (`askAt`).
 */
function useActionItems(
  actions: readonly MenuAction[],
  context: boolean,
  triggerRef?: RefObject<HTMLElement | null>,
  /** Closes a menu without a trigger (a right click's), whose state no row can reach. */
  onClose?: () => void,
) {
  const Item = context ? ContextMenuItem : DropdownMenuItem;
  const Separator = context ? ContextMenuSeparator : DropdownMenuSeparator;
  const Group = context ? ContextMenuGroup : DropdownMenuGroup;
  const Label = context ? ContextMenuLabel : DropdownMenuLabel;
  const Sub = context ? ContextMenuSub : DropdownMenuSub;
  const SubTrigger = context ? ContextMenuSubTrigger : DropdownMenuSubTrigger;
  const SubContent = context ? ContextMenuSubContent : DropdownMenuSubContent;

  const select = (action: MenuAction) => {
    const item = document.activeElement?.closest('[role^="menuitem"]');
    if (item) askAt(item);
    triggerRef?.current?.focus();
    action.onSelect();
  };

  const subTrigger = (action: MenuAction) => {
    const row = {
      id: action.key ?? action.label,
      textValue: action.label,
      className: context ? undefined : 'bar-beside:[&>svg:last-child]:rotate-180',
      children: (
        <>
          {action.icon}
          <span>{action.label}</span>
        </>
      ),
    };
    return action.pickable ? (
      <PickSubTrigger
        {...row}
        trigger={SubTrigger}
        onPick={() => {
          select(action);
          onClose?.();
        }}
      />
    ) : (
      <SubTrigger {...row} />
    );
  };

  const render = (actions: readonly MenuAction[], inSub = false): ReactNode => {
    // A group starts at the first action and at each `divider`.
    const groups = actions.reduce<MenuAction[][]>((all, action, index) => {
      if (index === 0 || action.divider) all.push([]);
      all[all.length - 1]!.push(action);
      return all;
    }, []);

    return groups.map((group, index) => (
      <Fragment key={group[0]!.key ?? group[0]!.label}>
        {index > 0 && <Separator />}
        <Group
          className={group[0]!.tile ? 'flex' : undefined}
          // Switches: React Aria's selection, so shadcn's item shows the check.
          {...(group.some((action) => action.checked !== undefined) && {
            selectionMode: 'multiple' as const,
            selectedKeys: group
              .filter((action) => action.checked)
              .map((action) => action.key ?? action.label),
          })}
          {...(group.some((action) => action.picked !== undefined) && {
            selectionMode: 'single' as const,
            selectedKeys: group
              .filter((action) => action.picked)
              .map((action) => action.key ?? action.label),
          })}
        >
          {group[0]!.heading && <Label>{group[0]!.heading}</Label>}
          {group.map((action) =>
            action.submenu ? (
              <Sub key={action.key ?? action.label}>
                {/* The menu hangs leftwards from its trigger (`bottom end`), so its sub menus
                    open to the left too – and the trigger's chevron points there (the user,
                    2026-12-20). At the pointer (a right click) the default, rightwards. */}
                {subTrigger(action)}
                <SubContent
                  aria-label={action.label}
                  className="w-max"
                  {...(!context && { placement: 'start top' as const })}
                >
                  {render(action.submenu, true)}
                </SubContent>
              </Sub>
            ) : (
              <Item
                key={action.key ?? action.label}
                id={action.key ?? action.label}
                textValue={action.label}
                variant={action.tone === 'danger' ? 'destructive' : 'default'}
                isDisabled={action.disabled}
                // Disabled, it still takes the pointer: its `title` tells why.
                className={cn(
                  'data-disabled:pointer-events-auto',
                  action.tile &&
                    'pointer-coarse:min-w-(--row-height) pointer-coarse:justify-center',
                )}
                onAction={() => {
                  select(action);
                  // Without a trigger a sub menu knows no menu to close with it.
                  if (inSub && action.checked === undefined) onClose?.();
                }}
                onFocusChange={action.onFocusChange}
              >
                {action.tile ? <span title={action.label}>{action.icon}</span> : action.icon}
                <span title={action.title} className={action.tile ? 'sr-only' : undefined}>
                  {action.label}
                </span>
              </Item>
            ),
          )}
        </Group>
      </Fragment>
    ));
  };
  return render(actions);
}
