import type { PageCardSize } from '@slider/shared/page';
import { useNavigate } from 'react-router';
import { useRowMenu } from '@/hooks/use-row-menu';
import { cn } from '@/lib/utils';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';
import { usePageLooks } from './usePageLooks';

/**
 * Another page as a widget on this one: its picture and its name (`PageHost.LinkedPage`). Read only,
 * a click opens it; on a page one may change a click picks it, a double click or ⌘-click opens it –
 * as a web address's card and a diagram.
 */
export function PageCard({ id, name, size }: { id: string; name: string; size: PageCardSize }) {
  const { linkTo, LinkedPage } = usePageHost();
  const navigate = useNavigate();
  const { editable, picked, pick } = useBlockPick();
  const { at, close, props } = useRowMenu();
  const href = linkTo('file', id, name);
  const actions = usePageLooks(size, href);
  if (!LinkedPage) return null;
  return (
    <LinkedPage
      id={id}
      name={name}
      size={size}
      actions={actions}
      at={at}
      onClose={close}
      frame={{
        ...props,
        className: cn('page-card', picked && 'page-picked'),
        onClickCapture: (event) => {
          if (!editable || event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          event.stopPropagation();
          pick(event);
        },
        onDoubleClick: () => {
          if (editable) void navigate(href);
        },
      }}
    />
  );
}
