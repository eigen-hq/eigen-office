import { lazy, Suspense, type ComponentProps } from 'react';
import { Dialog } from 'react-aria-components';
import { Popover } from '@/components/ui/popover';
import { openSettings } from '@/lib/settings-panel';

const EmojiPanel = lazy(() => import('./EmojiPanel'));

/**
 * The emoji picker over the page – for a reaction, or an emoji into the field. `own`: with the
 * workspace's own – not where the words leave it (a mail).
 */
export function EmojiPopover({
  label,
  own = true,
  onPick,
  ...props
}: {
  label: string;
  own?: boolean;
  onPick: (emoji: string) => void;
} & Pick<ComponentProps<typeof Popover>, 'placement' | 'triggerRef' | 'isOpen' | 'onOpenChange'>) {
  return (
    <Popover {...props} className="w-auto p-0">
      <Dialog aria-label={label} className="h-80 w-65 outline-hidden">
        {({ close }) => (
          <Suspense>
            <EmojiPanel
              own={own}
              onPick={(emoji) => {
                close();
                onPick(emoji);
              }}
              onAdd={() => {
                close();
                openSettings('workspace', 'emoji');
              }}
            />
          </Suspense>
        )}
      </Dialog>
    </Popover>
  );
}
