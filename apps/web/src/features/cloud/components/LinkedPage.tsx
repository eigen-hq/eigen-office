import type { PageCardSize } from '@slider/shared/page';
import { FileTextIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { ActionContextMenu } from '@/components/action-menu';
import { usePageCard } from '@/lib/api';
import { PAGE_ROW_INSET, rowHeightClass, rowMarkClass, twoRowsClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import type { LinkedPageProps } from '@/features/pages';
import { useCloud } from '../hooks/useCloud';
import { usePageCover } from '../hooks/usePageCover';
import { namedHref } from '../lib/named';
import { pageTitle } from '../lib/pages';
import { CoverPicture } from './CloudPage';

/** On the lists' rows: as wide as one of them (`COLUMN_WIDTH`), or as the page; two or four high. */
const SIZES: Record<PageCardSize, string> = {
  small: `w-64 ${twoRowsClass}`,
  wide: `w-full ${twoRowsClass}`,
  large: 'w-full h-35 pointer-coarse:h-39',
};

/**
 * Another page named on a page: its widget, drawn as an area's row in „Bereiche“ – its own picture,
 * its mark and name in the last row (the user, 2026-12-25) –, and the menu of its widget or link:
 * how it is shown (`actions`), and its picture for who may write it.
 */
export function LinkedPage({ id, name, size, frame, actions, at, onClose }: LinkedPageProps) {
  const { workspace } = useCloud();
  // A link asks only once its menu opens.
  const card = usePageCard(workspace.id, size || at ? id : null).data;
  const picture = usePageCover(id, card);
  const title = pageTitle(card?.name ?? name);
  const cover = picture.preview ?? card?.cover ?? null;
  return (
    <>
      {size && (
        <div {...frame}>
          <Link
            to={namedHref(workspace.id, { kind: 'file', id, name: card?.name ?? name })}
            draggable={false}
            className={cn(
              'relative isolate flex max-w-full items-end gap-3 overflow-hidden rounded-md bg-background text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              PAGE_ROW_INSET,
              SIZES[size],
              !cover && 'border hover:bg-muted',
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
          label={`Aktionen für „${title}“`}
          actions={[
            ...actions,
            ...picture.actions.map((action, index) =>
              index === 0 ? { ...action, divider: true } : action,
            ),
          ]}
          at={at}
          onClose={onClose}
        />
      )}
      {picture.picker}
    </>
  );
}
