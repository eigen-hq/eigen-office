import { lazy, Suspense, type ComponentProps } from 'react';
import { Dialog } from 'react-aria-components';
import { useNavigate } from 'react-router';
import { Popover } from '@/components/ui/popover';
import { CLOUD_LIST_PARAM, routes } from '@/lib/routes';
import { useChat } from '../../hooks/useChat';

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
} & Pick<
  ComponentProps<typeof Popover>,
  'placement' | 'containerPadding' | 'triggerRef' | 'isOpen' | 'onOpenChange'
>) {
  const { workspace } = useChat();
  const navigate = useNavigate();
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
              own={own}
              onPick={(emoji) => {
                leave(close);
                onPick(emoji);
              }}
              onAdd={() => {
                leave(close);
                void navigate(`${routes.cloudLibrary(workspace.id)}?${CLOUD_LIST_PARAM}=emojis`);
              }}
            />
          </Suspense>
        )}
      </Dialog>
    </Popover>
  );
}
