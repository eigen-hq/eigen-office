import { lazy, Suspense, type ComponentProps } from 'react';
import { Dialog } from 'react-aria-components';
import { Popover } from '@/components/ui/popover';

const EmojiPanel = lazy(() => import('./EmojiPanel'));

/** The emoji picker over the page – for a reaction, or an emoji into the field. */
export function EmojiPopover({
  label,
  onPick,
  ...props
}: {
  label: string;
  onPick: (emoji: string) => void;
} & Pick<ComponentProps<typeof Popover>, 'placement' | 'triggerRef' | 'isOpen' | 'onOpenChange'>) {
  return (
    <Popover {...props} className="w-auto p-0">
      <Dialog aria-label={label} className="h-80 w-65 outline-hidden">
        {({ close }) => (
          <Suspense>
            <EmojiPanel
              onPick={(emoji) => {
                close();
                onPick(emoji);
              }}
            />
          </Suspense>
        )}
      </Dialog>
    </Popover>
  );
}
