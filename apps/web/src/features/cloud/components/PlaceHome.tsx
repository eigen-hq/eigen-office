import { cloudAccessAtLeast, type CloudNode } from '@slider/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useCloudList } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { openedPage } from '@/lib/api/waiting-pages';
import { writerKeys } from '@/lib/api/writer';
import { routes } from '@/lib/routes';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import { isHomePage, useCreatePage } from '../lib/pages';
import type { TabPlace } from '@/components/motion';
import { useAreaHead } from './AreaViews';
import { CloudPage, type Crumb } from './CloudPage';
import { PageRow } from './PageRow';
import { PageScreen } from './PageScreen';
import { LoadFailed } from './Empty';
import { Spinner } from '@/components/ui/spinner';
import { Empty } from '@/components/ui/empty';
import { t } from '@/lib/i18n';

/*
 * A place's Startseite – an area's, the workspace's (its own area's), one's own: the page
 * „Startseite.md“ where the place's pages lie, with the tools of every page. Its pages are made
 * from it („/Seite“) and lie beside it, as Notion's under a page. It starts empty – nothing filled
 * in for anyone: before anyone wrote one it is an empty page, „Schreiben“ in hand for who may
 * write there; what is first typed (or drawn) in it makes the file, with it in – opening it writes
 * nothing. It is the place's, so it is not deleted, only emptied.
 * A project's „Übersicht“ (`ProjectOverview`) is the same page, found by its project.
 */

export interface PlaceChrome {
  docTitle: string;
  title: ReactNode;
  /** Under the title: an area's views as tabs (`useAreaHead`). */
  subtitle?: ReactNode;
  /** A picture over the head (an area's, `useAreaHead`). */
  cover?: ReturnType<typeof useAreaHead>['cover'] | null;
  /** Which of those tabs it is (`CloudPage`). */
  tab?: TabPlace | undefined;
  /** At the head's end in the page's own menu's place: an area's „Einstellungen“. */
  actions?: ReactNode;
  lead?: ReactNode;
  barRow?: string;
  crumbs: Crumb[];
  /** At the start of the page's row: the views it stands among (a project's). */
  rowStart?: ReactNode;
}

export function PlaceHome({
  homeId,
  failed,
  onTaken,
  place,
  make,
  toolKey,
  canWrite,
  chrome,
}: {
  /** Its page; `null`: none written yet, `undefined` while that is read. */
  homeId: string | null | undefined;
  /** It could not be read (`homeId` undefined): said, with another try – not a spinner. */
  failed?: { message: string; onRetry: () => void } | undefined;
  /** Someone wrote the first one meanwhile: the list is read anew, theirs opens. */
  onTaken?: () => void;
  /** Where its pages lie – `null` while that folder is not made yet (nothing in it to show). */
  place: { areaId: string | null; parentId: string | null } | null;
  /** Makes the page with what was typed; one there meanwhile: refused (409). */
  make: (markdown: string) => Promise<CloudNode>;
  /** What the tool in hand is kept by: the same before and after it has a file. */
  toolKey: string;
  canWrite: boolean;
  chrome: PlaceChrome;
}) {
  const ui = useCloud();
  const { workspace } = ui;
  const queryClient = useQueryClient();
  const [made, setMade] = useState<{ id: string; parentId: string | null } | null>(null);
  // One is being made, or was: typing meanwhile makes no second.
  const making = useRef(false);
  // Being made from what was typed: the list may know it before it is read – the typing goes on
  // in the page without a file meanwhile.
  const [creating, setCreating] = useState(false);

  // The one made here stays open while one is on it, whatever the list says meanwhile.
  const pageId = made?.id ?? (creating ? null : (homeId ?? null));
  const { crumbs, rowStart, ...frame } = chrome;
  const at = {
    workspaceId: workspace.id,
    areaId: place?.areaId ?? null,
    parentId: place?.parentId ?? made?.parentId ?? null,
  };

  // Typed into: the file made with what stands, read, then the same page goes on with it – what
  // came in meanwhile is sent from there (`PageSync.adopt`). Failed: the next change tries again.
  const start = async (markdown: () => string) => {
    if (making.current) return;
    making.current = true;
    setCreating(true);
    try {
      const node = await make(markdown());
      queryClient.setQueryData(writerKeys.document(node.id), openedPage(node));
      setMade({ id: node.id, parentId: node.parentId });
    } catch (error) {
      making.current = false;
      setCreating(false);
      if (error instanceof ApiError && error.status === 409) {
        onTaken?.();
        return;
      }
      ui.notify(error instanceof Error ? error.message : t('Seite nicht angelegt'), 'danger');
    }
  };

  // Kept while it is made, though the list is read anew meanwhile („Notizen“ made with it).
  if (pageId || creating || (canWrite && homeId !== undefined)) {
    return (
      <PageScreen
        // Not written yet, then made from it: one screen, one editor, typed on throughout.
        key={made || !pageId ? 'new' : pageId}
        pageId={pageId}
        place={at}
        toolKey={toolKey}
        rowStart={rowStart}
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
      tab={frame.tab && { ...frame.tab, waits: homeId === undefined && !failed }}
      nodes={[]}
      // The row a written one has, so the page stands where it will – the tools' place kept while
      // the list is read for who may write here.
      toolbar={
        failed ? (
          rowStart
        ) : (
          <PageRow root={null} start={rowStart} tools={canWrite ? keepPlace : undefined} />
        )
      }
    >
      {() =>
        homeId !== undefined ? (
          // Not written yet, and not one's to write: an empty page, as an empty one reads.
          <div className="page-frame w-full">
            <div className="page-body" />
          </div>
        ) : failed ? (
          <LoadFailed {...failed} />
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
 * An area's Startseite (the workspace's: its own area's) – at `/bereich/:id/seite` with the area's
 * views as its title (`chrome`).
 */
export function AreaHome({ areaId }: { areaId: string }) {
  const ui = useCloud();
  const { workspace } = ui;
  const areas = withOwnArea(ui.home);
  const area = areas?.find((each) => each.id === areaId) ?? null;
  const head = useAreaHead(area, 'home');
  const createPage = useCreatePage(workspace.id);
  // Its pages – they are not among its files.
  const list = useCloudList(
    workspace.id,
    { scope: 'folder', area: areaId, app: 'pages' },
    Boolean(areaId),
  );

  // Gone or not one's to see: its files' page says so.
  if (areas && !area) return <Navigate to={routes.cloudArea(workspace.id, areaId)} replace />;

  const chrome: PlaceChrome = area
    ? {
        docTitle: area.name,
        ...head,
        // Its „Einstellungen“ only – nothing of the page's own menu there (the user, 2026-12-21).
        actions: head.actions ?? null,
        barRow: routes.cloudArea(workspace.id, area.id),
      }
    : { docTitle: t('Bereich'), title: ' ', crumbs: [] };
  const nodes = list.data?.nodes;
  return (
    <PlaceHome
      homeId={
        nodes && (nodes.find((node) => node.kind === 'file' && isHomePage(node.name))?.id ?? null)
      }
      failed={
        !nodes && list.error
          ? { message: list.error.message, onRetry: () => void list.refetch() }
          : undefined
      }
      onTaken={() => void list.refetch()}
      place={{ areaId, parentId: null }}
      make={(markdown) => createPage({ title: t('Startseite'), areaId, markdown, onlyNew: true })}
      toolKey={`home:${areaId}`}
      canWrite={cloudAccessAtLeast(list.data?.access ?? area?.access ?? null, 'edit')}
      chrome={chrome}
    />
  );
}
