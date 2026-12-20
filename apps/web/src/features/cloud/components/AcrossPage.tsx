import type { ReactNode } from 'react';
import { searchFold, type CloudNode, type CloudScope } from '@slider/shared';
import { useCloudList } from '@/lib/api';
import { useViewChoice } from '@/lib/view-choice';
import { useCloud } from '../hooks/useCloud';
import { useStoredChoice } from '../hooks/useStoredChoice';
import {
  CLOUD_SORTS,
  CLOUD_VIEW_KEY,
  CLOUD_VIEWS,
  filterNodes,
  SORT_TURNS,
  sortNodes,
  type CloudSort,
  type CloudView,
  type TypeFilter,
} from '../lib/kinds';
import { CloudPage } from './CloudPage';
import { Empty, LoadFailed } from './Empty';
import { FileBrowser, FileBrowserSkeleton, type BrowserMode } from './FileBrowser';
import { ListToolbar } from './ListToolbar';
import { FunnelIcon, MagnifyingGlassIcon, type Icon as PhosphorIcon } from '@phosphor-icons/react';

/** A list across folders – „Papierkorb“: where each thing lies beside it. */
export function AcrossPage({
  scope,
  title,
  mode = 'across',
  empty,
  actions,
  search,
  above,
  filled = false,
  query = '',
  filter,
  onFilterChange,
  count,
}: {
  scope: CloudScope;
  title: string;
  mode?: BrowserMode;
  empty: { icon: PhosphorIcon; title: string; message: string };
  actions?: (nodes: readonly CloudNode[]) => ReactNode;
  /** The page's search field (`ViewSearch`), right in the toolbar. */
  search?: ReactNode;
  /** Between toolbar and list. */
  above?: (nodes: readonly CloudNode[], view: CloudView) => ReactNode;
  /** Something else fills the page (`above`): no „nothing here“ under it. */
  filled?: boolean;
  /** What the page's search field says: only the names with it in them. */
  query?: string;
  /** The kinds of files shown (the chips as over a place's list) – the page keeps it, as `query`. */
  filter?: TypeFilter;
  onFilterChange?: (filter: TypeFilter) => void;
  /** How many things lie here: stands on „Alle“. */
  count?: number | undefined;
}) {
  const ui = useCloud();
  const listing = useCloudList(ui.workspace.id, { scope });
  // The same one view as every place of the files (`FilesPage`).
  const [view, setView] = useViewChoice(CLOUD_VIEW_KEY, CLOUD_VIEWS, 'list');
  // As a place's (`FilesPage`): the header over the rows sorts, as tiles the toolbar's choice –
  // newest first unless changed.
  const [sort, setSort] = useStoredChoice(`slider.cloud.sort:${scope}`, CLOUD_SORTS, 'changed');
  const [turn, setTurn] = useStoredChoice(`slider.cloud.sort-turn:${scope}`, SORT_TURNS, 'as-is');
  const all = listing.data?.nodes ?? [];
  const needle = searchFold(query.trim());
  const named = needle ? all.filter((node) => searchFold(node.name).includes(needle)) : all;
  const nodes = sortNodes(filter ? filterNodes(named, filter) : named, sort, turn);
  return (
    <CloudPage
      docTitle={title}
      title={title}
      crumbs={[{ label: title }]}
      nodes={nodes}
      actions={actions?.(all)}
      toolbar={
        <ListToolbar
          search={search}
          filter={filter}
          onFilterChange={onFilterChange}
          count={count}
          {...(view === 'list'
            ? {}
            : {
                sort,
                onSortChange: (next: CloudSort) => {
                  setTurn('as-is');
                  setSort(next);
                },
              })}
          view={view}
          onViewChange={setView}
        />
      }
    >
      {(selection) => (
        <>
          {above?.(nodes, view)}
          {listing.isPending ? (
            <FileBrowserSkeleton view={view} />
          ) : listing.isLoadingError ? (
            <LoadFailed message={listing.error.message} onRetry={() => void listing.refetch()} />
          ) : nodes.length === 0 && !filled ? (
            needle ? (
              <Empty
                icon={MagnifyingGlassIcon}
                title={`Keine Treffer für „${query.trim()}“`}
                message="Gesucht wird in den Namen."
              />
            ) : filter && filter !== 'all' ? (
              // As in a place (`FilesPage`).
              <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
                <FunnelIcon className="size-4 shrink-0" />
                Hier liegt nichts von dieser Art.
              </p>
            ) : (
              <Empty {...empty} />
            )
          ) : (
            <FileBrowser
              nodes={nodes}
              mode={mode}
              view={view}
              selection={selection}
              sorting={{
                sort,
                turn,
                onSort: (next) => {
                  setTurn(next === sort && turn === 'as-is' ? 'reversed' : 'as-is');
                  setSort(next);
                },
              }}
            />
          )}
        </>
      )}
    </CloudPage>
  );
}
