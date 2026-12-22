import {
  CLOUD_AREA_LIST_DEPTH,
  CLOUD_AREA_MAX_DEPTH,
  cloudAccessAtLeast,
  OWN_AREA_NAME,
  searchFold,
  type CloudArea,
} from '@slider/shared';
import { routes } from '@/lib/routes';

/** The areas as lists show them: each followed by those under it, with how deep it lies. */
export function areaTree<A extends Pick<CloudArea, 'id' | 'parentId'>>(
  areas: readonly A[],
): { area: A; depth: number }[] {
  const known = new Set(areas.map((area) => area.id));
  const listed: { area: A; depth: number }[] = [];
  const add = (parentId: string | null, depth: number) => {
    for (const area of areas) {
      // Under one that is not in the list (filtered out) it stands at the top.
      const under = area.parentId !== null && known.has(area.parentId) ? area.parentId : null;
      if (under !== parentId || depth >= CLOUD_AREA_LIST_DEPTH) continue;
      listed.push({ area, depth });
      add(area.id, depth + 1);
    }
  };
  add(null, 0);
  return listed;
}

/**
 * The areas as the column lists them: the ones there from the start first (the workspace's own),
 * then the others, each followed by those under it.
 */
export function listedAreaRows<A extends Pick<CloudArea, 'id' | 'parentId' | 'root' | 'personal'>>(
  areas: readonly A[],
): { area: A; depth: number }[] {
  // The two there from the start first: the workspace's, then one's own.
  const rank = (area: A) => (area.root ? 0 : area.personal ? 1 : 2);
  return areaTree([...areas].sort((a, b) => rank(a) - rank(b)));
}
export const listedAreas = <A extends Pick<CloudArea, 'id' | 'parentId' | 'root' | 'personal'>>(
  areas: readonly A[],
): A[] => listedAreaRows(areas).map(({ area }) => area);

/** The areas whose name has these words (`searchFold`), each with those it lies under. */
export function foundAreas(areas: readonly CloudArea[], fold: string): CloudArea[] {
  const found = new Set(
    areas
      .filter((area) => searchFold(area.name).includes(fold))
      .flatMap((area) => [area, ...areasAbove(areas, area)])
      .map((area) => area.id),
  );
  return areas.filter((area) => found.has(area.id));
}

/**
 * The way to an area, as crumbs: the areas it lies under, then the area itself – every area at
 * the top stands on its own, the workspace's own too (the user, 2026-12-21). Each a link to its
 * page. Files dragged onto one go into that area, where one may put them there.
 */
export function areaTrail(
  workspaceId: string,
  areas: readonly CloudArea[],
  area: CloudArea,
): { label: string; to: string; into?: { areaId: string; name: string } }[] {
  const chain = [...areasAbove(areas, area), area];
  return chain.map((each) => ({
    label: each.name,
    to: routes.cloudArea(workspaceId, each.id),
    ...(cloudAccessAtLeast(each.access, 'edit')
      ? { into: { areaId: each.id, name: each.name } }
      : {}),
  }));
}

/**
 * The area an agent lies in: its own, or – shared in none – the workspace's own (whose „Agenten“
 * lists it); one's own private one without an area in none.
 */
export function agentArea(
  areas: readonly CloudArea[],
  agent: { areaId: string | null; shared: boolean } | undefined,
): CloudArea | null {
  if (!agent) return null;
  if (agent.areaId) return areas.find((each) => each.id === agent.areaId) ?? null;
  return agent.shared ? (areas.find((each) => each.root) ?? null) : null;
}

/**
 * Where an agent lies – the start of its page's path and the side bar's row lit there. Opened
 * from „Agenten“ it stays there: „Agenten › <Agent>“, that row lit. Else an area's
 * (the workspace's own too) lies in that area: its way from the workspace, then the area's
 * „Agenten“, the area's row lit – a step back is that tab, as one came. One's own, without an
 * area, lies under „Agenten“, whose row the address lights already. `agents`: that list.
 */
export function agentHome(
  workspaceId: string,
  areas: readonly CloudArea[],
  area: CloudArea | null,
  /** Opened from „Agenten“ (`useOpenedFrom`): the path stays there, as one came. */
  from: string | null = null,
): { crumbs: { label: string; to: string }[]; agents: string; barRow?: string } {
  if (from) return { crumbs: [{ label: 'Agenten', to: from }], agents: from };
  if (!area) {
    const agents = routes.cloudAgents(workspaceId);
    return { crumbs: [{ label: 'Agenten', to: agents }], agents };
  }
  const agents = routes.cloudAreaAgents(workspaceId, area.id);
  return {
    crumbs: [...areaTrail(workspaceId, areas, area), { label: 'Agenten', to: agents }],
    agents,
    barRow: routes.cloudArea(workspaceId, area.id),
  };
}

/** The areas an area lies under, outermost first. */
function areasAbove(areas: readonly CloudArea[], area: CloudArea): CloudArea[] {
  const above: CloudArea[] = [];
  for (
    let at = areas.find((each) => each.id === area.parentId);
    at && above.length < CLOUD_AREA_LIST_DEPTH;
    at = areas.find((each) => each.id === at?.parentId)
  ) {
    above.unshift(at);
  }
  return above;
}

/** Whether everyone in the workspace sees it: open to it, or „wie darüber“ under one that is. */
export function openToWorkspace(
  areas: readonly Pick<CloudArea, 'id' | 'parentId' | 'visibility'>[],
  area: Pick<CloudArea, 'id' | 'parentId' | 'visibility'>,
): boolean {
  for (let at: typeof area | undefined = area, depth = 0; at && depth < 10; depth += 1) {
    if (at.visibility !== 'parent') return at.visibility === 'workspace';
    // An area above one does not see is not open to all.
    at = areas.find((each) => each.id === at?.parentId);
  }
  return false;
}

/**
 * Who sees an area, by id – `null`: everyone in the workspace. Its people, „wie darüber“ also
 * those of the areas above; the admins always.
 */
export function areaPeople(
  areas: readonly CloudArea[],
  area: CloudArea,
): ((person: { id: string; role: string }) => boolean) | null {
  if (openToWorkspace(areas, area)) return null;
  const ids = new Set<string>();
  for (let at: CloudArea | undefined = area, depth = 0; at && depth < 10; depth += 1) {
    for (const member of at.members) ids.add(member.id);
    if (at.visibility !== 'parent') break;
    at = areas.find((each) => each.id === at?.parentId);
  }
  // In one's own area and under it, admins only as anyone.
  return (person) => ids.has(person.id) || (!area.inOwn && person.role === 'admin');
}

/**
 * Where things of an area lie by its id: its own – one's own area („Mein Bereich“) none, its
 * things are one's own (no area).
 */
export const placeIdOf = (area: Pick<CloudArea, 'id' | 'personal'> | null | undefined) =>
  area && !area.personal ? area.id : null;

/** What one's own area – and so one's own files – is called: its name, renamed or not. */
export const ownAreaName = (home: { ownArea: CloudArea | null } | undefined): string =>
  home?.ownArea?.name ?? OWN_AREA_NAME;

/** The areas as one sees them, one's own („Mein Bereich“) among them. */
export const withOwnArea = (
  home: { areas: CloudArea[]; ownArea: CloudArea | null } | undefined,
): CloudArea[] | undefined => home && (home.ownArea ? [home.ownArea, ...home.areas] : home.areas);

/** The areas standing right under one. */
export function areasUnder(areas: readonly CloudArea[], area: CloudArea): CloudArea[] {
  return areas.filter((each) => each.parentId === area.id);
}

/**
 * The workspace's own area: there from the start, named and open as the workspace is, never
 * deleted, without people or agents of its own.
 */
export const isWorkspaceOwn = (area: Pick<CloudArea, 'root'>) => area.root;

/** Whether an area may still get one under it. */
export const canHaveAreasUnder = (areas: readonly CloudArea[], area: CloudArea) =>
  // Under the workspace's own, anyone who edits there; else whoever manages it.
  (area.root ? cloudAccessAtLeast(area.access, 'edit') : area.access === 'manage') &&
  areasAbove(areas, area).length + 1 < CLOUD_AREA_MAX_DEPTH;

/** Wide enough for „Gemeinschaft“'s column beside the page; narrower, it is the list alone. */
export const COMMUNITY_QUERY = '(min-width: 1024px)';

/**
 * An area's picture: its own, else the one of the area it lies under – an Unterbereich takes its
 * area's by default (the user, 2026-12-21), and follows it while it has none of its own. `null`:
 * none up the line, the pencil (`DEFAULT_COVER`).
 */
export function areaCover(
  area: Pick<CloudArea, 'cover' | 'parentId'>,
  areas: readonly Pick<CloudArea, 'id' | 'cover' | 'parentId'>[],
): CloudArea['cover'] {
  const seen = new Set<string>();
  let at: Pick<CloudArea, 'cover' | 'parentId'> | undefined = area;
  while (at) {
    if (at.cover) return at.cover;
    const parentId: string | null = at.parentId;
    if (!parentId || seen.has(parentId)) return null;
    seen.add(parentId);
    at = areas.find((each) => each.id === parentId);
  }
  return null;
}
