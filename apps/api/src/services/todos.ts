import { and, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import {
  declinedTo,
  DEFAULT_PROJECT_NAME,
  followsParent,
  isOpenTodo,
  LEGACY_DEFAULT_PROJECT_NAME,
  MAX_TODO_LEVELS,
  saysSame,
  staysWithOthers,
  TAKEN_IN,
  TODO_STATUSES,
  waitsFor,
  type CloudNode,
  type MilestoneChange,
  type MilestoneInput,
  type ProjectChange,
  type ProjectInput,
  type Todo,
  type TodoChange,
  type TodoInput,
  type TodoActivity,
  type TodoEventField,
  type TodoMilestone,
  type TodoProject,
  type TodoSource,
  type TodoStatus,
  type Viewer,
} from '@slider/shared';
import {
  cloudAgents,
  mailAccounts,
  mailThreads,
  todoComments,
  todoDependencies,
  todoEvents,
  todoMilestones,
  todoProjects,
  todos,
  type TodoMilestoneRow,
  type TodoProjectRow,
  type TodoRow,
} from '../db/schema';
import { advisoryXactLock, type Executor } from '../db/client';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, forbidden, isUniqueViolation, notFound } from '../http/errors';
import { accessTo, areaNotFound, authorsOf, cloudContext, type CloudCtx } from './cloud/context';
import { claimAttachments, deleteAttachments } from './attachments';
import { plainLinksAfter } from './plain-links';
import { placeAgents } from './agent-place';
import { agentFor, createIdleCloudAgent, seesAgent } from './cloud-agents';
import { makeProjectPage, projectPages, renameProjectPage, trashProjectPage } from './project-page';
import { areaAudience, chatLive, pushIcon } from './chat';
import { notifyAboutOf } from './notify-about';
import { pushTo } from './web-push';
import { stillMembers } from './workspaces/roles';

/*
 * To-dos (`@slider/shared` todos): one's own – no area, the owner's alone – or an area's, seen by
 * whoever sees the area and changed by whoever may edit there (an area one only views: read). In
 * an area they stand in its „Standard“ (`projectId` null) or in one of its projects; a place is
 * area and project, milestones are a place's.
 * One can be given to an agent (`cloud-agents.ts`); what agents wrote on them before keeps their
 * name. Every change tells those who see it (`chatLive`, `todos`): their lists refetch.
 */

/** As many as one list holds – a project plan's worth, not a database (to-dos: of the finished ones). */
const MAX_LISTED = 2000;

/**
 * Who does it beyond the person: `viewer` – the person themselves, or an app as them; only so may
 * it be given to an agent (`NO_SENDING`).
 */
interface By {
  viewer?: Viewer;
  /** An AI as the person (an app over MCP): its addresses stay plain links. */
  ai?: boolean;
  /**
   * Made out of what another wrote (`message-todo.ts`): that one is its author, it waits in the
   * „Eingang“ of the person who made it. What they may is still what is checked.
   */
  from?: { userId: string | null; agentId: string | null; source: TodoSource | null };
}
const NO_SENDING = 'Ein Agent teilt keine Aufgabe einem anderen Agenten zu.';

const todoNotFound = () => notFound('Diese Aufgabe gibt es nicht (mehr).');
export const viewOnly = () => forbidden('In diesem Bereich darfst du nur ansehen.');

async function toTodos(deps: AppDeps, ctx: CloudCtx, rows: TodoRow[]): Promise<Todo[]> {
  const people = await authorsOf(
    deps.db,
    rows.flatMap((row) => [...row.assigneeIds, row.createdBy]),
  );
  const agents = await namedAgents(
    deps,
    ctx,
    rows.flatMap((row) => [row.createdByAgent, row.assigneeAgentId]),
  );
  const milestoneIds = [...new Set(rows.map((row) => row.milestoneId).filter(Boolean))] as string[];
  const milestones = milestoneIds.length
    ? await deps.db
        .select({ id: todoMilestones.id, name: todoMilestones.name, dueOn: todoMilestones.dueOn })
        .from(todoMilestones)
        .where(inArray(todoMilestones.id, milestoneIds))
    : [];
  const projectIds = [...new Set(rows.map((row) => row.projectId).filter(Boolean))] as string[];
  const projects = projectIds.length
    ? await deps.db
        .select({ id: todoProjects.id, name: todoProjects.name })
        .from(todoProjects)
        .where(inArray(todoProjects.id, projectIds))
    : [];
  // What each waits on – of its own place (moved, its links went), so seen by whoever sees it.
  const waits = rows.length
    ? await deps.db
        .select({ todoId: todoDependencies.todoId, blockedById: todoDependencies.blockedById })
        .from(todoDependencies)
        .where(
          inArray(
            todoDependencies.todoId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(todoDependencies.createdAt)
    : [];
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    areaId: row.areaId,
    project: projects.find((one) => one.id === row.projectId) ?? null,
    number: row.number,
    title: row.title,
    description: row.description,
    plainLinks: row.plainLinks,
    attachments: row.attachments,
    status: row.status,
    priority: row.priority,
    assignees: row.assigneeIds.flatMap((id) => people.get(id) ?? []),
    assigneeAgent: agents.find((one) => one.id === row.assigneeAgentId) ?? null,
    startOn: row.startOn,
    dueOn: row.dueOn,
    milestone: milestones.find((one) => one.id === row.milestoneId) ?? null,
    position: row.position,
    blockedBy: waits.filter((one) => one.todoId === row.id).map((one) => one.blockedById),
    source: row.source,
    createdBy: (row.createdBy && people.get(row.createdBy)) || null,
    agent: agents.find((one) => one.id === row.createdByAgent) ?? null,
    canEdit: accessTo(ctx, row) === 'edit',
    parentId: row.parentId,
    triage: row.triage,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Agents by id with the names the caller may read. */
async function namedAgents(
  deps: AppDeps,
  ctx: CloudCtx,
  ids: readonly (string | null)[],
): Promise<{ id: string; title: string }[]> {
  const agentIds = [...new Set(ids.filter(Boolean))] as string[];
  const found = agentIds.length
    ? await deps.db.select().from(cloudAgents).where(inArray(cloudAgents.id, agentIds))
    : [];
  // A private agent's title comes from its private order: only who sees the agent reads it; the
  // others read that an agent does it.
  return (await placeAgents(deps.db, found)).map((one) => ({
    id: one.id,
    title: (seesAgent(ctx, ctx.userId, one) && one.title) || 'Agent',
  }));
}

/** Of a table's rows those of one area (`areaId`), or one's own and those of every area one sees. */
function seenIn(
  ctx: CloudCtx,
  table: typeof todos | typeof todoMilestones | typeof todoProjects,
  areaId: string | undefined,
) {
  const here = eq(table.workspaceId, ctx.workspaceId);
  if (areaId) {
    if (!ctx.areas.get(areaId)?.access) throw areaNotFound();
    return and(here, eq(table.areaId, areaId));
  }
  const seen = [...ctx.areas.entries()].filter(([, one]) => one.access).map(([id]) => id);
  const own = and(isNull(table.areaId), eq(table.ownerId, ctx.userId));
  return and(here, seen.length ? or(own, inArray(table.areaId, seen)) : own);
}

/**
 * The caller's to-dos: one area's (`areaId`), or – the side bar's overview – their own and those
 * of every area they see. Open ones first by priority (none last) and due date, then the latest.
 * Every open one, however many are finished: only those are cut, the longest untouched first.
 */
export async function listTodos(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  options: { areaId?: string } = {},
): Promise<Todo[]> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const here = seenIn(ctx, todos, options.areaId);
  const openOnes = TODO_STATUSES.filter(isOpenTodo);
  const [open, finished] = await Promise.all([
    deps.db
      .select()
      .from(todos)
      .where(and(here, inArray(todos.status, openOnes))),
    deps.db
      .select()
      .from(todos)
      .where(and(here, notInArray(todos.status, openOnes)))
      .orderBy(sql`${todos.updatedAt} desc`)
      .limit(MAX_LISTED),
  ]);
  return sortTodos(await toTodos(deps, ctx, [...open, ...finished]));
}

const STATUS_ORDER: Record<TodoStatus, number> = {
  in_progress: 0,
  todo: 1,
  backlog: 2,
  done: 3,
  canceled: 4,
};

/** Linear's order: status, priority (urgent first, none last), due date, the newest. */
function sortTodos(list: Todo[]): Todo[] {
  const rank = (priority: number) => (priority === 0 ? 5 : priority);
  return [...list].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      rank(a.priority) - rank(b.priority) ||
      (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

/** What a refusal comes to (`answer`); any other failure – the database's – goes on. */
const refusedAs =
  <T>(answer: () => T) =>
  (error: unknown): T => {
    if (error instanceof ApiError) return answer();
    throw error;
  };

/** A row found, with what the caller may do with it – `missing` unless they see it. */
async function reached<Row extends Pick<TodoRow, 'workspaceId' | 'areaId' | 'ownerId'>>(
  deps: AppDeps,
  userId: string,
  row: Row | undefined,
  missing: () => ApiError,
) {
  if (!row) throw missing();
  const ctx = await cloudContext(deps.db, row.workspaceId, userId).catch(
    refusedAs((): never => {
      throw missing();
    }),
  );
  const access = accessTo(ctx, row);
  if (!access) throw missing();
  return { row, ctx, access };
}

async function loadTodo(deps: AppDeps, userId: string, todoId: string) {
  const [row] = await deps.db.select().from(todos).where(eq(todos.id, todoId));
  return reached(deps, userId, row, todoNotFound);
}

export async function getTodo(deps: AppDeps, userId: string, todoId: string): Promise<Todo> {
  const { row, ctx } = await loadTodo(deps, userId, todoId);
  const [todo] = await toTodos(deps, ctx, [row]);
  return todo!;
}

/** Where it may go: one's own, or an area one may edit in. */
function placeOf(ctx: CloudCtx, areaId: string | null | undefined) {
  // One's own area: one's own to-dos.
  if (!areaId || ctx.areas.get(areaId)?.row.personal) return { areaId: null, ownerId: ctx.userId };
  const area = ctx.areas.get(areaId);
  const access = area?.access;
  if (!access || area?.row.top) throw areaNotFound();
  if (access === 'view') throw viewOnly();
  return { areaId, ownerId: null };
}

/**
 * Where it may go, with its project: one's own or an area one may edit in – its „Standard“
 * (`projectId` null) or one of its projects. `stays`: the area is the one it is
 * in already (only its project changes) – checked as when it came there.
 */
async function placeIn(
  deps: AppDeps,
  ctx: CloudCtx,
  areaId: string | null | undefined,
  projectId: string | null | undefined,
  stays = false,
) {
  const place =
    stays && areaId && !ctx.areas.get(areaId)?.row.personal
      ? { areaId, ownerId: null }
      : placeOf(ctx, areaId);
  if (!projectId) return { ...place, projectId: null };
  await projectHere(deps, ctx, place.areaId, projectId);
  return { ...place, projectId };
}

/** Who may do it: on one's own, only oneself; in an area, those of the workspace who see it. */
async function checkAssignees(
  deps: AppDeps,
  ctx: CloudCtx,
  areaId: string | null,
  ids: readonly string[],
) {
  if (ids.length === 0) return;
  if (!areaId) {
    if (ids.some((id) => id !== ctx.userId))
      throw badRequest('Eigene Aufgaben kannst du nur dir selbst zuweisen.');
    return;
  }
  const members = await stillMembers(deps.db, ctx.workspaceId, [...ids]);
  if (ids.some((id) => !members.has(id)))
    throw badRequest('Diese Person ist nicht in diesem Workspace.');
  const seeing = await areaAudience(deps.db, ctx.workspaceId, areaId);
  if (ids.some((id) => !seeing.has(id)))
    throw badRequest('Diese Person sieht diesen Bereich nicht.');
}

/**
 * Who came and who went, as its history tells it: one for another in one line, else each of them
 * on their own.
 */
function assigneeSteps(
  before: readonly string[],
  after: readonly string[],
): [from: string | null, to: string | null][] {
  const gone = before.filter((id) => !after.includes(id));
  const came = after.filter((id) => !before.includes(id));
  if (gone.length === 1 && came.length === 1) return [[gone[0]!, came[0]!]];
  return [
    ...gone.map((id): [string, null] => [id, null]),
    ...came.map((id): [null, string] => [null, id]),
  ];
}

async function tellTodos(deps: AppDeps, row: Pick<TodoRow, 'workspaceId' | 'areaId' | 'ownerId'>) {
  if (!chatLive.open(row.workspaceId)) return;
  const audience = row.areaId
    ? await areaAudience(deps.db, row.workspaceId, row.areaId)
    : new Set(row.ownerId ? [row.ownerId] : []);
  chatLive.publish(row.workspaceId, audience, { type: 'todos' });
}

/** Whose „Eingang“ it waits in by itself: no one's for a sub-task, that waits with its to-do. */
const waitersOf = (
  row: Pick<TodoRow, 'triage' | 'parentId' | 'assigneeIds' | 'ownerId'>,
): readonly string[] => {
  if (!row.triage || row.parentId) return [];
  if (row.assigneeIds.length > 0) return row.assigneeIds;
  return row.ownerId ? [row.ownerId] : [];
};

/**
 * Web Push to those whose „Eingang“ it newly waits in (`before`: as it was) – not for what one
 * put there oneself, but for what an AI did as one (the user, 2026-12-27). An area's without
 * anyone named waits for all who see it: nobody is rung; nor who does not want to be, or no longer
 * sees its place. Told with a tab open too: no page does.
 * In the background: the to-do is kept, whatever becomes of it.
 */
function pushWaiting(
  deps: AppDeps,
  userId: string,
  row: TodoRow,
  { before, by, back = false }: { before?: TodoRow; by?: By; back?: boolean } = {},
) {
  const already = before ? waitersOf(before) : [];
  const waiters = waitersOf(row).filter(
    (id) => !already.includes(id) && (id !== userId || !!by?.ai),
  );
  if (waiters.length === 0) return;
  void (async () => {
    const about = await notifyAboutOf(deps.db, waiters);
    const told: string[] = [];
    for (const id of waiters) {
      if (!about(id).todos) continue;
      const sees = await cloudContext(deps.db, row.workspaceId, id).then(
        (theirs) => !!accessTo(theirs, row),
        refusedAs(() => false),
      );
      if (sees) told.push(id);
    }
    if (told.length === 0) return;
    const author = (await authorsOf(deps.db, [userId])).get(userId) ?? null;
    const who = author?.name ?? 'Jemand';
    for (const waiter of told)
      pushTo(
        deps,
        row.workspaceId,
        [waiter],
        {
          title:
            waiter === userId
              ? 'Neue Aufgabe im Eingang'
              : `${who} gibt dir eine Aufgabe${back ? ' zurück' : ''}`,
          body: row.title,
          tag: `todo:${row.id}`,
          url: `/w/${row.workspaceId}/dateien/aufgaben?aufgabe=${encodeURIComponent(row.id)}`,
        },
        waiter === userId ? undefined : () => pushIcon(deps, { author }),
      );
  })().catch((error: unknown) => deps.log.warn(`Web Push for a to-do: ${String(error)}`));
}

/** What stands under what in a workspace changes one at a time. */
const treeKey = (workspaceId: string) => `todo-tree:${workspaceId}`;

export async function createTodo(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  /** `id`: the app's own – sent again, the answer to the first lost, the one there is answered. */
  { id, ...input }: TodoInput & { id?: string | undefined },
  by: By = {},
): Promise<Todo> {
  if (input.assigneeAgentId && !by.viewer) throw badRequest(NO_SENDING);
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const there = async () => {
    if (!id) return null;
    const [row] = await deps.db.select().from(todos).where(eq(todos.id, id));
    if (!row) return null;
    if (![row.createdBy, row.ownerId].includes(userId) || row.workspaceId !== workspaceId)
      throw todoNotFound();
    return getTodo(deps, userId, id);
  };
  const known = await there();
  if (known) return known;
  const parent = input.parentId
    ? await checkParent(deps.db, null, placeOf(ctx, input.areaId), input.parentId)
    : undefined;
  // A sub-task has what its to-do has, unless said otherwise (`null` too).
  const place = await placeIn(
    deps,
    ctx,
    input.areaId,
    input.projectId === undefined ? parent?.projectId : input.projectId,
  );
  const assigneeIds = input.assigneeIds && [...new Set(input.assigneeIds)];
  await checkAssignees(deps, ctx, place.areaId, assigneeIds ?? []);
  if (input.assigneeAgentId) await givable(deps, ctx, place.areaId, input.assigneeAgentId);
  if (input.milestoneId) await milestoneHere(deps, ctx.workspaceId, place, input.milestoneId);
  const above = parent && {
    ...parent,
    milestoneId: place.projectId === parent.projectId ? parent.milestoneId : null,
  };
  const asked = <K extends 'priority' | 'startOn' | 'dueOn' | 'milestoneId'>(field: K) =>
    input[field] === undefined ? above?.[field] : input[field];
  // From a mail: one of the writer's own – nobody names another's thread as its source.
  if (input.source) {
    const [own] = await deps.db
      .select({ id: mailThreads.id })
      .from(mailThreads)
      .innerJoin(mailAccounts, eq(mailAccounts.id, mailThreads.accountId))
      .where(and(eq(mailThreads.id, input.source.threadId), eq(mailAccounts.userId, userId)));
    if (!own) throw badRequest('Diese Mail gibt es nicht.');
  }
  const status = input.status ?? 'todo';
  const now = deps.clock.now();
  for (let attempt = 0; ; attempt++) {
    try {
      // Its files taken with it, in one go: refused, neither the to-do nor a file is left taken.
      const row = await deps.db.transaction(async (tx) => {
        // Its to-do moved meanwhile, it may stand too deep or elsewhere: asked again, one at a time.
        if (input.parentId) {
          await advisoryXactLock(tx, treeKey(workspaceId));
          await checkParent(tx, null, place, input.parentId);
        }
        const files = input.attachments?.length
          ? await claimAttachments(tx, now, userId, workspaceId, input.attachments)
          : [];
        const [made] = await tx
          .insert(todos)
          .values({
            id: id ?? crypto.randomUUID(),
            workspaceId,
            ...place,
            number: sql`(select coalesce(max(${todos.number}), 0) + 1 from ${todos} where ${todos.workspaceId} = ${workspaceId})`,
            position: lastPosition(workspaceId),
            title: input.title.trim(),
            description: input.description ?? '',
            ...plainLinksAfter(input.description, !!by.ai),
            status,
            priority: asked('priority') ?? 0,
            assigneeIds: assigneeIds ?? above?.assigneeIds ?? [],
            assigneeAgentId: input.assigneeAgentId ?? null,
            startOn: asked('startOn') ?? null,
            dueOn: asked('dueOn') ?? null,
            milestoneId: asked('milestoneId') ?? null,
            source: by.from ? by.from.source : (input.source ?? null),
            attachments: files,
            createdBy: by.from ? by.from.userId : userId,
            createdByAgent: by.from?.agentId ?? null,
            parentId: input.parentId ?? null,
            // Someone made it for others, not doing it with them: it waits to be taken in. A
            // sub-task goes with its to-do: taken in with it, or waiting with it.
            triage: parent
              ? parent.triage
              : !!by.from || (!!assigneeIds?.length && !assigneeIds.includes(userId)),
            completedAt: isOpenTodo(status) ? null : now,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        return made!;
      });
      await tellTodos(deps, row);
      pushWaiting(deps, userId, row, { by });
      const [todo] = await toTodos(deps, ctx, [row]);
      return todo!;
    } catch (error) {
      // Two at once took the same number: the next one – or it is this one, sent twice at once.
      const meanwhile = isUniqueViolation(error) ? await there() : null;
      if (meanwhile) return meanwhile;
      if (!isUniqueViolation(error) || attempt >= 4) throw error;
    }
  }
}

/** What one becoming a sub-task does not say itself: its new to-do's (`followsParent`). */
async function leftToParent(
  deps: AppDeps,
  row: TodoRow,
  asked: TodoChange,
  parentId: string,
): Promise<TodoChange> {
  const [parent] = await deps.db.select().from(todos).where(eq(todos.id, parentId));
  if (!parent) return {};
  // Moved with it, its old place's project and milestone are none of the new one's.
  const moved = asked.areaId !== undefined && asked.areaId !== row.areaId;
  const left = <K extends 'priority' | 'assigneeIds' | 'startOn' | 'dueOn'>(field: K) =>
    asked[field] === undefined && followsParent(row[field], null) ? { [field]: parent[field] } : {};
  const projectId =
    asked.projectId !== undefined ? asked.projectId : (!moved && row.projectId) || parent.projectId;
  return {
    ...left('priority'),
    ...left('assigneeIds'),
    ...left('startOn'),
    ...left('dueOn'),
    projectId,
    ...(asked.milestoneId === undefined &&
      (moved || !row.milestoneId) &&
      projectId === parent.projectId && { milestoneId: parent.milestoneId }),
  };
}

/** What a to-do's change leaves of a sub-task as it was, and what goes along. */
type Followed = Partial<
  Pick<
    TodoRow,
    | 'areaId'
    | 'ownerId'
    | 'projectId'
    | 'milestoneId'
    | 'assigneeIds'
    | 'assigneeAgentId'
    | 'priority'
    | 'startOn'
    | 'dueOn'
  >
>;

/**
 * What of a to-do's change (`was` → `now`) goes on to a sub-task: each field it leaves to its
 * to-do (`followsParent`); its place always – a sub-task stands where its to-do does.
 */
function followed(child: TodoRow, was: TodoRow, now: Required<Followed>): Followed {
  const set: Followed = {};
  const take = <K extends keyof Followed & keyof TodoRow>(field: K) => {
    if (!saysSame(now[field], was[field]) && followsParent(child[field], was[field]))
      (set as Pick<Required<Followed>, K>)[field] = now[field];
  };
  take('assigneeIds');
  take('priority');
  take('startOn');
  take('dueOn');
  if (now.areaId !== was.areaId) {
    set.areaId = now.areaId;
    set.ownerId = now.ownerId;
    set.projectId = now.projectId;
  } else take('projectId');
  // A milestone is its project's: in another one it has its to-do's.
  if (set.areaId !== undefined || set.projectId !== undefined) set.milestoneId = now.milestoneId;
  else if (child.projectId === now.projectId) take('milestoneId');
  return set;
}

export async function updateTodo(
  deps: AppDeps,
  userId: string,
  todoId: string,
  asked: TodoChange,
  by: By = {},
): Promise<Todo> {
  const { row, ctx, access } = await loadTodo(deps, userId, todoId);
  if (access !== 'edit') throw viewOnly();
  const change: TodoChange =
    asked.parentId && asked.parentId !== row.parentId
      ? { ...asked, ...(await leftToParent(deps, row, asked, asked.parentId)) }
      : asked;
  const moved = change.areaId !== undefined && change.areaId !== row.areaId;
  const may = (check: Promise<unknown>) =>
    check.then(
      () => true,
      refusedAs(() => false),
    );
  // Moved to another area, it leaves its project (unless one of the new area's is named).
  const projectId =
    change.projectId !== undefined ? change.projectId : moved ? null : row.projectId;
  const place =
    moved || projectId !== row.projectId
      ? await placeIn(deps, ctx, moved ? change.areaId : row.areaId, projectId, !moved)
      : { areaId: row.areaId, ownerId: row.ownerId, projectId: row.projectId };
  const replaced = moved || place.projectId !== row.projectId;
  /** Of those doing it, who sees it where it goes. */
  const seeing = async (ids: readonly string[]) => {
    const each = await Promise.all(
      ids.map((id) => may(checkAssignees(deps, ctx, place.areaId, [id]))),
    );
    return ids.filter((_, at) => each[at]);
  };
  let assigneeIds = change.assigneeIds ? [...new Set(change.assigneeIds)] : row.assigneeIds;
  // Moved where one doing it does not see it: they do it no longer.
  if (moved && change.assigneeIds === undefined) assigneeIds = await seeing(assigneeIds);
  else if (asked.assigneeIds !== undefined)
    // Those on it already stay as they are.
    await checkAssignees(
      deps,
      ctx,
      place.areaId,
      moved ? assigneeIds : assigneeIds.filter((id) => !row.assigneeIds.includes(id)),
    );
  // An agent stays on it only where it may be given it.
  let assigneeAgentId =
    change.assigneeAgentId !== undefined ? change.assigneeAgentId : row.assigneeAgentId;
  const given = !!change.assigneeAgentId && change.assigneeAgentId !== row.assigneeAgentId;
  if (given && !by.viewer) throw badRequest(NO_SENDING);
  if (given) await givable(deps, ctx, place.areaId, change.assigneeAgentId!);
  else if (moved && assigneeAgentId) {
    if (!(await may(givable(deps, ctx, place.areaId, assigneeAgentId)))) assigneeAgentId = null;
  }
  // A milestone is its place's (area and project): moved, it leaves it (unless one of the new
  // place's is named).
  let milestoneId = change.milestoneId !== undefined ? change.milestoneId : row.milestoneId;
  if (change.milestoneId) await milestoneHere(deps, ctx.workspaceId, place, change.milestoneId);
  else if (replaced && change.milestoneId === undefined) milestoneId = null;
  // Moved elsewhere it leaves the one above it (sub-tasks stand where theirs does).
  const parentId = change.parentId !== undefined ? change.parentId : moved ? null : row.parentId;
  const status = change.status ?? row.status;
  const triage = change.triage ?? row.triage;
  const now = deps.clock.now();
  // What its history tells (`todo_events`): what changed, from what to what.
  const events: {
    todoId: string;
    field: TodoEventField;
    from: string | null;
    to: string | null;
  }[] = [];
  const note = (field: TodoEventField, from: string | null, to: string | null, todoId = row.id) => {
    if (from !== to) events.push({ todoId, field, from, to });
  };
  if (row.triage && !triage) note('triage', 'triage', status === 'canceled' ? 'declined' : 'taken');
  if (!row.triage && triage) note('triage', null, 'triage');
  note('status', row.status, status);
  if (change.priority !== undefined)
    note('priority', String(row.priority), String(change.priority));
  const noteAssignees = (before: readonly string[], after: readonly string[], todoId?: string) => {
    for (const [from, to] of assigneeSteps(before, after)) note('assignee', from, to, todoId);
  };
  noteAssignees(row.assigneeIds, assigneeIds);
  if (change.dueOn !== undefined) note('due', row.dueOn, change.dueOn);
  if (moved) note('area', row.areaId, place.areaId);
  else note('project', row.projectId, place.projectId);
  note('parent', row.parentId, parentId);
  // Its sub-tasks go along in what they leave to it, theirs in what they leave to them.
  const after = {
    ...place,
    milestoneId,
    assigneeIds,
    assigneeAgentId,
    priority: change.priority ?? row.priority,
    startOn: change.startOn !== undefined ? change.startOn : row.startOn,
    dueOn: change.dueOn !== undefined ? change.dueOn : row.dueOn,
  };
  const below: { child: TodoRow; set: Followed }[] = [];
  const above = new Map([[row.id, { was: row, now: after }]]);
  for (const child of await todosUnder(deps.db, row.id)) {
    const its = above.get(child.parentId!);
    // The one over it stays as it was.
    if (!its) continue;
    const set = followed(child, its.was, its.now);
    // Where one doing it (or its agent) would not see it: they do it no longer.
    if (moved && set.assigneeIds === undefined) {
      const still = await seeing(child.assigneeIds);
      if (still.length < child.assigneeIds.length) set.assigneeIds = still;
    }
    if (moved && child.assigneeAgentId)
      if (!(await may(givable(deps, ctx, place.areaId, child.assigneeAgentId))))
        set.assigneeAgentId = null;
    if (Object.keys(set).length === 0) continue;
    below.push({ child, set });
    above.set(child.id, { was: child, now: { ...child, ...set } });
    if (set.priority !== undefined)
      note('priority', String(child.priority), String(set.priority), child.id);
    if (set.assigneeIds !== undefined) noteAssignees(child.assigneeIds, set.assigneeIds, child.id);
    if (set.dueOn !== undefined) note('due', child.dueOn, set.dueOn, child.id);
    if (set.areaId !== undefined) note('area', child.areaId, set.areaId, child.id);
    else if (set.projectId !== undefined) note('project', child.projectId, set.projectId, child.id);
  }
  const placedAnew = below.filter(({ set }) => set.projectId !== undefined);
  // Its files as asked: the ones left out deleted after, the new ones taken below.
  const wantedFiles = new Set(change.attachments ?? []);
  const gone =
    change.attachments !== undefined
      ? row.attachments.filter((one) => !wantedFiles.has(one.id))
      : [];
  // What it waits on is checked and written in one go, one change at a time per place: two
  // at once never close a loop (A on B, B on A) nor write the same link twice. Moved, its old place
  // and its new one both (in one order, so two such moves never wait on each other).
  const linkKey = (at: Pick<TodoRow, 'areaId' | 'ownerId' | 'projectId'>) =>
    `todo-links:${row.workspaceId}:${at.areaId ?? `own:${at.ownerId}`}:${at.projectId ?? ''}`;
  const updated = await deps.db.transaction(async (tx) => {
    const locks = new Set([
      ...(change.blockedBy !== undefined || replaced ? [linkKey(place)] : []),
      ...(replaced ? [linkKey(row)] : []),
      ...placedAnew.map(({ child }) => linkKey(child)),
      // Two at once never stand under each other (A under B, B under A).
      ...(change.parentId ? [treeKey(row.workspaceId)] : []),
    ]);
    for (const key of [...locks].sort()) await advisoryXactLock(tx, key);
    if (change.parentId) await checkParent(tx, row.id, place, change.parentId);
    if (change.blockedBy !== undefined) await checkBlockers(tx, row, place, change.blockedBy);
    // The new files taken with it: refused, none is left taken by no to-do.
    let files = row.attachments;
    if (change.attachments !== undefined) {
      const known = new Set(files.map((one) => one.id));
      const added = await claimAttachments(
        tx,
        now,
        userId,
        row.workspaceId,
        change.attachments.filter((id) => !known.has(id)),
      );
      files = [...files.filter((one) => wantedFiles.has(one.id)), ...added];
    }
    const [one] = await tx
      .update(todos)
      .set({
        // Only what this change is about: another one at the same time (an agent done with it)
        // keeps what it set.
        ...(replaced && place),
        ...(change.title !== undefined ? { title: change.title.trim() } : {}),
        ...(change.description !== undefined ? { description: change.description } : {}),
        ...plainLinksAfter(change.description, !!by.ai),
        ...(change.attachments !== undefined ? { attachments: files } : {}),
        ...(change.priority !== undefined ? { priority: change.priority } : {}),
        ...(change.startOn !== undefined ? { startOn: change.startOn } : {}),
        ...(change.dueOn !== undefined ? { dueOn: change.dueOn } : {}),
        // Where it was put; into another milestone or place without one: last there.
        ...(change.position !== undefined
          ? { position: change.position }
          : milestoneId !== row.milestoneId || replaced
            ? { position: lastPosition(row.workspaceId) }
            : {}),
        ...(milestoneId !== row.milestoneId && { milestoneId }),
        ...(!saysSame(assigneeIds, row.assigneeIds) && { assigneeIds }),
        ...(assigneeAgentId !== row.assigneeAgentId && { assigneeAgentId }),
        ...(parentId !== row.parentId && { parentId }),
        ...(triage !== row.triage && { triage }),
        ...(change.status !== undefined && {
          status,
          completedAt: isOpenTodo(status) ? null : (row.completedAt ?? now),
        }),
        updatedAt: now,
      })
      .where(eq(todos.id, row.id))
      .returning();
    for (const { child, set } of below)
      await tx
        .update(todos)
        .set({
          ...set,
          ...(set.milestoneId !== undefined && { position: lastPosition(row.workspaceId) }),
          updatedAt: now,
        })
        .where(eq(todos.id, child.id));
    // Taken in (or declined), its sub-tasks go with it: none stays behind in the „Eingang“, those
    // open planned or dropped as it is.
    const under = row.triage !== triage ? (await todosUnder(tx, row.id)).map(({ id }) => id) : [];
    if (row.triage && !triage) {
      const waiting = and(inArray(todos.id, under), eq(todos.triage, true));
      if (status === 'backlog' || status === 'canceled')
        await tx
          .update(todos)
          .set({ status, completedAt: isOpenTodo(status) ? null : now })
          .where(and(waiting, inArray(todos.status, TODO_STATUSES.filter(isOpenTodo))));
      await tx.update(todos).set({ triage: false, updatedAt: now }).where(waiting);
    }
    // Back into it, with those dropped along with it.
    if (!row.triage && triage && row.completedAt)
      await tx
        .update(todos)
        .set({ triage: true, status: 'todo', completedAt: null, updatedAt: now })
        .where(
          and(
            inArray(todos.id, under),
            eq(todos.status, 'canceled'),
            eq(todos.completedAt, row.completedAt),
          ),
        );
    if (events.length)
      await tx.insert(todoEvents).values(
        events.map((event) => ({
          id: crypto.randomUUID(),
          todoId: event.todoId,
          actorId: userId,
          field: event.field,
          fromValue: event.from,
          toValue: event.to,
          createdAt: now,
        })),
      );
    // Another place: a place's to-dos wait on each other alone – its links go, both ways.
    const left = [...(replaced ? [row.id] : []), ...placedAnew.map(({ child }) => child.id)];
    if (left.length)
      await tx
        .delete(todoDependencies)
        .where(
          or(inArray(todoDependencies.todoId, left), inArray(todoDependencies.blockedById, left)),
        );
    if (change.blockedBy !== undefined) {
      const wanted = [...new Set(change.blockedBy)];
      await tx.delete(todoDependencies).where(eq(todoDependencies.todoId, row.id));
      if (wanted.length)
        await tx
          .insert(todoDependencies)
          .values(wanted.map((blockedById) => ({ todoId: row.id, blockedById, createdAt: now })));
    }
    return one;
  });
  await deleteAttachments(deps, gone);
  await tellTodos(deps, row);
  if (moved) await tellTodos(deps, updated!);
  pushWaiting(deps, userId, updated!, { before: row, by });
  const [todo] = await toTodos(deps, ctx, [updated!]);
  return todo!;
}

/**
 * Declined out of the „Eingang“ (`declinedTo`): what a person wrote for another goes back into
 * that person's „Eingang“, the reason said in its thread; anything else is dropped („Verworfen“).
 * Given to several, it stays in the others' „Eingang“ (`staysWithOthers`).
 */
export async function declineTodo(
  deps: AppDeps,
  userId: string,
  todoId: string,
  reason: string | undefined,
  /** The app's own, its trace in the history has it: declined once, however often it is sent. */
  id?: string,
): Promise<Todo> {
  const { row, ctx, access } = await loadTodo(deps, userId, todoId);
  const [todo] = await toTodos(deps, ctx, [row]);
  if (id) {
    const [known] = await deps.db.select().from(todoEvents).where(eq(todoEvents.id, id));
    // Nobody to give it back to, it was dropped: that leaves no trace of this id.
    const dropped = !row.triage && row.status === 'canceled';
    if (known?.todoId === row.id || dropped) return todo!;
  }
  if (access !== 'edit') throw viewOnly();
  // Given back already it waits in its writer's: declined again, it would be dropped there.
  if (!waitsFor(todo!, userId)) throw badRequest('Diese Aufgabe ist nicht mehr im Eingang.');
  const others = staysWithOthers(todo!, userId);
  const writer = row.createdByAgent ? null : declinedTo(todo!, userId);
  const words = reason?.trim();
  const now = deps.clock.now();
  const say = (db: Executor) =>
    words &&
    db.insert(todoComments).values({
      id: crypto.randomUUID(),
      todoId: row.id,
      authorId: userId,
      body: words,
      // After „hat sie abgelehnt“ in the thread.
      createdAt: new Date(deps.clock.now().getTime() + 1),
      updatedAt: now,
    });
  // Gone from the workspace, or no longer let to change it there: nobody to give it back to.
  const back =
    writer &&
    (await cloudContext(deps.db, row.workspaceId, writer.id).then(
      (theirs) => accessTo(theirs, row) === 'edit',
      refusedAs(() => false),
    ));
  if (!others && (!writer || !back)) {
    const canceled = await updateTodo(deps, userId, todoId, { triage: false, status: 'canceled' });
    await say(deps.db);
    return canceled;
  }
  if (writer && !words) throw badRequest(`Sag ${writer.name} bitte, warum du ablehnst.`);
  const without = (ids: readonly string[]) => ids.filter((id) => id !== userId);
  const assigneeIds = writer ? [writer.id] : without(row.assigneeIds);
  const updated = await deps.db.transaction(async (tx) => {
    const [one] = await tx
      .update(todos)
      .set({ assigneeIds, updatedAt: now })
      .where(
        and(eq(todos.id, row.id), eq(todos.triage, true), eq(todos.assigneeIds, row.assigneeIds)),
      )
      .returning();
    if (!one) return null;
    // Its sub-tasks wait where it does; one the others do too stays theirs.
    const below = (await todosUnder(tx, row.id)).filter((each) => each.triage);
    for (const child of below) {
      const left = writer ? [] : without(child.assigneeIds);
      await tx
        .update(todos)
        .set({ assigneeIds: left.length ? left : assigneeIds, updatedAt: now })
        .where(eq(todos.id, child.id));
    }
    await tx.insert(todoEvents).values({
      id: id ?? crypto.randomUUID(),
      todoId: row.id,
      actorId: userId,
      field: 'triage',
      fromValue: 'triage',
      toValue: writer ? 'returned' : 'declined',
      createdAt: now,
    });
    await say(tx);
    return one;
  });
  // Another declined it or it was given on meanwhile: declined as it stands now.
  if (!updated) return declineTodo(deps, userId, todoId, reason, id);
  await tellTodos(deps, updated);
  pushWaiting(deps, userId, updated, { before: row, back: true });
  const [returned] = await toTodos(deps, ctx, [updated]);
  return returned!;
}

/** All that stands under a to-do, however deep: its sub-tasks, then theirs – each after its own. */
async function todosUnder(db: Executor, todoId: string): Promise<TodoRow[]> {
  const found = new Map<string, TodoRow>();
  for (let level = [todoId]; level.length > 0;) {
    const next = await db.select().from(todos).where(inArray(todos.parentId, level));
    const fresh = next.filter((each) => each.id !== todoId && !found.has(each.id));
    for (const each of fresh) found.set(each.id, each);
    level = fresh.map((each) => each.id);
  }
  return [...found.values()];
}

/**
 * That the one above is a to-do of its very area (or the same owner's), neither itself nor one
 * under it, and that with what stands under it none is deeper than `MAX_TODO_LEVELS`.
 */
async function checkParent(
  db: Executor,
  todoId: string | null,
  place: { areaId: string | null; ownerId: string | null },
  parentId: string,
) {
  if (parentId === todoId) throw badRequest('Eine Aufgabe ist nicht ihre eigene Unteraufgabe.');
  const [parent] = await db.select().from(todos).where(eq(todos.id, parentId));
  if (
    !parent ||
    parent.areaId !== place.areaId ||
    (!place.areaId && parent.ownerId !== place.ownerId)
  )
    throw badRequest('Eine Unteraufgabe steht dort, wo ihre Aufgabe steht.');
  const under = todoId ? await todosUnder(db, todoId) : [];
  if (under.some((each) => each.id === parentId))
    throw badRequest('Eine Aufgabe steht nicht unter ihrer eigenen Unteraufgabe.');
  // The levels down to it, then those it brings.
  let levels = 2;
  for (let over = parent.parentId; over && levels <= MAX_TODO_LEVELS; levels++) {
    const [next] = await db
      .select({ parentId: todos.parentId })
      .from(todos)
      .where(eq(todos.id, over));
    over = next?.parentId ?? null;
  }
  const depths = new Map([[todoId, 0]]);
  for (const each of under) depths.set(each.id, (depths.get(each.parentId) ?? 0) + 1);
  if (levels + Math.max(...depths.values()) > MAX_TODO_LEVELS)
    throw badRequest('Aufgaben gehen höchstens vier Stufen tief.');
  return parent;
}

/**
 * A to-do's thread, oldest first: its comments and its history. A change's people, projects,
 * areas and to-dos named as they are now (gone: `null` stays for none, „gelöscht“ for gone).
 */
export async function listTodoActivity(
  deps: AppDeps,
  userId: string,
  todoId: string,
): Promise<TodoActivity[]> {
  const { row, ctx } = await loadTodo(deps, userId, todoId);
  const [comments, events] = await Promise.all([
    deps.db
      .select()
      .from(todoComments)
      .where(eq(todoComments.todoId, row.id))
      .orderBy(todoComments.createdAt),
    deps.db
      .select()
      .from(todoEvents)
      .where(eq(todoEvents.todoId, row.id))
      .orderBy(todoEvents.createdAt),
  ]);
  const valuesOf = (field: TodoEventField) =>
    events
      .filter((event) => event.field === field)
      .flatMap((event) => [event.fromValue, event.toValue])
      .filter((value): value is string => !!value);
  const people = await authorsOf(deps.db, [
    ...comments.map((one) => one.authorId),
    ...events.map((one) => one.actorId),
    ...valuesOf('assignee'),
  ]);
  const agents = await namedAgents(deps, ctx, [
    ...comments.map((one) => one.authorAgentId),
    ...events.map((one) => one.actorAgentId),
  ]);
  const projectIds = valuesOf('project');
  const projects = projectIds.length
    ? await deps.db
        .select({
          id: todoProjects.id,
          name: todoProjects.name,
          areaId: todoProjects.areaId,
          ownerId: todoProjects.ownerId,
        })
        .from(todoProjects)
        .where(inArray(todoProjects.id, projectIds))
    : [];
  const parentIds = valuesOf('parent');
  const parents = parentIds.length
    ? await deps.db
        .select({
          id: todos.id,
          number: todos.number,
          title: todos.title,
          areaId: todos.areaId,
          ownerId: todos.ownerId,
        })
        .from(todos)
        .where(inArray(todos.id, parentIds))
    : [];
  // Named only where the caller sees it now: moved here from a closed area, its old place and
  // what stood there stay unnamed.
  const GONE = 'gelöscht';
  const UNSEEN = 'unbekannt';
  const seen = <T extends { areaId: string | null; ownerId: string | null }>(
    one: T | undefined,
    name: (one: T) => string,
  ) => (!one ? GONE : accessTo(ctx, one) ? name(one) : UNSEEN);
  const named = (field: TodoEventField, value: string | null) => {
    if (value === null) return null;
    if (field === 'assignee') return people.get(value)?.name ?? GONE;
    if (field === 'project')
      return seen(
        projects.find((one) => one.id === value),
        (one) => one.name,
      );
    if (field === 'area') {
      const area = ctx.areas.get(value);
      return !area ? GONE : area.access ? area.row.name : UNSEEN;
    }
    if (field === 'parent')
      return seen(
        parents.find((one) => one.id === value),
        (one) => `#${one.number} ${one.title}`,
      );
    return value;
  };
  const items: TodoActivity[] = [
    ...comments.map((one) => ({
      kind: 'comment' as const,
      id: one.id,
      author: (one.authorId && people.get(one.authorId)) || null,
      agent: agents.find((agent) => agent.id === one.authorAgentId) ?? null,
      body: one.body,
      mine: one.authorId === userId && !one.authorAgentId,
      createdAt: one.createdAt.toISOString(),
    })),
    ...events.map((one) => ({
      kind: 'event' as const,
      id: one.id,
      actor: (one.actorId && people.get(one.actorId)) || null,
      agent: agents.find((agent) => agent.id === one.actorAgentId) ?? null,
      field: one.field,
      from: named(one.field, one.fromValue),
      to: named(one.field, one.toValue),
      createdAt: one.createdAt.toISOString(),
    })),
  ];
  return items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Says something on a to-do: whoever sees it may (an area one only views too). */
export async function addTodoComment(
  deps: AppDeps,
  userId: string,
  todoId: string,
  body: string,
  /** The app's own: sent again, the first answer lost, it is said once. */
  id: string = crypto.randomUUID(),
): Promise<string> {
  const { row } = await loadTodo(deps, userId, todoId);
  const [there] = await deps.db.select().from(todoComments).where(eq(todoComments.id, id));
  if (there) {
    if (there.authorId !== userId || there.todoId !== row.id) throw todoNotFound();
    return id;
  }
  const now = deps.clock.now();
  await deps.db.insert(todoComments).values({
    id,
    todoId: row.id,
    authorId: userId,
    body: body.trim(),
    createdAt: now,
    updatedAt: now,
  });
  await tellTodos(deps, row);
  return id;
}

/** Deletes one's own comment (not an agent's written for one: that stays as said). */
export async function deleteTodoComment(
  deps: AppDeps,
  userId: string,
  commentId: string,
): Promise<void> {
  const [comment] = await deps.db.select().from(todoComments).where(eq(todoComments.id, commentId));
  if (!comment) throw notFound('Diesen Kommentar gibt es nicht (mehr).');
  const { row } = await loadTodo(deps, userId, comment.todoId);
  if (comment.authorId !== userId || comment.authorAgentId)
    throw forbidden('Nur eigene Kommentare kannst du löschen.');
  await deps.db.delete(todoComments).where(eq(todoComments.id, comment.id));
  await tellTodos(deps, row);
}

/**
 * That what it is to wait on are to-dos of its very place (area and project, or the same owner's)
 * – not itself, and none that waits on it already, however far round (a loop never ends).
 */
async function checkBlockers(
  db: Executor,
  row: Pick<TodoRow, 'id' | 'workspaceId'>,
  place: { areaId: string | null; ownerId: string | null; projectId: string | null },
  blockedBy: readonly string[],
) {
  const wanted = [...new Set(blockedBy)];
  if (wanted.length === 0) return;
  if (wanted.includes(row.id)) throw badRequest('Eine Aufgabe kann nicht auf sich selbst warten.');
  const here = await db
    .select({ id: todos.id })
    .from(todos)
    .where(
      and(
        eq(todos.workspaceId, row.workspaceId),
        place.areaId
          ? eq(todos.areaId, place.areaId)
          : and(isNull(todos.areaId), eq(todos.ownerId, place.ownerId!)),
        place.projectId ? eq(todos.projectId, place.projectId) : isNull(todos.projectId),
      ),
    );
  const ids = new Set(here.map((one) => one.id));
  if (wanted.some((id) => !ids.has(id)))
    throw badRequest('Eine Aufgabe kann nur auf Aufgaben ihres eigenen Projekts warten.');
  // Who waits on whom in this place now (its own links left out – they are being replaced).
  const links = await db
    .select({ todoId: todoDependencies.todoId, blockedById: todoDependencies.blockedById })
    .from(todoDependencies)
    .where(inArray(todoDependencies.todoId, [...ids]));
  const waitsOn = new Map<string, string[]>();
  for (const link of links) {
    if (link.todoId === row.id) continue;
    waitsOn.set(link.todoId, [...(waitsOn.get(link.todoId) ?? []), link.blockedById]);
  }
  const seen = new Set<string>();
  const next = [...wanted];
  while (next.length) {
    const id = next.pop()!;
    if (id === row.id)
      throw badRequest('Das wäre ein Kreis – eine dieser Aufgaben wartet schon auf diese.');
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(...(waitsOn.get(id) ?? []));
  }
}

/**
 * „Neuer Agent“ for a to-do: one of one's own, plainly „Agent“ (the to-do's title beside its
 * own read as a second title), in its area – given it.
 */
export async function newTodoAgent(deps: AppDeps, viewer: Viewer, todoId: string): Promise<Todo> {
  const userId = viewer.author.id;
  const { row, ctx, access } = await loadTodo(deps, userId, todoId);
  if (access !== 'edit') throw viewOnly();
  const agent = await createIdleCloudAgent(deps, viewer, row.workspaceId, 'Agent', row.areaId);
  const [updated] = await deps.db
    .update(todos)
    .set({ assigneeAgentId: agent.id, updatedAt: deps.clock.now() })
    .where(eq(todos.id, row.id))
    .returning();
  await tellTodos(deps, row);
  const [todo] = await toTodos(deps, ctx, [updated!]);
  return todo!;
}

/**
 * Whether the caller may give this agent a to-do here – its chat is read by whom it is shared
 * with, so the to-do's words go only where they are seen anyway: one's own to-do to one's own
 * agent alone; an area's to one's own or to one shared in that area.
 */
async function givable(deps: AppDeps, ctx: CloudCtx, areaId: string | null, agentId: string) {
  const userId = ctx.userId;
  const agent = await agentFor(deps, userId, agentId);
  // Only an agent of the to-do's workspace: one of another would work on that one's to-dos.
  const fits =
    agent.workspaceId === ctx.workspaceId &&
    (agent.shared ? !!areaId && agent.areaId === areaId : agent.userId === userId);
  if (!fits)
    throw badRequest(
      areaId
        ? 'Diesen Agenten kannst du hier nicht zuteilen: nur deine eigenen und die dieses Bereichs.'
        : 'Eigene Aufgaben kannst du nur deinen eigenen Agenten zuteilen.',
    );
  return agent;
}

export async function deleteTodo(deps: AppDeps, userId: string, todoId: string): Promise<void> {
  const { row, access } = await loadTodo(deps, userId, todoId);
  if (access !== 'edit') throw viewOnly();
  await deps.db.delete(todos).where(eq(todos.id, row.id));
  await deleteAttachments(deps, row.attachments);
  await tellTodos(deps, row);
}

/** A to-do by its number in a workspace („#12“) – as agents name them. */
async function todoIdByNumber(
  deps: AppDeps,
  workspaceId: string,
  number: number,
): Promise<string | null> {
  const [row] = await deps.db
    .select({ id: todos.id })
    .from(todos)
    .where(and(eq(todos.workspaceId, workspaceId), eq(todos.number, number)));
  return row?.id ?? null;
}

/** A to-do named by an agent or an app: its id, or its number („12“, „#12“); 404 when not seen. */
export async function todoByRef(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  ref: string,
): Promise<Todo> {
  const number = /^#?(\d{1,9})$/.exec(ref.trim())?.[1];
  const todoId = number ? await todoIdByNumber(deps, workspaceId, Number(number)) : ref.trim();
  if (!todoId) throw notFound(`No to-do ${ref}.`);
  const todo = await getTodo(deps, userId, todoId);
  // Only in the workspace the agent or app works in: one connected for one workspace never
  // reaches another's by id.
  if (todo.workspaceId !== workspaceId) throw notFound(`No to-do ${ref}.`);
  return todo;
}

/**
 * Where an agent or app puts a to-do among its milestone's lines on the timeline (as dragged
 * there): before `before` – one of the same place and milestone, by id or number – halfway to the
 * one above it; `null`: last there. Refused for one of another place or milestone.
 */
export async function positionBefore(
  deps: AppDeps,
  userId: string,
  todo: Todo,
  before: string | null,
): Promise<number> {
  const same = (one: Todo) =>
    one.areaId === todo.areaId &&
    (one.project?.id ?? null) === (todo.project?.id ?? null) &&
    (one.milestone?.id ?? null) === (todo.milestone?.id ?? null);
  const lines = (await listTodos(deps, userId, todo.workspaceId))
    .filter((one) => one.id !== todo.id && same(one))
    .sort((a, b) => a.position - b.position || a.number - b.number);
  if (before === null) return Math.max(0, ...lines.map((one) => one.position)) + 1;
  const next = await todoByRef(deps, userId, todo.workspaceId, before);
  const at = lines.findIndex((one) => one.id === next.id);
  if (at < 0)
    throw badRequest(
      `#${next.number} is not in the same milestone and place as #${todo.number} – put it there first (its other changes are made).`,
    );
  const prev = lines[at - 1];
  return prev ? (prev.position + next.position) / 2 : next.position - 1;
}

/** A to-do as named in another's line: its number where it is among `around`, else its id. */
const numberIn = (id: string, around: readonly Todo[]) => {
  const one = around.find((each) => each.id === id);
  return one ? `#${one.number}` : id;
};

/** Who waits on a to-do („Wartet auf“ the other way round), for `read_todo`: „#7, #9“ or ''. */
export const waitingOn = (todo: Todo, around: readonly Todo[]) =>
  around
    .filter((each) => each.blockedBy.includes(todo.id))
    .map((each) => `#${each.number}`)
    .join(', ');

/**
 * A to-do's sub-tasks and its thread – who made it, each change, the comments – for `read_todo`:
 * what the person sees under it in the panel.
 */
export async function todoThreadText(
  deps: AppDeps,
  userId: string,
  todo: Todo,
  around: readonly Todo[],
): Promise<string> {
  const subtasks = around.filter((each) => each.parentId === todo.id);
  const activity = await listTodoActivity(deps, userId, todo.id);
  const who = (person: { name: string } | null, agent: { title: string } | null) =>
    agent ? `agent ${agent.title} (for ${person?.name ?? 'someone'})` : (person?.name ?? 'someone');
  const lines = activity.map((each) =>
    each.kind === 'comment'
      ? `${each.createdAt} [comment ${each.id}] ${who(each.author, each.agent)} wrote: ${each.body}`
      : `${each.createdAt} ${who(each.actor, each.agent)} changed ${each.field}: ${each.from ?? '–'} → ${each.to ?? '–'}`,
  );
  const done = subtasks.filter((each) => !isOpenTodo(each.status)).length;
  lines.unshift(`${todo.createdAt} ${who(todo.createdBy, todo.agent)} made it`);
  const [project] = todo.project
    ? await deps.db.select().from(todoProjects).where(eq(todoProjects.id, todo.project.id))
    : [];
  const page = project && (await projectPages(deps.db, [project])).get(project.id);
  return [
    page ? `\nIts project's page (what the project is about): page id ${page}` : '',
    subtasks.length
      ? `\nSub-tasks (${done} of ${subtasks.length} done):\n${subtasks.map((each) => `- #${each.number} [${each.status}] ${each.title}`).join('\n')}`
      : '',
    `\nActivity (oldest first):\n${lines.join('\n')}`,
  ].join('');
}

/**
 * What an agent's or app's `parent` and `inbox` ask of a to-do, as `updateTodo` takes it: the
 * parent by id or number (null: none), „accept“ takes it in from the Eingang – into the backlog,
 * unless it names a status („decline“: `declineTodo`). One taken in already stays where it is.
 */
export async function threadChange(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  todo: Pick<Todo, 'triage'>,
  input: { parent?: string | null; inbox?: 'accept' | 'decline'; status?: TodoStatus },
): Promise<Pick<TodoChange, 'parentId' | 'triage' | 'status'>> {
  return {
    ...(input.parent !== undefined && {
      parentId:
        input.parent === null
          ? null
          : (await todoByRef(deps, userId, workspaceId, input.parent)).id,
    }),
    ...(input.inbox === 'accept' &&
      todo.triage && { ...TAKEN_IN, ...(input.status && { status: input.status }) }),
  };
}

/** The to-dos named (ids or numbers) as what one waits on – each found as `todoByRef` finds it. */
export const blockersByRef = (
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  refs: readonly string[],
) => Promise.all(refs.map(async (ref) => (await todoByRef(deps, userId, workspaceId, ref)).id));

/**
 * A to-do in one line, for an agent or an app to read – what it waits on by number where it is
 * among `around` (the list read), else by id.
 */
export function todoLine(
  todo: Todo,
  areaName: (areaId: string) => string | undefined,
  around: readonly Todo[] = [],
) {
  const place = todo.areaId
    ? `area „${areaName(todo.areaId) ?? 'Bereich'}“ (${todo.areaId}), ${todo.project ? `project „${todo.project.name}“` : 'no project'}`
    : `own${todo.project ? `, project „${todo.project.name}“` : ''}`;
  return `${todo.id} #${todo.number} [${todo.status}${todo.priority ? `, priority ${todo.priority}` : ''}] ${todo.title} – ${place}${todo.assignees.map((each) => `, ${each.name} (${each.id})`).join('')}${todo.assigneeAgent ? `, agent ${todo.assigneeAgent.title}` : ''}${todo.startOn ? `, starts ${todo.startOn}` : ''}${todo.dueOn ? `, due ${todo.dueOn}` : ''}${todo.milestone ? `, milestone „${todo.milestone.name}“${todo.milestone.dueOn ? ` (${todo.milestone.dueOn})` : ''}` : ''}${todo.blockedBy.length ? `, waits on ${todo.blockedBy.map((id) => numberIn(id, around)).join(', ')}` : ''}${todo.parentId ? `, sub-task of ${numberIn(todo.parentId, around)}` : ''}${todo.triage ? ', in triage (not taken in yet)' : ''}`;
}

/*
 * Milestones: points a place's to-dos lead to, by a date – one's own or an area's, seen and
 * changed as that place's to-dos are. Deleting one leaves its to-dos without it.
 */

/** After every other of the workspace's to-dos – last in any milestone. */
const lastPosition = (workspaceId: string) =>
  sql<number>`(select coalesce(max(${todos.position}), 0) + 1 from ${todos} where ${todos.workspaceId} = ${workspaceId})`;

const milestoneNotFound = () => notFound('Diesen Meilenstein gibt es nicht (mehr).');

function toMilestone(ctx: CloudCtx, row: TodoMilestoneRow): TodoMilestone {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    areaId: row.areaId,
    projectId: row.projectId,
    name: row.name,
    dueOn: row.dueOn,
    canEdit: accessTo(ctx, row) === 'edit',
    createdAt: row.createdAt.toISOString(),
  };
}

/** By date (none last), then the oldest first – the order they are reached in. */
const byDate = (a: TodoMilestone, b: TodoMilestone) =>
  (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.createdAt.localeCompare(b.createdAt);

/** That a milestone is of this very place (area and project) – a to-do takes only its own place's. */
async function milestoneHere(
  deps: AppDeps,
  workspaceId: string,
  place: { areaId: string | null; ownerId: string | null; projectId: string | null },
  milestoneId: string,
) {
  const [row] = await deps.db
    .select({
      workspaceId: todoMilestones.workspaceId,
      areaId: todoMilestones.areaId,
      ownerId: todoMilestones.ownerId,
      projectId: todoMilestones.projectId,
    })
    .from(todoMilestones)
    .where(eq(todoMilestones.id, milestoneId));
  const fits =
    row &&
    row.workspaceId === workspaceId &&
    row.projectId === place.projectId &&
    (place.areaId ? row.areaId === place.areaId : !row.areaId && row.ownerId === place.ownerId);
  if (!fits) throw badRequest('Dieser Meilenstein gehört nicht hierher.');
}

/** The caller's milestones: one area's (`areaId`), or their own and every area's they see. */
export async function listMilestones(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  options: { areaId?: string } = {},
): Promise<TodoMilestone[]> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(todoMilestones)
    .where(seenIn(ctx, todoMilestones, options.areaId))
    .limit(MAX_LISTED);
  return rows.map((row) => toMilestone(ctx, row)).sort(byDate);
}

export async function createMilestone(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: MilestoneInput,
): Promise<TodoMilestone> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  // Sent again, the first answer lost.
  if (input.id) {
    const [there] = await deps.db
      .select()
      .from(todoMilestones)
      .where(eq(todoMilestones.id, input.id));
    if (there) return toMilestone(ctx, (await loadMilestone(deps, userId, there.id)).row);
  }
  const place = await placeIn(deps, ctx, input.areaId, input.projectId);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(todoMilestones)
    .values({
      id: input.id ?? crypto.randomUUID(),
      workspaceId,
      ...place,
      name: input.name.trim(),
      dueOn: input.dueOn ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await tellTodos(deps, row!);
  return toMilestone(ctx, row!);
}

async function loadMilestone(deps: AppDeps, userId: string, milestoneId: string) {
  const [row] = await deps.db
    .select()
    .from(todoMilestones)
    .where(eq(todoMilestones.id, milestoneId));
  const found = await reached(deps, userId, row, milestoneNotFound);
  if (found.access !== 'edit') throw viewOnly();
  return found;
}

export async function updateMilestone(
  deps: AppDeps,
  userId: string,
  milestoneId: string,
  change: MilestoneChange,
): Promise<TodoMilestone> {
  const { row, ctx } = await loadMilestone(deps, userId, milestoneId);
  const [updated] = await deps.db
    .update(todoMilestones)
    .set({
      ...(change.name !== undefined ? { name: change.name.trim() } : {}),
      ...(change.dueOn !== undefined ? { dueOn: change.dueOn } : {}),
      updatedAt: deps.clock.now(),
    })
    .where(eq(todoMilestones.id, row.id))
    .returning();
  await tellTodos(deps, row);
  return toMilestone(ctx, updated!);
}

export async function deleteMilestone(
  deps: AppDeps,
  userId: string,
  milestoneId: string,
): Promise<void> {
  const { row } = await loadMilestone(deps, userId, milestoneId);
  await deps.db.delete(todoMilestones).where(eq(todoMilestones.id, row.id));
  await tellTodos(deps, row);
}

const fold = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * A milestone named by an agent or an app, in a to-do's place (area and project): the one of that
 * name there (case and spaces aside), or a new one – they plan by names, not ids.
 */
export async function milestoneNamed(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  areaId: string | null,
  name: string,
  projectId: string | null = null,
): Promise<string> {
  const here = (
    await listMilestones(deps, userId, workspaceId, { areaId: areaId ?? undefined })
  ).filter((one) => one.areaId === areaId && one.projectId === projectId);
  const found = here.find((one) => fold(one.name) === fold(name));
  if (found) return found.id;
  return (await createMilestone(deps, userId, workspaceId, { name, areaId, projectId })).id;
}

/*
 * Projects: a place's plans beside its „Standard“ – an area's seen by whoever sees the area, made,
 * renamed and deleted by whoever may edit there; one's own by oneself alone. Deleted, its to-dos and milestones go back to
 * „Standard“ (the foreign keys set `project_id` null).
 */

const projectNotFound = () => notFound('Dieses Projekt gibt es nicht (mehr).');

async function toProjects(
  deps: AppDeps,
  ctx: CloudCtx,
  rows: readonly TodoProjectRow[],
): Promise<TodoProject[]> {
  const pages = await projectPages(deps.db, rows);
  return rows.map((row) => toProject(ctx, row, pages.get(row.id) ?? null));
}

function toProject(ctx: CloudCtx, row: TodoProjectRow, pageId: string | null): TodoProject {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    areaId: row.areaId,
    name: row.name,
    pageId,
    canEdit: accessTo(ctx, row) === 'edit',
    createdAt: row.createdAt.toISOString(),
  };
}

/** That a project is of this place – a to-do or milestone goes only into its own place's. */
async function projectHere(deps: AppDeps, ctx: CloudCtx, areaId: string | null, projectId: string) {
  const [row] = await deps.db
    .select({
      workspaceId: todoProjects.workspaceId,
      areaId: todoProjects.areaId,
      ownerId: todoProjects.ownerId,
    })
    .from(todoProjects)
    .where(eq(todoProjects.id, projectId));
  if (
    !row ||
    row.workspaceId !== ctx.workspaceId ||
    row.areaId !== areaId ||
    (!areaId && row.ownerId !== ctx.userId)
  )
    throw badRequest('Dieses Projekt gehört nicht hierher.');
}

/** The projects of one area (`areaId`), or one's own and every area's one sees – the oldest first. */
export async function listProjects(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  options: { areaId?: string } = {},
): Promise<TodoProject[]> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  const rows = await deps.db
    .select()
    .from(todoProjects)
    .where(seenIn(ctx, todoProjects, options.areaId))
    .orderBy(todoProjects.createdAt)
    .limit(MAX_LISTED);
  return toProjects(deps, ctx, rows);
}

export async function createProject(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: ProjectInput,
): Promise<TodoProject> {
  const ctx = await cloudContext(deps.db, workspaceId, userId);
  // Sent again, the first answer lost.
  if (input.id) {
    const [there] = await deps.db.select().from(todoProjects).where(eq(todoProjects.id, input.id));
    if (there) {
      const [project] = await toProjects(deps, ctx, [
        (await loadProject(deps, userId, there.id)).row,
      ]);
      return project!;
    }
  }
  const { areaId, ownerId } = placeOf(ctx, input.areaId);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(todoProjects)
    .values({
      id: input.id ?? crypto.randomUUID(),
      workspaceId,
      areaId,
      ownerId,
      name: input.name.trim(),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  await tellTodos(deps, row!);
  return toProject(ctx, row!, null);
}

async function loadProject(deps: AppDeps, userId: string, projectId: string) {
  const [row] = await deps.db.select().from(todoProjects).where(eq(todoProjects.id, projectId));
  const found = await reached(deps, userId, row, projectNotFound);
  if (found.access !== 'edit') throw viewOnly();
  return found;
}

export async function updateProject(
  deps: AppDeps,
  userId: string,
  projectId: string,
  change: ProjectChange,
): Promise<TodoProject> {
  const { row, ctx } = await loadProject(deps, userId, projectId);
  const [updated] = await deps.db
    .update(todoProjects)
    .set({ name: change.name.trim(), updatedAt: deps.clock.now() })
    .where(eq(todoProjects.id, row.id))
    .returning();
  await renameProjectPage(deps, userId, row, change.name.trim());
  await tellTodos(deps, row);
  const [project] = await toProjects(deps, ctx, [updated!]);
  return project!;
}

/** The first words on a project's „Übersicht“: its page made with them (409: it has one). */
export async function writeProjectPage(
  deps: AppDeps,
  userId: string,
  projectId: string,
  markdown: string,
  id?: string,
): Promise<CloudNode> {
  const { row } = await loadProject(deps, userId, projectId);
  const node = await makeProjectPage(deps, userId, row, markdown, id);
  await tellTodos(deps, row);
  return node;
}

export async function deleteProject(deps: AppDeps, userId: string, projectId: string) {
  const { row } = await loadProject(deps, userId, projectId);
  await trashProjectPage(deps, userId, row);
  await deps.db.delete(todoProjects).where(eq(todoProjects.id, row.id));
  await tellTodos(deps, row);
}

/**
 * The names that mean no project: „Kein Projekt“, and „Standard“, „Default“ and „Allgemein“ of
 * before (a place had one of its own until 2026-12-21).
 */
const DEFAULT_PROJECT_ALIASES = new Set(
  ['Kein Projekt', DEFAULT_PROJECT_NAME, 'Default', LEGACY_DEFAULT_PROJECT_NAME].map(fold),
);

/**
 * A project named by an agent or an app, in an area or one's own (`areaId` null): the one of that
 * name (case and spaces aside) – a real project named „Standard“ too –, else „Standard“ (or
 * `DEFAULT_PROJECT_ALIASES`, or nothing) is the place's own (`null`), else a new one – as
 * milestones.
 */
export async function projectNamed(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  areaId: string | null,
  name: string | null | undefined,
): Promise<string | null> {
  if (!name) return null;
  const found = (await listProjects(deps, userId, workspaceId, areaId ? { areaId } : {})).find(
    (one) => one.areaId === areaId && fold(one.name) === fold(name),
  );
  if (found) return found.id;
  if (DEFAULT_PROJECT_ALIASES.has(fold(name))) return null;
  return (await createProject(deps, userId, workspaceId, { name, areaId })).id;
}
