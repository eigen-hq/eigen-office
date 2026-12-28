import type { PageCardSize } from '@slider/shared/page';
import { FileTextIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { ActionContextMenu, asGroup } from '@/components/action-menu';
import { usePageCard } from '@/lib/api';
import { pageRowClass, rowHeightClass, rowMarkClass, twoRowsClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import type { LinkedPageProps } from '@/features/pages';
import { useCloud } from '../hooks/useCloud';
import { usePageCover } from '../hooks/usePageCover';
import { placeCover } from '../hooks/useScopeCover';
import { pageTitle } from '../lib/pages';
import { CoverPicture } from './CloudPage';
import { t } from '@/lib/i18n';

/** On the lists' rows, two high: as wide as one of them (`COLUMN_WIDTH`), or as the page. */
const widthOf = (size: PageCardSize) => (size === 'small' ? 'w-64' : 'w-full');

/**
 * Another page named on a page: its widget, drawn as an area's row in „Bereiche“ – its own picture,
 * else its area's (the user, 2026-12-28), its mark and name in the last row (the user, 2026-12-25) –, and the menu of its widget or link:
 * how it is shown (`actions`), and its picture for who may write it.
 */
export function LinkedPage({ id, name, href, size, frame, actions, at, onClose }: LinkedPageProps) {
  const { workspace, home } = useCloud();
  // A link asks only once its menu opens.
  const card = usePageCard(workspace.id, size || at ? id : null).data;
  const picture = usePageCover(id, card);
  const title = pageTitle(card?.name ?? name);
  const cover = picture.preview ?? card?.cover ?? (card && placeCover(home, card.areaId));
  return (
    <>
      {size && (
        <div {...frame}>
          <Link
            to={href}
            draggable={false}
            className={cn(
              pageRowClass,
              'isolate flex max-w-full items-end gap-3 overflow-hidden bg-background text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              twoRowsClass,
              widthOf(size),
              !cover && 'border',
            )}
          >
            {cover && (
              <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <CoverPicture cover={cover} />
              </span>
            )}
            <span className={cn(rowMarkClass, rowHeightClass)}>
              <FileTextIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm leading-8 pointer-coarse:leading-9">
              {title}
            </span>
          </Link>
        </div>
      )}
      {at && (
        <ActionContextMenu
          label={t('Aktionen für „{{title}}“', { title })}
          actions={[...actions, ...asGroup(picture.actions)]}
          at={at}
          onClose={onClose}
        />
      )}
      {picture.picker}
    </>
  );
}
