import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  Button as ButtonPrimitive,
  composeRenderProps,
  Header as HeaderPrimitive,
  ListBoxItem as ListBoxItemPrimitive,
  ListBox as ListBoxPrimitive,
  ListBoxSection as ListBoxSectionPrimitive,
  Popover as PopoverPrimitive,
  Select as SelectPrimitive,
  SelectStateContext,
  SelectValue as SelectValuePrimitive,
  Separator as SeparatorPrimitive,
  type Key,
  type ListBoxProps,
  type ListBoxSectionProps as SelectGroupProps,
  type SelectProps,
  type SelectValueProps,
} from 'react-aria-components';

import { Icon } from '@/components/icon';
import { renderNative, type NativeProps } from '@/lib/aria-native';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';

/*
 * shadcn's select (aria). Ours: open, it counts as a menu over the page (`useOpenOverlay` – the
 * page's keys step back) and its list opens in the element shown fullscreen; the value is as wide
 * as the widest option (a pick never jumps); the trigger takes a `title`, a raw `onKeyDown`, a
 * 36px `lg` size and a `bare` variant (no look of its own: a field drawn by its place).
 */

/** Ours: the element shown fullscreen as the list opened – it opens in it. */
const SelectContainerContext = React.createContext<Element | undefined>(undefined);

function Select<T extends object, M extends 'single' | 'multiple' = 'single'>({
  className,
  onOpenChange,
  // Ours: a value none of the options holds shows nothing – not React Aria's „Element auswählen“.
  placeholder = '',
  ...props
}: SelectProps<T, M>) {
  const [open, setOpen] = React.useState(false);
  const [container, setContainer] = React.useState<Element | undefined>(undefined);
  useOpenOverlay(open, 'menu');
  return (
    <SelectContainerContext.Provider value={container}>
      <SelectPrimitive
        data-slot="select"
        className={cn('w-fit', className)}
        placeholder={placeholder}
        onOpenChange={(next) => {
          if (next) setContainer(document.fullscreenElement ?? undefined);
          setOpen(next);
          onOpenChange?.(next);
        }}
        {...props}
      />
    </SelectContainerContext.Provider>
  );
}

function SelectGroup<T extends object>({ className, ...props }: SelectGroupProps<T>) {
  return (
    <ListBoxSectionPrimitive
      data-slot="select-group"
      className={cn('scroll-my-1 p-1', className)}
      {...props}
    />
  );
}

interface OptionNode {
  type: string;
  key: Key;
  textValue: string;
}

/** Ours: every option's text (in groups too). */
function optionTexts(state: React.ContextType<typeof SelectStateContext>): string[] {
  if (!state) return [];
  const { collection } = state;
  const texts: string[] = [];
  const walk = (nodes: Iterable<OptionNode>) => {
    for (const node of nodes) {
      if (node.type === 'item') texts.push(node.textValue);
      else if (node.type === 'section' && collection.getChildren)
        walk(collection.getChildren(node.key) as Iterable<OptionNode>);
    }
  };
  walk(collection as Iterable<OptionNode>);
  return texts;
}

function SelectValue<T extends object>({ className, children, ...props }: SelectValueProps<T>) {
  const texts = optionTexts(React.useContext(SelectStateContext));
  return (
    <SelectValuePrimitive
      data-slot="select-value"
      className={cn('flex flex-1 text-left data-placeholder:text-muted-foreground', className)}
      {...props}
    >
      {typeof children === 'function'
        ? children
        : ({ selectedItems, selectedText, defaultChildren, isPlaceholder }) =>
            children ?? (
              // Ours: every option's text in one cell, unseen – as wide as the widest, so a pick
              // never jumps; the chosen one's text cut short („…“).
              <span className="grid min-w-0 grid-cols-[minmax(0,auto)]">
                {texts.map((text, index) => (
                  <span
                    key={index}
                    aria-hidden
                    className="invisible col-start-1 row-start-1 h-0 overflow-hidden whitespace-nowrap"
                  >
                    {text}
                  </span>
                ))}
                <span className="col-start-1 row-start-1 truncate">
                  {isPlaceholder || (selectedItems.length === 1 && !selectedText)
                    ? defaultChildren
                    : selectedText}
                </span>
              </span>
            )}
    </SelectValuePrimitive>
  );
}

function SelectTrigger({
  className,
  size = 'default',
  variant = 'default',
  children,
  title,
  onKeyDown,
  ...props
}: Omit<React.ComponentProps<typeof ButtonPrimitive>, 'children' | 'className' | 'onKeyDown'> &
  Pick<NativeProps<HTMLButtonElement>, 'title' | 'onKeyDown'> & {
    className?: string;
    children?: React.ReactNode;
    size?: 'sm' | 'default' | 'lg';
    /** Ours: `bare` – no look of its own, no chevron: only what `className` makes it. */
    variant?: 'default' | 'bare';
  }) {
  // Only where needed: React Aria's own mouse down stays otherwise.
  const render =
    title !== undefined || onKeyDown
      ? renderNative<HTMLButtonElement>({ title, onKeyDown }, 'button')
      : undefined;
  if (variant === 'bare')
    return (
      <ButtonPrimitive
        data-slot="select-trigger"
        data-variant="bare"
        className={className}
        render={render}
        {...props}
      >
        {children}
      </ButtonPrimitive>
    );
  return (
    <ButtonPrimitive
      data-slot="select-trigger"
      data-size={size}
      render={render}
      className={cn(
        "flex w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=lg]:h-9 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <Icon name="expandMore" className="pointer-events-none size-4 text-muted-foreground" />
    </ButtonPrimitive>
  );
}

function SelectContent({
  className,
  children,
  placement = 'bottom start',
  offset = 4,
  crossOffset = 0,
  ...props
}: Omit<React.ComponentProps<typeof PopoverPrimitive>, 'className' | 'children'> & {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <SelectPopover
      className={className}
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      {...props}
    >
      <SelectList>{children}</SelectList>
    </SelectPopover>
  );
}

function SelectPopover({
  className,
  children,
  placement = 'bottom start',
  offset = 4,
  crossOffset = 0,
  maxHeight = 320,
  ...props
}: Omit<React.ComponentProps<typeof PopoverPrimitive>, 'className' | 'children'> & {
  className?: string;
  children?: React.ReactNode;
}) {
  const container = React.useContext(SelectContainerContext);
  return (
    <PopoverPrimitive
      data-slot="select-content"
      // Ours: a menu over the page – outside presses, the page's keys and the glass know it by these.
      {...{ [OVERLAY_ATTR]: '', 'data-popover-panel': '', 'data-floating-menu': '' }}
      UNSTABLE_portalContainer={container}
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      maxHeight={maxHeight}
      className={cn(
        // Ours: as wide as its options (at least the trigger), never wider than the window.
        'relative isolate z-50 w-auto max-w-[calc(100vw-32px)] min-w-(--trigger-width) origin-(--trigger-anchor-point) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2 **:data-[slot$=-item]:data-focused:bg-foreground/10',
        className,
      )}
      {...props}
    >
      {children}
    </PopoverPrimitive>
  );
}

function SelectList<T extends object>({ className, ...props }: ListBoxProps<T>) {
  return (
    <ListBoxPrimitive
      data-slot="select-list"
      className={cn(
        'group/select-list max-h-[inherit] overflow-x-hidden overflow-y-auto p-0 outline-hidden',
        className,
      )}
      {...props}
    />
  );
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof HeaderPrimitive>) {
  return (
    <HeaderPrimitive
      data-slot="select-label"
      className={cn('px-1.5 py-1 text-xs text-muted-foreground', className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof ListBoxItemPrimitive>) {
  return (
    <ListBoxItemPrimitive
      data-slot="select-item"
      textValue={typeof children === 'string' ? children : undefined}
      className={cn(
        "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-focused:bg-accent data-focused:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className,
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isSelected }) => (
        <>
          <span className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">{children}</span>
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
            {isSelected ? <Icon name="check" className="pointer-events-none" /> : null}
          </span>
        </>
      ))}
    </ListBoxItemPrimitive>
  );
}

function SelectSeparator({ className, ...props }: React.ComponentProps<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      data-slot="select-separator"
      className={cn('pointer-events-none -mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

function SelectEmpty({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="select-empty"
      className={cn(
        'hidden w-full justify-center py-2 text-center text-sm text-muted-foreground group-data-empty/select-list:flex',
        className,
      )}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectList,
  SelectPopover,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  SelectEmpty,
};
