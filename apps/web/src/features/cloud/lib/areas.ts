import {
  CLOUD_AREA_LIST_DEPTH,
  CLOUD_AREA_MAX_DEPTH,
  cloudAccessAtLeast,
  searchFold,
  type CloudArea,
} from '@slider/shared';
import { routes } from '@/lib/routes';
import { t } from '@/lib/i18n';

/** The areas as lists show them: each followed by those under it, with how deep it lies. */
function areaTree<A extends Pick<CloudArea, 'id' | 'parentId'>>(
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
 * The areas as the column lists them: one's own first, however they are sorted (the user,
 * 2026-12-25), then the workspace's own, then the others, each followed by those under it.
 */
export function listedAreaRows<A extends Pick<CloudArea, 'id' | 'parentId' | 'root' | 'personal'>>(
  areas: readonly A[],
): { area: A; depth: number }[] {
  const rank = (area: A) => (area.personal ? 0 : area.root ? 1 : 2);
  return areaTree([...areas].sort((a, b) => rank(a) - rank(b)));
}
export const listedAreas = <A extends Pick<CloudArea, 'id' | 'parentId' | 'root' | 'personal'>>(
  areas: readonly A[],
): A[] => listedAreaRows(areas).map(({ area }) => area);

/** „Bereiche“'s two lists, the tabs over them: the areas, and those put away (the user, 2026-12-26). */
export type AreaTab = 'areas' | 'archive';
export const areaTabOf = (area: Pick<CloudArea, 'archived'>): AreaTab =>
  area.archived ? 'archive' : 'areas';

/** Some of the areas, each with those it lies under. */
export function withAreasAbove(
  areas: readonly CloudArea[],
  wanted: (area: CloudArea) => boolean,
): CloudArea[] {
  const ids = new Set(
    areas
      .filter(wanted)
      .flatMap((area) => [area, ...areasAbove(areas, area)])
      .map((area) => area.id),
  );
  return areas.filter((area) => ids.has(area.id));
}

/** The areas whose name has these words (`searchFold`), each with those it lies under. */
export const foundAreas = (areas: readonly CloudArea[], fold: string): CloudArea[] =>
  withAreasAbove(areas, (area) => searchFold(area.name).includes(fold));

/** An area's views, the tabs under its name (`AreaTabs`): what each is called and where it is. */
export const AREA_VIEWS = {
  home: { label: t('Seite'), to: routes.cloudAreaPage },
  chat: { label: t('Team'), to: routes.cloudAreaChat },
  files: { label: t('Dateien'), to: routes.cloudArea },
  notes: { label: t('Notizen'), to: routes.cloudAreaNotes },
  todos: { label: t('Aufgaben'), to: routes.cloudAreaTodos },
  agents: { label: t('Agenten'), to: routes.cloudAreaAgents },
} as const;
export type AreaView = keyof typeof AREA_VIEWS;

/**
 * The way to an area's tab, as crumbs: the areas it lies under, the area itself, then the tab –
 * every area at the top stands on its own, the workspace's own too (the user, 2026-12-21). Each a
 * link, the areas to the same tab of theirs: going back one lands on the tab one came from (the
 * user, 2026-12-25). Files dragged onto one go into that area, where one may put them there.
 */
export function areaTrail(
  workspaceId: string,
  areas: readonly CloudArea[],
  area: CloudArea,
  view: AreaView,
): { label: string; to: string; into?: { areaId: string; name: string } }[] {
  const chain = [...areasAbove(areas, area), area].map((each) => ({
    label: each.name,
    // One's own has no agents: where it opens.
    to:
      each.personal && view === 'agents'
        ? routes.cloudAreaStart(workspaceId, each.id)
        : AREA_VIEWS[view].to(workspaceId, each.id),
    ...(cloudAccessAtLeast(each.access, 'edit')
      ? { into: { areaId: each.id, name: each.name } }
      : {}),
  }));
  return [...chain, { ...chain.at(-1)!, label: AREA_VIEWS[view].label }];
}

/** The same on the tab itself: it stands last, no link. */
export const areaTabTrail = (
  ...given: Parameters<typeof areaTrail>
): { label: string; to?: string; into?: { areaId: string; name: string } }[] => [
  ...areaTrail(...given).slice(0, -1),
  { label: AREA_VIEWS[given[3]].label },
];

/** Where an area opens as a folder in „Dateien“ – the files in no area lie at its top. */
export const areaInFiles = (area: CloudArea) =>
  area.top
    ? routes.cloudFiles(area.workspaceId)
    : area.personal
      ? routes.cloudOwn(area.workspaceId)
      : routes.cloudFilesArea(area.workspaceId, area.id);

/**
 * The way to a place in „Dateien“, as crumbs: „Dateien“ itself, then the areas as its folders down
 * to `area` – `null` or the files in no area (`top`): its top alone. Not called as the workspace:
 * its own area is, and the path read „Firma › Firma“ (the user, 2026-12-25).
 */
export function filesTrail(
  workspaceId: string,
  home: { areas: CloudArea[]; ownArea: CloudArea | null; top: CloudArea | null } | undefined,
  area: CloudArea | null,
): { label: string; to: string; into?: { areaId?: string; name: string } }[] {
  const areas = withOwnArea(home) ?? [];
  const below = area && !area.top ? [...areasAbove(areas, area), area] : [];
  const top = intoTop(home);
  return [
    { label: FILES_NAME, to: routes.cloudFiles(workspaceId), ...(top && { into: top }) },
    ...below.map((each) => {
      const into = intoArea(each);
      return { label: each.name, to: areaInFiles(each), ...(into && { into }) };
    }),
  ];
}

/** The areas an area lies under, outermost first. */
export function areasAbove(areas: readonly CloudArea[], area: CloudArea): CloudArea[] {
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
  home?.ownArea?.name ?? t('Mein Bereich');

/** The areas as one sees them, one's own („Mein Bereich“) among them. */
export const withOwnArea = (
  home: { areas: CloudArea[]; ownArea: CloudArea | null } | undefined,
): CloudArea[] | undefined => home && (home.ownArea ? [home.ownArea, ...home.areas] : home.areas);

/**
 * The areas as the list of areas shows them: with the private ones an admin knows of without being
 * in them (`CloudHome.closedAreas`) – listed there alone, for nothing in them can be opened or picked.
 */
export const withClosedAreas = (
  home: { areas: CloudArea[]; closedAreas?: CloudArea[]; ownArea: CloudArea | null } | undefined,
): CloudArea[] | undefined => {
  const seen = withOwnArea(home);
  return seen && home?.closedAreas?.length ? [...seen, ...home.closedAreas] : seen;
};

/**
 * Whether anyone is in a private area an admin only knows of – by the area above, or in one under it
 * that opens with it: then they do not name themself for it (the user, 2026-12-31).
 */
export function hasPeople(closed: readonly CloudArea[], area: CloudArea): boolean {
  for (
    let at: CloudArea | undefined = area, depth = 0;
    at && depth < CLOUD_AREA_LIST_DEPTH;
    depth += 1
  ) {
    if (at.members.length > 0) return true;
    const above: string | null = at.visibility === 'parent' ? at.parentId : null;
    at = closed.find((each) => each.id === above);
  }
  return closed.some(
    (each) => each.parentId === area.id && each.visibility === 'parent' && each.members.length > 0,
  );
}

/** An area as a place files go to; `null`: one may only look there. One's own by no id. */
export const intoArea = (area: CloudArea): { areaId?: string; name: string } | null =>
  cloudAccessAtLeast(area.access, 'edit')
    ? { ...(area.personal ? {} : { areaId: area.id }), name: area.name }
    : null;

/** What the top of „Dateien“ is called, as the side bar's row. */
export const FILES_NAME = t('Dateien');

/** The top of „Dateien“ as a place files go to: in no area. */
export const intoTop = (home: { top: CloudArea | null } | undefined) => {
  const into = home?.top && intoArea(home.top);
  return into ? { ...into, name: FILES_NAME } : null;
};

/**
 * The areas standing right under one – its folders among the files. At the top of „Dateien“
 * (`top`) those under none, the workspace's own and one's own too: an Unterbereich lies in its
 * area's folder alone, as in any file system (the user, 2026-12-24).
 */
export function areasUnder(areas: readonly CloudArea[], area: CloudArea): CloudArea[] {
  return areas.filter(
    // One in „Archiv“ only in the folder of one that is there too.
    (each) => each.parentId === (area.top ? null : area.id) && (!each.archived || area.archived),
  );
}

/** Keys of areas among the files (`AreaFolder`), picked or with their „Info“ open: no file has such an id. */
export const AREA_KEY = 'area:';
export const areaKey = (area: Pick<CloudArea, 'id'>) => `${AREA_KEY}${area.id}`;

/**
 * An area as the folder it is among the files: what is in the areas under it is in it too, as in
 * any folder – its files counted, their size, its newest change.
 */
export function areaAsFolder(areas: readonly CloudArea[], area: CloudArea): CloudArea {
  return areasUnder(areas, area).reduce((sum, each) => {
    const under = areaAsFolder(areas, each);
    return {
      ...sum,
      fileCount: sum.fileCount + under.fileCount,
      sizeBytes: sum.sizeBytes + under.sizeBytes,
      activeAt: (under.activeAt ?? '') > (sum.activeAt ?? '') ? under.activeAt : sum.activeAt,
    };
  }, area);
}

/**
 * The workspace's own area: there from the start, named and open as the workspace is, never
 * deleted, without people or agents of its own.
 */
export const isWorkspaceOwn = (area: Pick<CloudArea, 'root'>) => area.root;

/** Whether an area may still get one under it. */
export const canHaveAreasUnder = (areas: readonly CloudArea[], area: CloudArea) =>
  !area.archived &&
  // Under the workspace's own, anyone who edits there; else whoever manages it.
  (area.root ? cloudAccessAtLeast(area.access, 'edit') : area.access === 'manage') &&
  areasAbove(areas, area).length + 1 < CLOUD_AREA_MAX_DEPTH;

/** Wide enough for „Bereiche“'s and „Team“'s column beside the page; narrower, it is the list alone. */
export const COMMUNITY_QUERY = '(min-width: 1024px)';

/**
 * An area's picture: its own, else the one of the area it lies under – an Unterbereich takes its
 * area's by default (the user, 2026-12-21), and follows it while it has none of its own. `null`:
 * none up the line, the default (`DEFAULT_COVER`).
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

/**
 * A note's address on the way through „Bereiche“: in its area's tab „Notizen“, one's own in „Mein
 * Bereich“'s. In no area (`top`), which has no page there: among all.
 */
export function noteInAreas(
  workspaceId: string,
  home: { areas: CloudArea[]; ownArea: CloudArea | null } | undefined,
  note: { id: string; areaId: string | null },
) {
  const area = withOwnArea(home)?.find((each) =>
    note.areaId === null ? each.personal : each.id === note.areaId,
  );
  return area
    ? routes.cloudAreaNotes(workspaceId, area.id, note.id)
    : routes.cloudNote(workspaceId, note.id);
}

/** The area a note lies in, the files in no area (`top`) too – none: one's own „Notizen“. */
export const areaOfNote = (
  home: { areas: CloudArea[]; top: CloudArea | null } | undefined,
  areaId: string | null,
) => [...(home?.areas ?? []), home?.top].find((each) => each?.id === areaId);
