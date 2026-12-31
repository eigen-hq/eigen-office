import { use, useEffect, useState } from 'react';
import { Navigate, parsePath } from 'react-router';
import { searchFold } from '@slider/shared';
import { pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/hooks/use-media-query';
import { COMMUNITY_QUERY } from './lib/areas';
import { PAGE_COVERS } from '@/lib/page-covers';
import { BarMake } from '@/components/bar-actions';
import { HeadButton } from '@/components/head-button';
import { PageTools, ViewSearch } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { AreaContextMenu } from './components/AreaSettings';
import {
  AreaListTabs,
  AreasList,
  AreaSortMenu,
  areaTabPlace,
  useAreaMenu,
  useAreaSort,
} from './components/AreasColumn';
import { CloudPage, LIST_AT_FOOT, LIST_FOOT_ROOM } from './components/CloudPage';
import { Empty } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { useLastArea } from './hooks/useCommunity';
import { lastPageState } from './hooks/useLastPages';
import { PageBefore } from './hooks/useOpenedFrom';
import { areaTabOf, foundAreas, listedAreas, withClosedAreas } from './lib/areas';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ArchiveIcon, PlusIcon, UsersFourIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** „Bereiche“: every area open to the caller, those in „Archiv“ on a tab of their own. */
export function Component() {
  const ui = useCloud();
  // Left, the draft goes: back here it is a new area at the top again. Here, not in its field –
  // the field comes and goes with the draft (`Neuer Bereich`).
  const { endAreaDraft } = ui;
  const inArchive = ui.areaTab === 'archive';
  const areas = (withClosedAreas(ui.home) ?? []).filter((area) => areaTabOf(area) === ui.areaTab);
  // Typed where it stands, in the bar: leaves the tree the areas named so.
  const [query, setQuery] = useState('');
  const fold = searchFold(query.trim());
  const found = fold ? foundAreas(areas, fold).length : areas.length;
  const [sort, setSort] = useAreaSort();
  const menu = useAreaMenu();
  const shows = areas.length > 0 || Boolean(ui.areaDraft);
  // Wide: the column beside the page lists them (`CommunityLayout`) – one is always open, at
  // first the workspace's own (the user, 2026-12-21). Narrow: this list alone.
  const wide = useMediaQuery(COMMUNITY_QUERY);
  // One's own, first in the list, only where there is no other.
  const first = listedAreas(ui.home?.areas ?? [])[0] ?? ui.home?.ownArea;
  // On to where one was last (the user, 2026-12-22) – not back to what was just left for here.
  const lastPage = useLastArea();
  const left = use(PageBefore)?.pathname;
  const last = lastPage && parsePath(lastPage.to).pathname !== left ? lastPage : null;
  const passing = wide && Boolean(first);
  // Passed on to an area (the column beside it lists the areas): the draft goes with it, typed there.
  useEffect(() => (passing ? undefined : endAreaDraft), [passing, endAreaDraft]);
  if (passing && first)
    return last ? (
      <Navigate to={last.to} state={lastPageState(last)} replace />
    ) : (
      <Navigate to={routes.cloudAreaStart(ui.workspace.id, first.id)} replace />
    );
  return (
    <CloudPage
      docTitle={t('Bereiche')}
      title={t('Bereiche')}
      cover={PAGE_COVERS.areas}
      searchRow
      crumbs={[{ label: t('Bereiche') }]}
      barRow={routes.cloudAreas(ui.workspace.id)}
      nodes={[]}
      tab={areaTabPlace(ui.areaTab)}
      // The list scrolls in itself, as Post's (the user, 2026-12-21).
      fill
      // The tabs; the search, the order and what is made here on the right; a new one's name is typed in the
      // list, where it will stand, as in the column.
      toolbar={
        <div className="flex min-w-0 shrink-0 items-center gap-2 empty:hidden">
          <AreaListTabs />
          <PageTools>
            {fold !== '' && (
              <span
                className="text-xs whitespace-nowrap text-muted-foreground max-sm:sr-only"
                role="status"
              >
                {found === 0
                  ? t('Kein Bereich gefunden')
                  : pluralize(found, t('Bereich'), t('Bereiche'))}
              </span>
            )}
            <ViewSearch label={t('Bereiche durchsuchen')} value={query} onChange={setQuery} fill />
            <AreaSortMenu sort={sort} onSort={setSort} />
            {ui.home?.canCreateAreas && !inArchive && (
              <BarMake>
                <HeadButton
                  label={t('Neuer Bereich')}
                  icon={PlusIcon}
                  onPress={() => ui.newArea()}
                />
              </BarMake>
            )}
          </PageTools>
        </div>
      }
    >
      {() => (
        <>
          {!ui.home ? (
            <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
              {[0, 1, 2].map((card) => (
                <Skeleton key={card} className="h-56" />
              ))}
            </div>
          ) : !shows && inArchive ? (
            <Empty
              icon={ArchiveIcon}
              title={t('Nichts im Archiv')}
              message={t(
                'Hier liegen Bereiche, die gerade niemand braucht. „Archivieren“ steht im Menü eines Bereichs.',
              )}
            />
          ) : !shows ? (
            <Empty
              icon={UsersFourIcon}
              title={t('Noch kein Bereich')}
              message={t(
                'Ein Bereich ist der Ort eines Teams: mit Farbe, Leuten und allem, woran es arbeitet.',
              )}
              action={
                ui.home.canCreateAreas && (
                  <Button onPress={() => ui.newArea()} size="lg">
                    {t('Neuer Bereich')}
                    <PlusIcon data-icon="inline-end" />
                  </Button>
                )
              }
            />
          ) : (
            // The column's own list, pictures, Unterbereiche and all (the user, 2026-12-23).
            <AreasList
              key={ui.areaTab}
              query={query}
              onQuery={setQuery}
              sort={sort}
              menuProps={menu.propsFor}
              openFirst
              className={cn('head-list head-room overflow-y-auto', LIST_AT_FOOT, LIST_FOOT_ROOM)}
            />
          )}
          <AreaContextMenu area={menu.area} at={menu.at} onClose={menu.close} />
        </>
      )}
    </CloudPage>
  );
}
