import { cloudAccessAtLeast, type CloudNode } from '@slider/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCloudList } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { fetchDocument, writerKeys } from '@/lib/api/writer';
import { routes } from '@/lib/routes';
import { useCloud } from '../hooks/useCloud';
import { areaTrail, withOwnArea } from '../lib/areas';
import { isHomePage, useCreatePage, type NewPage } from '../lib/pages';
import { AreaMark } from './AreaMark';
import { useAreaHead } from './AreaViews';
import { CloudPage, type Crumb } from './CloudPage';
import { PageRow } from './PageRow';
import { PageScreen } from './PageScreen';
import { Spinner } from '@/components/ui/spinner';
import { Empty } from '@/components/ui/empty';

/*
 * A place's Startseite – an area's, the workspace's (its own area's), one's own: the page
 * „Startseite.md“ where the place's pages lie, with the tools of every page. Its pages are made
 * from it („/Seite“) and lie beside it, as Notion's under a page. It starts empty – nothing filled
 * in for anyone: before anyone wrote one it is an empty page, „Schreiben“ in hand for who may
 * write there; what is first typed (or drawn) in it makes the file, with it in – opening it writes
 * nothing. It is the place's, so it is not deleted, only emptied.
 */

interface PlaceChrome {
  docTitle: string;
  title: ReactNode;
  /** Under the title: an area's views as tabs (`useAreaHead`). */
  subtitle?: ReactNode;
  /** A picture over the head (an area's, `useAreaHead`). */
  cover?: ReturnType<typeof useAreaHead>['cover'];
  /** At the head's end in the page's own menu's place: an area's „Einstellungen“. */
  actions?: ReactNode;
  lead?: ReactNode;
  barRow?: string;
  crumbs: Crumb[];
}

function PlaceHome({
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
  const queryClient = useQueryClient();
  const [made, setMade] = useState<{ id: string; parentId: string | null } | null>(null);
  // The one being made: typing meanwhile waits for the same file.
  const making = useRef<Promise<CloudNode | null> | null>(null);
  // Being made from what was typed: the list may know it before it is read – the typing goes on
  // in the page without a file meanwhile.
  const [creating, setCreating] = useState(false);

  const home = nodes?.find((node) => node.kind === 'file' && isHomePage(node.name));
  // The one made here stays open while one is on it, whatever the list says meanwhile.
  const pageId = made?.id ?? (creating ? null : (home?.id ?? null));
  const { crumbs, ...frame } = chrome;
  const at = {
    workspaceId: workspace.id,
    areaId: place?.areaId ?? null,
    parentId: place?.parentId ?? made?.parentId ?? null,
  };

  // Typed into: the file made with what stands, read, then the same page goes on with it – what
  // came in meanwhile is sent from there (`PageSync.adopt`). Failed: the next change tries again.
  const start = (markdown: () => string): Promise<CloudNode | null> => {
    if (making.current) return making.current;
    setCreating(true);
    making.current = (async () => {
      try {
        const node = await createPage({
          title: 'Startseite',
          ...newHome,
          markdown: markdown(),
          onlyNew: true,
        });
        queryClient.setQueryData(writerKeys.document(node.id), await fetchDocument(node.id));
        setMade({ id: node.id, parentId: node.parentId });
        return node;
      } catch (error) {
        making.current = null;
        setCreating(false);
        if (error instanceof ApiError && error.status === 409) {
          onTaken();
          return null;
        }
        ui.notify(error instanceof Error ? error.message : 'Startseite nicht angelegt', 'danger');
        return null;
      }
    })();
    return making.current;
  };

  // Kept while it is made, though the list is read anew meanwhile („Notizen“ made with it).
  if (pageId || creating || (canWrite && nodes)) {
    return (
      <PageScreen
        // Not written yet, then made from it: one screen, one editor, typed on throughout.
        key={made || !pageId ? 'new' : pageId}
        pageId={pageId}
        place={at}
        // Kept by its place: the same before and after it has a file.
        toolKey={`home:${at.areaId ?? at.workspaceId}`}
        crumbs={() => crumbs}
        onTyped={pageId ? undefined : (markdown) => void start(markdown)}
        {...frame}
      />
    );
  }

  return (
    <CloudPage
      {...frame}
      crumbs={crumbs}
      nodes={[]}
      // The row a written one has, so the page stands where it will – the tools' place kept while
      // the list is read for who may write here.
      toolbar={<PageRow root={null} tools={canWrite ? keepPlace : undefined} />}
    >
      {() =>
        nodes ? (
          // Not written yet, and not one's to write: an empty page, as an empty one reads.
          <div className="page-frame w-full">
            <div className="page-body" />
          </div>
        ) : (
          <Empty aria-busy>
            <Spinner />
          </Empty>
        )
      }
    </CloudPage>
  );
}

/** The tools' place in the row, nothing put in it yet. */
const keepPlace = () => {};

/**
 * An area's Startseite (the workspace's: its own area's) – at `/bereich/:id` with the area's
 * views as its title (`chrome`).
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
  const areas = withOwnArea(ui.home);
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const head = useAreaHead(area, 'home');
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
          ...head,
          // Its „Einstellungen“ only – nothing of the page's own menu there (the user, 2026-12-21).
          actions: head.actions ?? null,
          lead: <AreaMark area={area} size="head" />,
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
