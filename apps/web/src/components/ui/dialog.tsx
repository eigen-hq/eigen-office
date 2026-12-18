import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import {
  Dialog as DialogPrimitive,
  DialogTrigger as DialogTriggerPrimitive,
  Heading,
  ModalOverlay as ModalOverlayPrimitive,
  Modal as ModalPrimitive,
  type DialogProps as DialogPrimitiveProps,
  type ModalOverlayProps,
  type DialogTriggerProps as DialogTriggerPrimitiveProps,
  type ModalOverlayProps as ModalOverlayPrimitiveProps,
} from 'react-aria-components';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { ModalDescriptionContext, useModal, useModalDescriptionId } from '@/hooks/use-modal';

function DialogTrigger({ ...props }: DialogTriggerPrimitiveProps) {
  return <DialogTriggerPrimitive data-slot="dialog-trigger" {...props} />;
}

function DialogClose({
  className,
  variant = 'outline',
  size = 'default',
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      slot="close"
      data-slot="dialog-close"
      variant={variant}
      size={size}
      className={cn(className)}
      {...props}
    />
  );
}

function DialogOverlay({
  className,
  children,
  ...props
}: Omit<ModalOverlayPrimitiveProps, 'className' | 'children'> & {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <ModalOverlayPrimitive
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 isolate z-50 bg-black/10 duration-100 data-entering:animate-in data-entering:fade-in-0 data-exiting:animate-out data-exiting:fade-out-0 supports-backdrop-filter:backdrop-blur-xs',
        className,
      )}
      {...props}
    >
      {children}
    </ModalOverlayPrimitive>
  );
}

const dialogContentVariants = cva(
  // Ours: never taller than the window less 16px around, its content scrolls inside.
  'fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-32px)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto overscroll-contain rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95',
  {
    variants: {
      // Ours beside shadcn's (`default`): wide enough for a form (`md`), a list of people with
      // their roles (`lg`), a file beside its talk (`xl`).
      size: {
        default: 'sm:max-w-sm',
        md: 'sm:max-w-[480px]',
        lg: 'sm:max-w-[540px]',
        xl: 'sm:max-w-[760px]',
      },
    },
    defaultVariants: { size: 'default' },
  },
);

function Dialog({
  className,
  size,
  children,
  showCloseButton = true,
  isDismissable = true,
  isOpen,
  onOpenChange,
  isKeyboardDismissDisabled,
  shouldCloseOnInteractOutside,
  overlayName,
  overlayClassName,
  modalProps,
  dialogProps,
  ...props
}: Omit<ModalOverlayPrimitiveProps, 'className' | 'children'> &
  Pick<React.ComponentProps<typeof ModalPrimitive>, 'isDismissable'> & {
    className?: string;
    children: React.ReactNode;
    showCloseButton?: boolean;
    /** Ours: the name it counts as open under (`useModal`). */
    overlayName?: string;
    /** Ours: the veil behind it (the palette has none, only its shadow). */
    overlayClassName?: string;
    /** Ours: props for the modal box itself (`data-*` our kit keys on). */
    modalProps?: Omit<ModalOverlayProps, 'className' | 'children'> &
      Record<`data-${string}`, string>;
    /** Ours: props for the dialog inside (role, description). */
    dialogProps?: Omit<DialogPrimitiveProps, 'className' | 'children'>;
  } & VariantProps<typeof dialogContentVariants>) {
  // Ours: Escape for the focused modal only, `data-autofocus`, the overlay count (`useModal`).
  const modal = useModal({
    isOpen,
    onOpenChange,
    isKeyboardDismissDisabled,
    shouldCloseOnInteractOutside,
    overlayName,
  });
  return (
    <DialogOverlay
      className={overlayClassName}
      isDismissable={isDismissable}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      {...props}
      {...modal.overlayProps}
    >
      <ModalPrimitive
        {...modalProps}
        {...modal.boxProps}
        data-slot="dialog-content"
        className={cn(dialogContentVariants({ size }), className)}
      >
        <DialogPrimitive
          aria-describedby={modal.describedBy}
          {...dialogProps}
          data-slot="dialog"
          className="[display:inherit] [gap:inherit] outline-none"
        >
          <ModalDescriptionContext value={modal.description}>{children}</ModalDescriptionContext>
          {showCloseButton && (
            <DialogClose variant="ghost" className="absolute top-2 right-2" size="icon-sm">
              <Icon name="close" />
              <span className="sr-only">Schließen</span>
            </DialogClose>
          )}
        </DialogPrimitive>
      </ModalPrimitive>
    </DialogOverlay>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="dialog-header" className={cn('flex flex-col gap-2', className)} {...props} />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        '-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && <DialogClose variant="outline">Schließen</DialogClose>}
    </div>
  );
}

function DialogTitle({ className, ...props }: Omit<React.ComponentProps<typeof Heading>, 'slot'>) {
  return (
    <Heading
      slot="title"
      data-slot="dialog-title"
      className={cn('font-heading text-base leading-none font-medium', className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: Omit<React.ComponentProps<'div'>, 'slot'>) {
  // Ours: the dialog is described by it (`aria-describedby`).
  const id = useModalDescriptionId();
  return (
    <div
      id={id}
      data-slot="dialog-description"
      className={cn(
        'text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export {
  type DialogPrimitiveProps,
  type DialogTriggerPrimitiveProps,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
  DialogTrigger,
};
