import type { ReactNode } from 'react';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';

/**
 * A workspace one can join right away, as a row on the welcome page: mark, name with a badge,
 * details and "Beitreten". The switcher menu uses compact rows.
 */
export function JoinCard({
  leading,
  title,
  badge,
  subtitle,
  action,
}: {
  leading: ReactNode;
  title: ReactNode;
  /** Next to the title, e.g. the role of an invitation. */
  badge?: ReactNode;
  subtitle?: ReactNode;
  action: ReactNode;
}) {
  return (
    <li>
      <Item variant="muted" className="flex-nowrap">
        <ItemMedia>{leading}</ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full min-w-0">
            <span className="truncate">{title}</span>
            {badge}
          </ItemTitle>
          {subtitle !== undefined && <ItemDescription>{subtitle}</ItemDescription>}
        </ItemContent>
        <ItemActions>{action}</ItemActions>
      </Item>
    </li>
  );
}
