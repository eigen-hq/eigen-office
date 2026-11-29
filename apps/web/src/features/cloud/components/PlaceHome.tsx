import { cloudAccessAtLeast, type CloudNode } from '@slider/shared';
import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCloudList } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { routes } from '@/lib/routes';
import { Button, LoadingState } from '@/ui';
import { useCloud } from '../hooks/useCloud';
import { areaTrail } from '../lib/areas';
import { isHomePage, useCreatePage, type NewPage } from '../lib/pages';
import { AreaMark } from './AreaMark';
import { AreaViews } from './AreaViews';
import { CloudPage, type Crumb } from './CloudPage';
import { PageRow } from './PageRow';
import { PageScreen } from './PageScreen';

/*
 * A place's Startseite – an area's, the workspace's (its own area's), one's own: the page
 * „Startseite.md“ where the place's pages lie, read first, „Bearbeiten“ beside. Its pages are made
 * from it („/Seite“) and lie beside it, as Notion's under a page. It starts empty – nothing filled
 * in for anyone: before anyone wrote one it is an empty page, „Bearbeiten“ makes it (empty) and
 * opens it to be written in. It is the place's, so it is not deleted, only emptied.
 */

export interface PlaceChrome {
  docTitle: string;
  title: ReactNode;
  lead?: ReactNode;
  barRow?: string;
  crumbs: Crumb[];
}

export function PlaceHome({
  nodes,
  onTaken,
  place,
  newHome,
  canWrite,
  chrome,
}: {
  /** What lies where the place's pages lie; `undefined` while it is read. */
  nodes: readonly CloudNode[] | undefined;
  /** Someone wrote the first one meanwhile: the list is read anew, theirs opens. */
  onTaken: () => void;
  /** Where its pages lie – `null` while that folder is not made yet (nothing in it to show). */
  place: { areaId: string | null; parentId: string | null } | null;
  /** Where the first Startseite is made. */
  newHome: Omit<NewPage, 'title' | 'markdown' | 'onlyNew'>;
  canWrite: boolean;
  chrome: PlaceChrome;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const createPage = useCreatePage(workspace.id);
  const [made, setMade] = useState<{ id: string; parentId: string | null } | null>(null);
  const [making, setMaking] = useState(false);

  const home = nodes?.find((node) => node.kind === 'file' && isHomePage(node.name));
  // The one made here stays open while one is on it, whatever the list says meanwhile.
  const pageId = made?.id ?? home?.id;
  const { crumbs, ...frame } = chrome;

  if (pageId) {
    return (
      <PageScreen
        key={pageId}
        pageId={pageId}
        place={{
          workspaceId: workspace.id,
          areaId: place?.areaId ?? null,
          parentId: place?.parentId ?? made?.parentId ?? null,
        }}
        crumbs={() => crumbs}
        editing={made?.id === pageId}
        {...frame}
      />
    );
  }

  const start = async () => {
    setMaking(true);
    try {
      const node = await createPage({
        title: 'Startseite',
        ...newHome,
        onlyNew: true,
      });
      setMade({ id: node.id, parentId: node.parentId });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        onTaken();
        return;
      }
      ui.notify(error instanceof Error ? error.message : 'Startseite nicht angelegt', 'danger');
    } finally {
      setMaking(false);
    }
  };

  return (
    <CloudPage
      {...frame}
      crumbs={crumbs}
      nodes={[]}
      // The row a written one has, so the page stands where it will.
      toolbar={<PageRow root={null} />}
      actions={
        <div className="flex items-center gap-3">
          {canWrite && nodes && (
            <Button
              variant="secondary"
              size="sm"
              icon="edit"
              disabled={making}
              onClick={() => void start()}
            >
              Bearbeiten
            </Button>
          )}
        </div>
      }
    >
      {() =>
        nodes ? (
          // Not written yet: an empty page, as an empty one reads.
          <div className="page-frame w-full pt-2">
            <div className="page-body" />
          </div>
        ) : (
          <LoadingState />
        )
      }
    </CloudPage>
  );
}

/**
 * An area's Startseite (the workspace's: its own area's) – at `/bereich/:id` with the area's
 * views as its title, on „Seiten“ under its tabs (`chrome`).
 */
export function AreaHome({
  areaId,
  chrome: given,
}: {
  areaId: string;
  chrome?: Pick<PlaceChrome, 'docTitle' | 'title' | 'barRow' | 'crumbs'>;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const areas = ui.home?.areas;
  const area = areas?.find((each) => each.id === areaId) ?? null;
  // Its pages – they are not among its files.
  const list = useCloudList(
    workspace.id,
    { scope: 'folder', area: areaId, app: 'pages' },
    Boolean(areaId),
  );

  // Gone or not one's to see: its files' page says so.
  if (areas && !area) return <Navigate to={routes.cloudAreaFiles(workspace.id, areaId)} replace />;

  const chrome: PlaceChrome = given
    ? given
    : area
      ? {
          docTitle: area.name,
          title: <AreaViews area={area} current="home" />,
          lead: <AreaMark area={area} size="lg" />,
          barRow: routes.cloudArea(workspace.id, area.id),
          crumbs: [
            ...areaTrail(workspace.id, areas ?? [], area).slice(0, -1),
            { label: area.name },
          ],
        }
      : { docTitle: 'Bereich', title: ' ', crumbs: [] };
  return (
    <PlaceHome
      nodes={list.data?.nodes}
      onTaken={() => void list.refetch()}
      place={{ areaId, parentId: null }}
      newHome={{ areaId }}
      canWrite={cloudAccessAtLeast(list.data?.access ?? area?.access ?? null, 'edit')}
      chrome={chrome}
    />
  );
}
