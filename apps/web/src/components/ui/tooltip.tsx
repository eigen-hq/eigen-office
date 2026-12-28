import * as React from 'react';
import { mergeProps } from 'react-aria';
import { cn } from '@/lib/utils';
import {
  Focusable,
  OverlayArrow,
  Tooltip as TooltipPrimitive,
  TooltipTrigger as TooltipTriggerPrimitive,
} from 'react-aria-components';

type KeyDown = (event: React.KeyboardEvent & { continuePropagation?: () => void }) => void;

/**
 * Ours: the tooltip only listens to the keys of what it names. React Aria's buttons and links end
 * every key they are given a listener for: Tab stopped at each row of a tree, the page's shortcuts
 * did nothing with the focus there.
 */
function KeysGoOn({
  children,
  onKeyDown,
  ...props
}: {
  children: React.ReactElement<object>;
  onKeyDown?: KeyDown;
}) {
  const listen: KeyDown = (event) => {
    onKeyDown?.(event);
    event.continuePropagation?.();
  };
  return React.cloneElement(children, mergeProps({ ...props, onKeyDown: listen }, children.props));
}

function TooltipTrigger({
  delay = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipTriggerPrimitive>) {
  const [trigger, tooltip] = React.Children.toArray(children);

  return (
    <TooltipTriggerPrimitive data-slot="tooltip-trigger" delay={delay} {...props}>
      <Focusable>
        <KeysGoOn>{trigger as React.ReactElement<object>}</KeysGoOn>
      </Focusable>
      {tooltip}
    </TooltipTriggerPrimitive>
  );
}

function Tooltip({
  className,
  placement = 'top',
  offset = 4,
  crossOffset = 0,
  children,
  ...props
}: Omit<React.ComponentProps<typeof TooltipPrimitive>, 'children' | 'className'> & {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <TooltipPrimitive
      data-slot="tooltip-content"
      placement={placement}
      offset={offset}
      crossOffset={crossOffset}
      className={cn(
        'z-50 inline-flex w-fit max-w-xs origin-(--trigger-anchor-point) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=left]:slide-in-from-right-2 data-[placement=right]:slide-in-from-left-2 data-[placement=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm',
        className,
      )}
      {...props}
    >
      {children}
      <OverlayArrow
        className="z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground"
        style={({ placement, defaultStyle }) => ({
          ...defaultStyle,
          rotate: '0deg',
          translate: '0 0',
          transform:
            placement === 'bottom'
              ? 'translate(-50%, calc(50% + 2px)) rotate(45deg)'
              : placement === 'top'
                ? 'translate(-50%, calc(-50% - 2px)) rotate(45deg)'
                : placement === 'left'
                  ? 'translate(calc(-50% - 2px), -50%) rotate(45deg)'
                  : 'translate(calc(50% + 2px), -50%) rotate(45deg)',
        })}
      />
    </TooltipPrimitive>
  );
}

export { Tooltip, TooltipTrigger };
