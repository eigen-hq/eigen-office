import { useState, type HTMLAttributes } from 'react';
import { Link } from 'react-router';
import { keptViewOrderSchema } from '@slider/shared';
import { useKept } from '@/lib/api';
import { routes } from '@/lib/routes';
import { cn, ContextMenu, useRowMenu } from '@/ui';
import { startViewSwitch, useViewSwitchTop, VIEW_LINK_CLASS, VIEW_TITLE_CLASS } from './viewSwitch';

const VIEWS = [
  // Written out in full so Tailwind finds the classes; the morph is `.view-title`'s (index.css).
  {
    key: 'reviews',
    label: 'Präsentationen',
    to: routes.workspace,
    name: '[view-transition-name:workspace-view-reviews]',
  },
  {
    key: 'material',
    label: 'Bibliothek',
    to: routes.workspaceMaterial,
    name: '[view-transition-name:workspace-view-material]',
  },
] as const;

/** An area's second view in Cloud, its agents (`AreaViews`) – written out in full for Tailwind. */
const AGENTS_NAME = '[view-transition-name:workspace-view-agents]';
const TODOS_NAME = '[view-transition-name:workspace-view-todos]';
const AREAS_NAME = '[view-transition-name:workspace-view-areas]';

/** Cloud's two: its start and the same library, beside the files – its agents are in its side bar. */
const CLOUD_VIEWS = [
  { ...VIEWS[0], label: 'Zuletzt', to: routes.cloud },
  { ...VIEWS[1], to: (workspaceId: string) => routes.cloudLibrary(workspaceId) },
] as const;

/** Writer's two: its documents and the same library, beside them. */
const WRITER_VIEWS = [
  { ...VIEWS[0], label: 'Dokumente', to: routes.documents },
  { ...VIEWS[1], to: (workspaceId: string) => routes.writerLibrary(workspaceId) },
] as const;

export type WorkspaceView = (typeof VIEWS)[number]['key'];

/**
 * The page title of a workspace's views, „Präsentationen  Bibliothek“: the open one in
 * full size and colour, the others smaller and lighter, links to them. Switching morphs the two labels into
 * each other (view transition) while the page below crossfades. Meant as `PageHeader`'s title
 * with `titleRow`.
 */
export function WorkspaceViews({
  workspaceId,
  current,
  app = 'slider',
}: {
  workspaceId: string;
  current: WorkspaceView;
  /** Whose pages these are – Cloud's start is „Zuletzt“, Writer's „Dokumente“. */
  app?: 'slider' | 'cloud' | 'writer';
}) {
  return (
    <ViewTitles
      views={(app === 'cloud' ? CLOUD_VIEWS : app === 'writer' ? WRITER_VIEWS : VIEWS).map(
        (view) => ({
          ...view,
          to: view.to(workspaceId),
        }),
      )}
      current={current}
    />
  );
}

/** A view's name in the title, where it leads, and the name its label morphs under. */
export interface ViewTitle {
  key: string;
  label: string;
  to: string;
  name: string;
}
/**
 * The names the labels morph under (`styles/index.css`): the first view's, the second's (an
 * area's „Chat“ takes the library's), an area's files and to-dos, the agents', and the workspace's
 * areas.
 */
export const VIEW_NAMES = {
  first: VIEWS[0].name,
  second: VIEWS[1].name,
  agents: AGENTS_NAME,
  files: '[view-transition-name:workspace-view-files]',
  todos: TODOS_NAME,
  areas: AREAS_NAME,
} as const;

/**
 * Views as a page's title – the open one large, the others links beside it. A workspace's
 * (`WorkspaceViews`), and an area's in Cloud: its files and its agents. With `kept`, in one's own
 * order (`KeptViewTitles`).
 */
export function ViewTitles({
  views,
  current,
  kept,
}: {
  views: readonly ViewTitle[];
  current: string;
  /** The key (`/me/kept`) one's own order of these views is kept under. */
  kept?: string;
}) {
  useViewSwitchTop(current);
  if (kept) return <KeptViewTitles views={views} current={current} kept={kept} />;
  return (
    <span className="flex min-w-0 items-baseline gap-5">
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
} & Omit<HTMLAttributes<HTMLElement>, 'className'>) {
  return view.key === current ? (
    <span aria-current="page" className={cn(view.name, VIEW_TITLE_CLASS, className)} {...rest}>
      {view.label}
    </span>
  ) : (
    <Link
      to={view.to}
      viewTransition
      onClick={startViewSwitch}
      className={cn(view.name, VIEW_TITLE_CLASS, VIEW_LINK_CLASS, className)}
      {...rest}
    >
      {view.label}
    </Link>
  );
}

const NOTHING_KEPT: string[] = [];

/** The views in the kept order; one the app added since stands after the one before it. */
function inKeptOrder<T extends { key: string }>(
  views: readonly T[],
  kept: readonly string[],
) {
  const ordered = kept.flatMap((key) => views.filter((view) => view.key === key));
  views.forEach((view, index) => {
    if (ordered.includes(view)) return;
    const before = views
      .slice(0, index)
      .reverse()
      .find((each) => ordered.includes(each));
    ordered.splice(before ? ordered.indexOf(before) + 1 : 0, 0, view);
  });
  return ordered;
}

/** `ids` with `id` moved to `to`; unchanged where it cannot go. */
function moved(ids: readonly string[], id: string, to: number) {
  const from = ids.indexOf(id);
  if (from < 0 || to < 0 || to >= ids.length || from === to) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * Views in one's own order (the user, 2026-12-15: „die reihenfolge anpassen können für mich
 * custom“): a label dragged to its place, or right click (long press, Shift+F10) › „Nach links“,
 * „Nach rechts“, „Reihenfolge zurücksetzen“. Kept with the account, the same on every device; views
 * not here (an area without „Bereiche“) keep their place in it.
 */
function KeptViewTitles({
  views,
  current,
  kept: key,
}: {
  views: readonly ViewTitle[];
  current: string;
  kept: string;
}) {
  const [kept, keep] = useKept(
    key,
    `slider.views.${key}`,
    (value) => keptViewOrderSchema.parse(value),
    NOTHING_KEPT,
  );
  const ordered = inKeptOrder(views, kept);
  // While dragging, the order moves here alone; letting go keeps it.
  const [dragging, setDragging] = useState<{ key: string; order: string[] } | null>(null);
  const arranged = dragging ? inKeptOrder(views, dragging.order) : ordered;
  /** Keeps `order` for the views here, the others kept after in their old order. */
  const keepOrder = (order: readonly string[]) =>
    keep((before) => [...order, ...before.filter((each) => !order.includes(each))]);
  const ids = ordered.map((view) => view.key);
  return (
    <span className="flex min-w-0 items-baseline gap-5">
      {arranged.map((view, index) => (
        <KeptViewLabel
          key={view.key}
          view={view}
          current={current}
          dragged={dragging?.key === view.key}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            // Firefox starts no drag without data; Cloud's drops look for files and nodes only.
            event.dataTransfer.setData('text/plain', view.label);
            setDragging({ key: view.key, order: ids });
          }}
          onDragOver={(event) => {
            if (!dragging) return;
            event.preventDefault();
            if (dragging.key !== view.key)
              setDragging({ ...dragging, order: moved(dragging.order, dragging.key, index) });
          }}
          onDrop={(event) => event.preventDefault()}
          onDragEnd={() => {
            if (!dragging) return;
            if (dragging.order.join() !== ids.join()) keepOrder(dragging.order);
            setDragging(null);
          }}
          left={index > 0 ? () => keepOrder(moved(ids, view.key, index - 1)) : undefined}
          right={
            index < ids.length - 1 ? () => keepOrder(moved(ids, view.key, index + 1)) : undefined
          }
          reset={kept.length > 0 ? () => keep(() => []) : undefined}
        />
      ))}
    </span>
  );
}

/** A label one can drag, with its menu (right click, long press, Shift+F10). */
function KeptViewLabel({
  view,
  current,
  dragged,
  left,
  right,
  reset,
  ...drag
}: {
  view: ViewTitle;
  current: string;
  dragged: boolean;
  left?: () => void;
  right?: () => void;
  reset?: () => void;
} & Pick<HTMLAttributes<HTMLElement>, 'onDragStart' | 'onDragOver' | 'onDrop' | 'onDragEnd'>) {
  const menu = useRowMenu();
  return (
    <>
      <ViewLabel
        view={view}
        current={current}
        draggable
        {...drag}
        {...menu.props}
        className={cn(dragged && 'opacity-50')}
      />
      {menu.at && (
        <ContextMenu
          label={view.label}
          actions={[
            ...(left ? [{ label: 'Nach links', icon: 'arrowBack' as const, onSelect: left }] : []),
            ...(right
              ? [{ label: 'Nach rechts', icon: 'arrowForward' as const, onSelect: right }]
              : []),
            ...(reset
              ? [{ label: 'Reihenfolge zurücksetzen', icon: 'undo' as const, onSelect: reset }]
              : []),
          ]}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </>
  );
}
