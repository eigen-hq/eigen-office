import * as React from 'react';
import { usePanelSlide } from '@/components/motion';
import { useSidePanelMoves } from '@/lib/page-give';
import { cn } from '@/lib/utils';
import {
  Heading,
  ModalOverlay as ModalOverlayPrimitive,
  Modal as ModalPrimitive,
  Dialog as SheetPrimitive,
  DialogTrigger as SheetTriggerPrimitive,
  type ModalOverlayProps as ModalOverlayPrimitiveProps,
  type DialogProps as SheetPrimitiveProps,
  type DialogTriggerProps as SheetTriggerPrimitiveProps,
} from 'react-aria-components';

import { Button } from '@/components/ui/button';
import { XIcon } from '@phosphor-icons/react';

function SheetTrigger({ ...props }: SheetTriggerPrimitiveProps) {
  return <SheetTriggerPrimitive data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
  className,
  variant = 'outline',
  size = 'default',
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      slot="close"
      data-slot="sheet-close"
      variant={variant}
      size={size}
      className={cn(className)}
      {...props}
    />
  );
}

/**
 * What differs from shadcn's sheet (the user, 2026-12-22): the page behind it is not darkened; it
 * stands as a card 8px from the window (as the side bar) with the round corners of a page's
 * picture (`rounded-4xl`, it lies right over that one's), glass with a border and a shadow
 * (`panel-glass`), at a side as wide as `w-panel` – the look of `SidePanel`; at the top or bottom
 * it lies on that edge. It comes and goes as a `SidePanel` does (`usePanelSlide`), as long as the
 * app's movements are set to take. The overlay does not fade: under one fading, the panel's blur
 * would only come at the end. At the right the page's head gives way to it as to a `SidePanel`
 * (`data-cloud-panel`): the buttons of its head move left, none lies under it.
 */
function SheetOverlay({
  className,
  children,
  ...props
}: Omit<ModalOverlayPrimitiveProps, 'className' | 'children'> & {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <ModalOverlayPrimitive
      data-slot="sheet-overlay"
      isDismissable
      className={cn('fixed inset-0 z-50', className)}
      {...props}
    >
      {children}
    </ModalOverlayPrimitive>
  );
}

function Sheet({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  ...props
}: Omit<ModalOverlayPrimitiveProps, 'className' | 'children'> &
  Pick<React.ComponentProps<typeof ModalPrimitive>, 'isDismissable'> & {
    className?: string;
    children: React.ReactNode;
    side?: 'top' | 'right' | 'bottom' | 'left';
    showCloseButton?: boolean;
  }) {
  // Closing, the page comes back as the sheet slides out, not after it.
  const beside = side === 'right' && props.isOpen !== false;
  useSidePanelMoves(beside);
  const slide = usePanelSlide(side);
  return (
    <SheetOverlay {...props}>
      <ModalPrimitive
        data-slot="sheet-content"
        data-cloud-panel={beside ? '' : undefined}
        data-side={side}
        style={slide.style}
        className={cn(
          'panel-glass fixed z-50 flex flex-col gap-4 overflow-hidden text-sm text-popover-foreground data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:rounded-t-4xl data-[side=left]:inset-y-2 data-[side=left]:left-2 data-[side=left]:w-panel data-[side=left]:rounded-4xl data-[side=right]:inset-y-2 data-[side=right]:right-2 data-[side=right]:w-panel data-[side=right]:rounded-4xl data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:rounded-b-4xl',
          slide.className,
          className,
        )}
      >
        <SheetPrimitive
          data-slot="sheet"
          className="[display:inherit] h-full max-h-[inherit] [flex-direction:inherit] [gap:inherit] outline-none"
        >
          {children}
          {showCloseButton && (
            <SheetClose variant="ghost" className="absolute top-3 right-3" size="icon-sm">
              <XIcon />
              <span className="sr-only">Schließen</span>
            </SheetClose>
          )}
        </SheetPrimitive>
      </ModalPrimitive>
    </SheetOverlay>
  );
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof Sheet> & {
  side?: 'top' | 'right' | 'bottom' | 'left';
  showCloseButton?: boolean;
}) {
  return (
    <Sheet className={className} side={side} showCloseButton={showCloseButton} {...props}>
      {children}
    </Sheet>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-0.5 p-4', className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn('mt-auto flex flex-col gap-2 p-4', className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: Omit<React.ComponentProps<typeof Heading>, 'slot'>) {
  return (
    <Heading
      slot="title"
      data-slot="sheet-title"
      className={cn('text-base font-medium text-foreground', className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: Omit<React.ComponentProps<'div'>, 'slot'>) {
  return (
    <div
      data-slot="sheet-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  type SheetPrimitiveProps,
  type SheetTriggerPrimitiveProps,
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
