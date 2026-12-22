import type { HTMLAttributes } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { startViewSwitch, useViewSwitchTop, VIEW_LINK_CLASS } from './viewSwitch';

/** A view's name in the title and where it leads. */
interface ViewTitle {
  key: string;
  label: string;
  to: string;
}

/**
 * Views as a page's title – the open one large, the others links beside it. An area's in Sender: its chat and
 * its files.
 */
export function ViewTitles({ views, current }: { views: readonly ViewTitle[]; current: string }) {
  useViewSwitchTop(current);
  return (
    <span className={VIEW_ROW_CLASS}>
      {views.map((view) => (
        <ViewLabel key={view.key} view={view} current={current} />
      ))}
    </span>
  );
}

/** One view's label: the open one's name, or a link to another. */
function ViewLabel({
  view,
  current,
  className,
  ...rest
}: {
  view: ViewTitle;
  current: string;
  className?: string;
  ref?: (node: HTMLElement | null) => void;
} & Omit<HTMLAttributes<HTMLElement>, 'className'>) {
  return view.key === current ? (
    <span aria-current="page" className={className} {...rest}>
      {view.label}
    </span>
  ) : (
    <Link
      to={view.to}
      onClick={startViewSwitch}
      className={cn(VIEW_LINK_CLASS, className)}
      {...rest}
    >
      {view.label}
    </Link>
  );
}

/**
 * The row of labels, as the mailboxes' and scopes' (`MailView`): all of the title's
 * size, so where they don't fit it scrolls sideways (on a phone fading at its end).
 */
const VIEW_ROW_CLASS =
  '-m-1 flex min-w-0 items-baseline gap-5 overflow-x-auto p-1 max-sm:pr-8 max-sm:mask-r-from-80%';
