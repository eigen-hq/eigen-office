import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { FocusScope, useOverlay } from 'react-aria';
import { cn } from '@/lib/utils';
import {
  DialogTrigger,
  Heading,
  OverlayTriggerStateContext,
  Popover as PopoverPrimitive,
  type DialogTriggerProps,
} from 'react-aria-components';
import { keepsOpen } from '@/hooks/use-modal';

function PopoverTrigger({ children, ...props }: DialogTriggerProps) {
  return (
    <DialogTrigger data-slot="popover-trigger" {...props}>
      {children}
    </DialogTrigger>
  );
}

function Popover({
  className,
  placement = 'bottom',
  offset = 4,
  crossOffset = 0,
  shouldCloseOnInteractOutside,
  UNSTABLE_portalContainer,
  ...props
}: Omit<React.ComponentProps<typeof PopoverPrimitive>, 'className'> & {
  className?: string;
}) {
  // Ours: in the element shown fullscreen (the viewer, F) while there is one – read as it opens
  // (the popover stays mounted shut), kept while open, so it can play its way out where it came in.
  const triggerState = React.useContext(OverlayTriggerStateContext);
  const isOpen = props.isOpen ?? triggerState?.isOpen ?? false;
  const [opened, setOpened] = React.useState<{ isOpen: boolean; in?: Element | undefined }>({
    isOpen: false,
  });
  if (opened.isOpen !== isOpen) {
    setOpened({ isOpen, in: isOpen ? (document.fullscreenElement ?? undefined) : opened.in });
  }
  return (
    <PopoverPrimitive
      data-slot="popover-content"
      // Ours: outside presses, a glass it opens in (index.css) and the page's keys know it by this.
      data-popover-panel=""
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      // React Aria keeps 12px from the window's edge; ours 8 (the panels at the page's edge).
      containerPadding={8}
      UNSTABLE_portalContainer={UNSTABLE_portalContainer ?? opened.in}
      // Ours: a press on a toast (its „Rückgängig“) or a menu floating over the page keeps it open.
      shouldCloseOnInteractOutside={(element) =>
        keepsOpen(element) && (shouldCloseOnInteractOutside?.(element) ?? true)
      }
      className={cn(
        'z-50 flex w-72 origin-(--trigger-anchor-point) flex-col gap-2.5 rounded-lg bg-popover p-2.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2',
        className,
      )}
      {...props}
    />
  );
}

function PopoverHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="popover-header"
      className={cn('flex flex-col gap-0.5 text-sm', className)}
      {...props}
    />
  );
}

function PopoverTitle({ className, ...props }: React.ComponentProps<typeof Heading>) {
  return <Heading data-slot="popover-title" className={cn('font-medium', className)} {...props} />;
}

function PopoverDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="popover-description"
      className={cn('text-muted-foreground', className)}
      {...props}
    />
  );
}

/**
 * Ours: what a popover standing in place (`PopoverScope`) needs of its trigger – open or not, how
 * it closes and what else counts as inside. `hooks/use-popover.ts` hands it out as `popover`.
 */
export interface PopoverControl {
  isOpen: boolean;
  onClose: () => void;
  /** What it opens at – and a press on it doesn't close it (the trigger toggles). */
  anchorRef?: React.RefObject<HTMLElement | null>;
  /** Further elements a press in doesn't close it (the trigger, its wrapper). */
  insideRefs?: readonly (React.RefObject<HTMLElement | null> | null | undefined)[];
  /** Closing hands the focus back to where it was (the trigger) – default. */
  returnFocus?: boolean;
  /** Tab goes round in the panel (default); off: Tab leaves it (a list that takes on Tab). */
  containFocus?: boolean;
  /** The focus goes into the panel as it opens (default); off: it stays (a field typed into). */
  autoFocus?: boolean;
}

/** Ours: a press outside closes – not one on the trigger (it toggles) nor on a layer over the page. */
function closesOn(control: PopoverControl) {
  return (element: Element) =>
    ![control.anchorRef, ...(control.insideRefs ?? [])].some((ref) =>
      ref?.current?.contains(element),
    ) && keepsOpen(element);
}

/**
 * Ours: a popover's behaviour around what stands in place (rows of a side bar, a card's panel, a
 * field and its suggestions): React Aria's overlay – Escape and a press outside close it, the
 * topmost of several first – and its focus scope: the focus goes in, Tab goes round, and back
 * on closing. Wraps without a box of its own (`display: contents`).
 */
function PopoverScope({
  popover,
  children,
}: {
  popover: PopoverControl;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const { overlayProps } = useOverlay(
    {
      isOpen: popover.isOpen,
      onClose: popover.onClose,
      isDismissable: true,
      shouldCloseOnInteractOutside: closesOn(popover),
    },
    ref,
  );
  return (
    // Its Escape only while open: shut, the key is the page's (a dialog's around it).
    <div ref={ref} className="contents" {...(popover.isOpen && overlayProps)}>
      <FocusScope
        contain={popover.containFocus !== false}
        restoreFocus={popover.returnFocus !== false}
        autoFocus={popover.autoFocus !== false}
      >
        {children}
      </FocusScope>
    </div>
  );
}

const popoverInlineVariants = cva('z-50 flex flex-col outline-hidden', {
  variants: {
    variant: {
      // shadcn's popover look as it ships, coming in as it does.
      default:
        'gap-0 rounded-lg bg-popover text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 animate-in duration-100 fade-in-0 zoom-in-95 motion-reduce:animate-none',
      // The page's own ground, opaque, no border: rows of a side bar opened over it (its head,
      // its foot), as if they stood in the bar with nothing behind (the user, 2026-12-16).
      bare: 'gap-0.5 rounded-chip bg-canvas',
    },
  },
  defaultVariants: { variant: 'default' },
});

/**
 * Ours: the popover's panel standing in place, placed by `className` (no React Aria popover) –
 * in a `PopoverScope` for the behaviour, or only the look (a peek on hover).
 */
function PopoverInline({
  className,
  variant,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof popoverInlineVariants>) {
  return (
    <div
      data-slot="popover-inline"
      data-popover-panel=""
      className={cn(popoverInlineVariants({ variant }), className)}
      {...props}
    />
  );
}

export {
  Popover,
  PopoverDescription,
  PopoverHeader,
  PopoverInline,
  PopoverScope,
  PopoverTitle,
  PopoverTrigger,
};
