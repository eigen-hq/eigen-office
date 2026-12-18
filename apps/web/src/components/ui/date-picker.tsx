import * as React from 'react';
import {
  composeRenderProps,
  DatePicker as DatePickerPrimitive,
  Dialog,
  type DatePickerProps,
  type DateValue,
} from 'react-aria-components';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover } from '@/components/ui/popover';
import { OVERLAY_ATTR, useOpenOverlay } from '@/lib/overlays';
import { cn } from '@/lib/utils';

/*
 * shadcn's date picker (a field and a month in a popover) on React Aria's DatePicker: the day
 * typed in its parts in a `DateFieldGroup` with `DatePickerButton`, or picked from the month
 * `DatePickerContent` opens. Usage:
 *   <DatePicker value onChange><DateFieldGroup><DateInput /><DatePickerButton /></DateFieldGroup>
 *   <DatePickerContent /></DatePicker>
 */

/** Where the month opens: in fullscreen only the fullscreen element shows (as `Select`'s list). */
const ContainerContext = React.createContext<Element | null>(null);

function DatePicker<T extends DateValue>({
  className,
  isOpen,
  onOpenChange,
  ...props
}: DatePickerProps<T>) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [ownOpen, setOwnOpen] = React.useState(false);
  const open = isOpen ?? ownOpen;
  const [container, setContainer] = React.useState<Element | null>(null);
  useOpenOverlay(open, 'menu');
  return (
    <ContainerContext.Provider value={container}>
      <DatePickerPrimitive
        ref={rootRef}
        data-slot="date-picker"
        isOpen={open}
        onOpenChange={(next) => {
          if (next) {
            setContainer(
              rootRef.current?.closest('dialog[open]') ?? document.fullscreenElement ?? null,
            );
          }
          setOwnOpen(next);
          onOpenChange?.(next);
        }}
        className={composeRenderProps(className, (className) =>
          cn('flex flex-col gap-1.5', className),
        )}
        {...props}
      />
    </ContainerContext.Provider>
  );
}

/** The calendar button at the end of the field group. */
function DatePickerButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      // Its press not the group's too (that one puts the caret in the last segment).
      onPointerDown={(event) => event.stopPropagation()}
      className={cn('-my-1', className)}
      {...props}
    >
      <Icon name="event" size={16} />
    </Button>
  );
}

/** The month to pick from, in a popover under the field's end. */
function DatePickerContent({ className }: { className?: string }) {
  const container = React.useContext(ContainerContext);
  return (
    <Popover
      {...{ [OVERLAY_ATTR]: '', 'data-popover-panel': '', 'data-floating-menu': '' }}
      UNSTABLE_portalContainer={container ?? undefined}
      placement="bottom end"
      className={cn('w-auto p-0', className)}
    >
      <Dialog className="outline-hidden">
        <Calendar className="bg-transparent" />
      </Dialog>
    </Popover>
  );
}

export { DatePicker, DatePickerButton, DatePickerContent };
