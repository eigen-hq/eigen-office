import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  Autocomplete,
  Collection,
  composeRenderProps,
  Header,
  Input,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Separator,
  TextField,
  type AutocompleteProps,
  type InputProps,
  type ListBoxItemProps,
  type ListBoxProps,
  type ListBoxSectionProps,
  type SeparatorProps,
} from 'react-aria-components';

import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Icon } from '@/components/icon';

/*
 * shadcn's command (aria) with three changes of ours: a ListBox instead of a Menu (rows are
 * `option`s – what one picks from, not a menu's commands), no filter of its own unless one is
 * given (our palettes rank and fetch their hits themselves), and a TextField instead of the
 * SearchField (its Esc empties the field first – here Esc closes).
 */

function Command({
  className,
  dir,
  style,
  ...props
}: Omit<AutocompleteProps, 'className' | 'style'> & {
  className?: string;
  dir?: React.HTMLAttributes<HTMLDivElement>['dir'];
  style?: React.CSSProperties;
}) {
  return (
    <div
      data-slot="command"
      dir={dir}
      className={cn(
        'flex size-full flex-col overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground',
        className,
      )}
      style={style}
    >
      <Autocomplete {...props}>{props.children}</Autocomplete>
    </div>
  );
}

function CommandDialog({
  title = 'Befehle',
  description = 'Suche einen Befehl aus',
  children,
  open,
  onOpenChange,
  className,
  showCloseButton = false,
  ...props
}: Omit<
  React.ComponentProps<typeof Dialog>,
  'children' | 'className' | 'isOpen' | 'onOpenChange'
> & {
  title?: string;
  description?: string;
  open?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  className?: string;
  showCloseButton?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Dialog
      isOpen={open}
      onOpenChange={onOpenChange}
      // Its top at the window's first third, half the window wide, no veil behind – a shadow
      // (the user, 2026-12-18: „hintergrund nicht blurry … drop shadow … 50% breite“).
      className={cn(
        'top-1/3 translate-y-0 overflow-hidden rounded-xl! p-0 shadow-float sm:w-1/2 sm:max-w-none',
        className,
      )}
      overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
      showCloseButton={showCloseButton}
      isDismissable
      // Ours: counts as open under its title (⌘K over its own panel closes it); Escape is React
      // Aria's (the field's first).
      overlayName={title}
      isKeyboardDismissDisabled={false}
      {...props}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
    </Dialog>
  );
}

function CommandInput({
  className,
  icon,
  ...props
}: InputProps & {
  /** Ours: the field's leading mark (shadcn's: the search glass). */
  icon?: React.ReactNode;
}) {
  return (
    <TextField
      autoFocus
      aria-label={props['aria-label'] || props.placeholder || 'Suchen'}
      data-slot="command-input-wrapper"
      className="p-1 pb-0"
    >
      {/* shadcn's input-group, its addon at the start */}
      <div
        data-slot="input-group"
        className="relative flex h-8! w-full min-w-0 items-center rounded-lg! border border-input/30 bg-input/30 shadow-none!"
      >
        <Input
          {...props}
          data-slot="command-input"
          className={cn(
            'h-full min-w-0 flex-1 bg-transparent pr-2.5 pl-1.5 text-sm outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden',
            className,
          )}
        />
        <div
          data-slot="input-group-addon"
          className="order-first flex items-center justify-center pl-2 text-muted-foreground"
        >
          {icon ?? <Icon name="search" className="size-4 shrink-0 opacity-50" />}
        </div>
      </div>
    </TextField>
  );
}

function CommandList<T extends object>({ className, ...props }: ListBoxProps<T>) {
  return (
    <ListBox
      {...props}
      data-slot="command-list"
      className={cn(
        'no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none',
        className as string,
      )}
    />
  );
}

function CommandEmpty({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="command-empty"
      className={cn('py-6 text-center text-sm', className)}
      {...props}
    />
  );
}

function CommandGroup<T extends object>({
  className,
  children,
  items,
  heading,
  ...props
}: ListBoxSectionProps<T> & { heading?: string }) {
  return (
    <ListBoxSection
      data-slot="command-group"
      className={cn(
        'overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground',
        className,
      )}
      {...props}
    >
      {heading && <Header cmdk-group-heading="">{heading}</Header>}
      <Collection items={items}>{children}</Collection>
    </ListBoxSection>
  );
}

function CommandSeparator({ className, ...props }: SeparatorProps) {
  return (
    <Separator
      data-slot="command-separator"
      className={cn('-mx-1 h-px bg-border', className)}
      {...props}
    />
  );
}

function CommandItem<T extends object>({
  className,
  children,
  textValue,
  ...props
}: ListBoxItemProps<T>) {
  return (
    <ListBoxItem
      {...props}
      data-slot="command-item"
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-focused:bg-muted data-focused:text-foreground data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-muted data-selected:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-focused:*:[svg]:text-foreground data-selected:*:[svg]:text-foreground",
        className as string,
      )}
      textValue={textValue || (typeof children === 'string' ? children : undefined)}
    >
      {composeRenderProps(children, (children) => (
        <>
          {children}
          <Icon
            name="check"
            className="ml-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100"
          />
        </>
      ))}
    </ListBoxItem>
  );
}

function CommandShortcut({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        'ml-auto text-xs tracking-widest text-muted-foreground group-data-focused/command-item:text-foreground group-data-selected/command-item:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};
