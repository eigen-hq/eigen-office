import { lazy, Suspense, type ComponentProps } from 'react';
import { Dialog } from 'react-aria-components';
import { Popover } from '@/components/ui/popover';

const EmojiPanel = lazy(() => import('./EmojiPanel'));

/** The emoji picker over the page – for a reaction (into a field: `EmojiRows`, over its tools). */
export function EmojiPopover({
  label,
  onPick,
  ...props
}: {
  label: string;
  onPick: (emoji: string) => void;
} & Pick<
  ComponentProps<typeof Popover>,
  'placement' | 'containerPadding' | 'triggerRef' | 'isOpen' | 'onOpenChange'
>) {
  // Held open by who shows it (a message's menu), a dialog's `close` does nothing.
  const leave = (close: () => void) => {
    close();
    props.onOpenChange?.(false);
  };
  return (
    <Popover {...props} className="w-auto p-0">
      <Dialog aria-label={label} className="h-80 w-65 outline-hidden">
        {({ close }) => (
          <Suspense>
            <EmojiPanel
              onPick={(emoji) => {
                leave(close);
                onPick(emoji);
              }}
              onLeave={() => leave(close)}
            />
          </Suspense>
        )}
      </Dialog>
    </Popover>
  );
}
