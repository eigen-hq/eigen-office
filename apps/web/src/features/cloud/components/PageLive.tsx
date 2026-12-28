import { isOpenTodo, type CloudNode } from '@slider/shared';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCalendarEvents, useCloudList, useProjects, useTodos, type CloudPlace } from '@/lib/api';
import { DAY, formatDay, formatTime } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { LiveKind, PageHost, PageLinkKind, PageTarget } from '@/features/pages';
import { useCloud } from '../hooks/useCloud';
import { namedHref } from '../lib/named';
import { listedAreas, noteInAreas, ownAreaName, withOwnArea } from '../lib/areas';
import {
  isHomePage,
  isNoteIn,
  isPageName,
  NEW_PAGE_PARAM,
  NOTES_FOLDER,
  pageTitle,
  useCreatePage,
} from '../lib/pages';
import { AreaMark } from './AreaMark';
import { FileIcon } from './FileIcon';
import { LinkedPage } from './LinkedPage';
import { UserAvatar } from '@/components/user-avatar';
import { CalendarBlankIcon, CircleIcon, FileTextIcon, NotepadIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * What a page shows of the place it lies in, as it is now (`{{dateien}}`, …): its pages under it,
 * its files, the area's open to-dos, its people, the next appointments. Read here, changed where
 * they live – a row leads there.
 */

/** Where a page lies: an area's top or a folder in it, one's own files or a folder there. */
export interface PagePlace {
  workspaceId: string;
  areaId: string | null;
  parentId: string | null;
  /** The page itself, left out of its place's pages. */
  selfId: string | null;
  /**
   * It is a note: where another opens from it – on the way one came, „Notizen“ or „Bereiche“ (the
   * user, 2026-12-28), not where that note's own address leads (`PagePage`).
   */
  noteHref?: ((note: { id: string; areaId: string | null }) => string) | undefined;
}

const listPlace = (place: PagePlace): CloudPlace =>
  place.parentId
    ? { scope: 'folder', folder: place.parentId }
    : place.areaId
      ? { scope: 'folder', area: place.areaId }
      : { scope: 'folder' };

const SHOWN = 8;

/** Empty: says so (`empty`) – or, without it (pages, files), nothing: read or in Bearbeiten. */
function Rows({ children, empty }: { children: ReactNode[]; empty?: string }) {
  if (children.length > 0) return <ul className="page-live-rows">{children}</ul>;
  return empty ? <p className="page-live-empty">{empty}</p> : null;
}

function Row({
  to,
  icon,
  label,
  meta,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  meta?: string;
}) {
  return (
    <li>
      <Link to={to} className="page-live-row">
        {icon}
        <span className="page-live-label">{label}</span>
        {meta && <span className="page-live-meta">{meta}</span>}
      </Link>
    </li>
  );
}

const More = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className="page-live-more">
    {label}
  </Link>
);

function Pages({ place }: { place: PagePlace }) {
  const list = useCloudList(place.workspaceId, { ...listPlace(place), app: 'pages' });
  const projects = useProjects(place.workspaceId);
  const overviews = new Set(projects.data?.map((project) => project.pageId));
  const pages = (list.data?.nodes ?? []).filter(
    (node) =>
      node.kind === 'file' &&
      isPageName(node.name) &&
      node.id !== place.selfId &&
      // The place's Startseite is where one comes from, not one of its pages; a project's
      // „Übersicht“ stands with its to-dos.
      !isHomePage(node.name) &&
      !overviews.has(node.id),
  );
  if (!list.data || projects.isPending) return null;
  return (
    <Rows>
      {pages.map((page) => (
        <Row
          key={page.id}
          // Beside a note, in its folder, lie notes.
          to={
            place.noteHref && place.parentId
              ? place.noteHref(page)
              : routes.cloudPage(place.workspaceId, page.id)
          }
          icon={<FileTextIcon className="size-4 shrink-0" />}
          label={pageTitle(page.name)}
        />
      ))}
    </Rows>
  );
}

function Files({ place }: { place: PagePlace }) {
  const list = useCloudList(place.workspaceId, listPlace(place));
  if (!list.data) return null;
  // Its files: pages are not among them (`app: 'pages'`) – an uploaded Markdown file is.
  const { nodes } = list.data;
  const all = place.parentId
    ? routes.cloudFolder(place.workspaceId, place.parentId)
    : place.areaId
      ? routes.cloudArea(place.workspaceId, place.areaId)
      : routes.cloudOwn(place.workspaceId);
  const hrefOf = (node: CloudNode) =>
    node.kind === 'folder'
      ? routes.cloudFolder(place.workspaceId, node.id)
      : namedHref(place.workspaceId, { kind: 'file', id: node.id, name: node.name });
  return (
    <>
      <Rows>
        {nodes.slice(0, SHOWN).map((node) => (
          <Row
            key={node.id}
            to={hrefOf(node)}
            icon={<FileIcon kind={node.kind} type={node.fileType} size={20} />}
            label={node.name}
            meta={formatDay(node.updatedAt)}
          />
        ))}
      </Rows>
      {nodes.length > SHOWN && (
        <More to={all} label={t('Alle {{nodes}} ansehen', { nodes: nodes.length })} />
      )}
    </>
  );
}

function Todos({ place }: { place: PagePlace }) {
  const todos = useTodos(place.workspaceId, place.areaId);
  if (!todos.data) return null;
  const open = todos.data.filter((todo) => isOpenTodo(todo.status));
  const all = place.areaId
    ? routes.cloudAreaTodos(place.workspaceId, place.areaId)
    : routes.cloudTodos(place.workspaceId);
  return (
    <>
      <Rows empty={t('Keine offenen Aufgaben.')}>
        {open.slice(0, SHOWN).map((todo) => (
          <Row
            key={todo.id}
            to={all}
            icon={<CircleIcon className="size-4 shrink-0" />}
            label={todo.title}
            meta={todo.dueOn ? t('fällig {{day}}', { day: formatDay(todo.dueOn) }) : undefined}
          />
        ))}
      </Rows>
      {open.length > SHOWN && (
        <More to={all} label={t('Alle {{open}} ansehen', { open: open.length })} />
      )}
    </>
  );
}

function People({ place }: { place: PagePlace }) {
  const ui = useCloud();
  const area = ui.home?.areas.find((each) => each.id === place.areaId) ?? null;
  if (!area) return <p className="page-live-empty">{t('Nur auf der Seite eines Bereichs.')}</p>;
  return (
    <ul className="page-live-people">
      {area.members.map((member) => (
        <li key={member.id} className="page-live-person">
          <UserAvatar author={member} size="default" />
          <span className="min-w-0">
            <span className="page-live-label block">{member.name}</span>
            {member.title && <span className="page-live-meta block">{member.title}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Events({ place }: { place: PagePlace }) {
  const range = useMemo(() => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    return { from: from.toISOString(), to: new Date(from.getTime() + 14 * DAY).toISOString() };
  }, []);
  const events = useCalendarEvents(place.workspaceId, range.from, range.to);
  if (!events.data) return null;
  const next = [...events.data].sort((a, b) => a.start.localeCompare(b.start)).slice(0, SHOWN);
  return (
    <Rows empty={t('Keine Termine in den nächsten zwei Wochen.')}>
      {next.map((event) => {
        const day = event.start.slice(0, 10);
        return (
          <Row
            key={event.id}
            to={routes.cloudCalendar(place.workspaceId, day)}
            icon={<CalendarBlankIcon className="size-4 shrink-0" />}
            label={event.title || t('Ohne Titel')}
            meta={
              event.allDay
                ? formatDay(day)
                : `${formatDay(event.start)} | ${formatTime(event.start)}`
            }
          />
        );
      })}
    </Rows>
  );
}

const LIVE: Record<LiveKind, (place: PagePlace) => ReactNode> = {
  unterseiten: (place) => <Pages place={place} />,
  dateien: (place) => <Files place={place} />,
  aufgaben: (place) => <Todos place={place} />,
  personen: (place) => <People place={place} />,
  termine: (place) => <Events place={place} />,
};

/**
 * What a page may link (the user, 2026-12-28): the notes and the areas' pages, and each area's own
 * page by the area – it is called as the area, and there also before anyone wrote on it.
 */
function useTargets(pages: readonly CloudNode[] | undefined, selfId: string | null) {
  const { home } = useCloud();
  return useMemo<PageTarget[]>(() => {
    const areas = listedAreas(withOwnArea(home) ?? []);
    const fromPages = (pages ?? [])
      .filter((node) => node.id !== selfId && !(isHomePage(node.name) && !node.parentId))
      .map((node): PageTarget => {
        const note = isNoteIn(node, node.location?.folders ?? []);
        const Mark = note ? NotepadIcon : FileTextIcon;
        return {
          kind: 'file',
          id: node.id,
          name: node.name,
          title: pageTitle(node.name),
          place: node.location?.areaName ?? ownAreaName(home),
          mark: <Mark />,
          group: note ? t('Notizen') : t('Seiten'),
        };
      });
    return [
      ...fromPages.filter((each) => each.group === t('Notizen')),
      ...fromPages.filter((each) => each.group === t('Seiten')),
      ...areas
        .filter((area) => !area.archived)
        .map((area): PageTarget => ({
          kind: 'area',
          id: area.id,
          name: area.name,
          title: area.name,
          mark: <AreaMark area={area} />,
          group: t('Startseiten der Bereiche'),
        })),
    ];
  }, [home, pages, selfId]);
}

/** The page's host in Cloud: its links lead where Cloud opens them, its live blocks show the place. */
export function useCloudPageHost(place: PagePlace): PageHost {
  const ui = useCloud();
  const { notify, home } = ui;
  const { workspaceId, areaId, parentId, selfId, noteHref } = place;
  const createPage = useCreatePage(workspaceId);
  // Every page one reaches: what may be linked, and a linked one's name as it is now.
  const pages = useCloudList(workspaceId, { scope: 'pages' }).data?.nodes;
  const targets = useTargets(pages, selfId);
  return useMemo<PageHost>(() => {
    // On an area's page one came through „Bereiche“: a note linked there opens there too.
    const inAreas = home?.areas.some((area) => area.id === areaId);
    const openNote =
      noteHref ??
      (inAreas
        ? (note: { id: string; areaId: string | null }) => noteInAreas(workspaceId, home, note)
        : null);
    return {
      // An area named on a page is its own page, not its chat.
      linkTo: (kind: PageLinkKind, id: string, name: string) => {
        if (kind === 'area') return routes.cloudAreaPage(workspaceId, id);
        const note =
          openNote &&
          kind === 'file' &&
          pages?.find((each) => each.id === id && isNoteIn(each, each.location?.folders ?? []));
        return note ? openNote(note) : namedHref(workspaceId, { kind, id, name });
      },
      live: (kind) => LIVE[kind]({ workspaceId, areaId, parentId, selfId, noteHref }),
      notify,
      createPage: async (title) => {
        try {
          // Made from a note it is one, among the same place's.
          const node = await createPage(
            noteHref
              ? { title, areaId, path: NOTES_FOLDER }
              : { title, parentId, areaId: parentId ? null : areaId },
          );
          // The file's whole name: the link opens it as a page by its ending.
          const href = noteHref
            ? noteHref(node)
            : namedHref(workspaceId, { kind: 'file', id: node.id, name: node.name });
          const fresh = `${href.includes('?') ? '&' : '?'}${NEW_PAGE_PARAM}`;
          return { id: node.id, name: node.name, href: `${href}${fresh}` };
        } catch (error) {
          notify(error instanceof Error ? error.message : t('Seite nicht angelegt'), 'danger');
          return null;
        }
      },
      LinkedPage,
      targets,
      nameOf: (id) =>
        pages?.find((node) => node.id === id)?.name ??
        targets.find((each) => each.id === id)?.name ??
        null,
    };
  }, [workspaceId, areaId, parentId, selfId, noteHref, home, notify, createPage, pages, targets]);
}
