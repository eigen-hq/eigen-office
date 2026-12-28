import type { CloudHome } from '@slider/shared';
import { useLocation } from 'react-router';
import { DEFAULT_COVER } from '@/features/chat';
import { PAGE_COVERS } from '@/lib/page-covers';
import { routes } from '@/lib/routes';
import { areaCover, areaOfNote, withOwnArea } from '../lib/areas';
import { ALL_SCOPE, OWN_SCOPE, WORKSPACE_SCOPE } from '../lib/scopes';
import { useCloud } from './useCloud';

/** The overviews with „Alle“, each with its own picture there. */
const PAGES = [
  [routes.cloudTodos, PAGE_COVERS.todos],
  [routes.cloudNotes, PAGE_COVERS.notes],
  [routes.cloudFiles, PAGE_COVERS.files],
  [routes.cloudCalendar, PAGE_COVERS.calendar],
] as const;

/** The picture a page or a note wears without one of its own (the user, 2026-12-28): its area's. */
export function placeCover(home: CloudHome | undefined, areaId: string | null) {
  const area = areaId === null ? home?.ownArea : areaOfNote(home, areaId);
  return (area && areaCover(area, withOwnArea(home) ?? [])) ?? DEFAULT_COVER;
}

/**
 * The picture over an overview's head („Aufgaben“, „Notizen“) by the place open in it: the area's as
 * on its own page (the workspace's and one's own too), changed only there; on „Alle“ the page's own
 * (`PAGE_COVERS`, the user, 2026-12-22).
 */
export function useScopeCover(current: string) {
  const { home, workspace } = useCloud();
  const { pathname } = useLocation();
  if (current === ALL_SCOPE) {
    const page = PAGES.find(([route]) => {
      const at = route(workspace.id);
      return pathname === at || pathname.startsWith(`${at}/`);
    });
    return page?.[1] ?? null;
  }
  const area =
    current === OWN_SCOPE
      ? home?.ownArea
      : home?.areas.find((each) => (current === WORKSPACE_SCOPE ? each.root : each.id === current));
  return (area && areaCover(area, withOwnArea(home) ?? [])) ?? DEFAULT_COVER;
}
