import { Link } from 'react-router';
import { Icon } from '@/ui';

export interface PageCrumb {
  label: string;
  /** Where it leads; none for the page itself (the last). */
  to?: string;
}

/**
 * Where a Sender page lies („Post › Postfächer“), as Cloud's pages show their path: in the row
 * under the title, level with the side bar's fold button and search (`-mt-1` against the page's
 * 12px gap: 56–88 from the window's top).
 */
export function PageCrumbs({ crumbs }: { crumbs: PageCrumb[] }) {
  return (
    <nav aria-label="Pfad" className="-mt-1 flex h-8 min-w-0 shrink-0 items-center gap-1 text-body">
      {crumbs.map((crumb, index) => (
        <span key={index} className="flex min-w-0 items-center gap-1">
          {index > 0 && <Icon name="chevronRight" size={14} className="shrink-0 text-fg-faint" />}
          {crumb.to ? (
            <Link
              to={crumb.to}
              className="-mx-1 truncate rounded-control-sm px-1 text-fg-subtle transition-colors hover:text-fg"
            >
              {crumb.label}
            </Link>
          ) : (
            <span className="truncate text-fg">{crumb.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
