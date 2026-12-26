import {
  PROGRESS_TO_TODO,
  TASK_CONTRACT,
  TASK_CONTRACT_META,
  TASK_SCHEMAS,
  TASK_TOOL_NAMES,
  taskJsonSchema,
  TODO_STATUS_LABELS,
  TODO_TO_PROGRESS,
  TODO_TO_TASK_PRIORITY,
  isOpenTodo,
  type ContractTask,
  type Todo,
  waitsFor,
} from '@slider/shared';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { ApiError, forbidden, notFound } from '../http/errors';
import { cloudContext } from './cloud';
import {
  McpToolError,
  workspacesOf,
  type McpCaller,
  type McpTool,
  type McpToolResult,
} from './mcp';
import { createTodo, getTodo, listTodos, updateTodo } from './todos';

/*
 * Eigen Office's own to-dos in the task contract (`task-contract.ts` in shared): the same tools
 * every app of a cell offers for its tasks, so that another app – through the cell's MCP gateway,
 * as the person (`access.appTools`) – reads and changes them as it does any app's. Beside
 * `list_todos` & co., which say more (milestones, projects, „Wartet auf“) but only in words.
 *
 * A task is a to-do the caller sees, in every workspace the connection reaches; its list is its
 * place: an area, or the person's own (`<workspace>:own`).
 */

const PAGE = 200;
const OWN = 'own';

type ContractTool = McpTool & {
  outputSchema: ReturnType<typeof taskJsonSchema>;
  _meta: Record<string, unknown>;
};

const contractTool = (
  role: keyof typeof TASK_TOOL_NAMES,
  title: string,
  description: string,
  annotations: McpTool['annotations'],
): ContractTool => ({
  name: TASK_TOOL_NAMES[role],
  title,
  description,
  inputSchema: taskJsonSchema(TASK_SCHEMAS[role].input),
  outputSchema: taskJsonSchema(TASK_SCHEMAS[role].output),
  annotations,
  _meta: { [TASK_CONTRACT_META]: `${TASK_CONTRACT}#${role}` },
});

const FOR_APPS = `The task contract (${TASK_CONTRACT}), for apps that read tasks of any app alike; to plan with milestones and projects, use list_todos and update_todo.`;

export const TASK_CONTRACT_TOOLS: ContractTool[] = [
  contractTool(
    'list',
    'List tasks',
    `The person’s to-dos and those of the areas they see, as tasks. ${FOR_APPS}`,
    { readOnlyHint: true },
  ),
  contractTool(
    'update',
    'Change a task',
    `Changes a to-do: its progress, title, description or due day. ${FOR_APPS}`,
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  ),
  contractTool(
    'create',
    'Create a task',
    `Makes a to-do: in a list of the tasks (an area), else the person’s own. ${FOR_APPS}`,
    { readOnlyHint: false, destructiveHint: false },
  ),
];
export const TASK_CONTRACT_NAMES: ReadonlySet<string> = new Set(
  TASK_CONTRACT_TOOLS.map((each) => each.name),
);

const day = (when: string) => when.slice(0, 10);

/** A to-do as a task of the contract. */
function taskOf(
  deps: AppDeps,
  todo: Todo,
  areaName: (areaId: string) => string | undefined,
): ContractTask {
  const path = todo.areaId ? `bereich/${todo.areaId}/aufgaben` : 'aufgaben';
  return {
    id: todo.id,
    title: todo.title,
    ...(todo.description && { description: todo.description }),
    progress: TODO_TO_PROGRESS[todo.status],
    nativeStatus: TODO_STATUS_LABELS[todo.status],
    url: `${deps.config.webOrigin}/w/${todo.workspaceId}/dateien/${path}?aufgabe=${encodeURIComponent(todo.id)}`,
    ...(todo.startOn && { start: todo.startOn }),
    ...(todo.dueOn && { due: todo.dueOn }),
    ...(todo.priority && { priority: TODO_TO_TASK_PRIORITY[todo.priority] }),
    ...(todo.assignee && { assignees: [{ name: todo.assignee.name }] }),
    list: todo.areaId
      ? { id: `${todo.workspaceId}:${todo.areaId}`, name: areaName(todo.areaId) ?? 'Bereich' }
      : { id: `${todo.workspaceId}:${OWN}`, name: 'Meine Aufgaben' },
    updated: new Date(todo.updatedAt).toISOString(),
  };
}

/** The caller's to-do by id, in a workspace the connection reaches; 404 otherwise. */
async function reachable(deps: AppDeps, caller: McpCaller, id: string) {
  const workspaces = new Set((await workspacesOf(deps, caller)).map((each) => each.id));
  const todo = await getTodo(deps, caller.viewer.author.id, id).catch((error: unknown) => {
    if (error instanceof ApiError) return null;
    throw error;
  });
  if (!todo || !workspaces.has(todo.workspaceId)) throw notFound(`No task ${id}.`);
  return todo;
}

async function namer(deps: AppDeps, caller: McpCaller, workspaceId: string) {
  const ctx = await cloudContext(deps.db, workspaceId, caller.viewer.author.id);
  return (areaId: string) => ctx.areas.get(areaId)?.row.name;
}

const answer = (data: Record<string, unknown>): McpToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
  structuredContent: data,
});

async function run(
  deps: AppDeps,
  caller: McpCaller,
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  const userId = caller.viewer.author.id;
  if (name === TASK_TOOL_NAMES.list) {
    const input = TASK_SCHEMAS.list.input.parse(args);
    const tasks: ContractTask[] = [];
    for (const workspace of await workspacesOf(deps, caller)) {
      const named = await namer(deps, caller, workspace.id);
      for (const todo of await listTodos(deps, userId, workspace.id))
        tasks.push(taskOf(deps, todo, named));
    }
    const wanted = input.ids && new Set(input.ids);
    const since = input.changedSince ? Date.parse(input.changedSince) : null;
    const fitting = tasks
      .filter((task) => !wanted || wanted.has(task.id))
      .filter((task) => since === null || Date.parse(task.updated) > since)
      .filter((task) => !input.openOnly || isOpenTodo(PROGRESS_TO_TODO[task.progress]))
      // Oldest change first: a reader that keeps the last `updated` misses none between pages.
      .sort((a, b) => a.updated.localeCompare(b.updated) || a.id.localeCompare(b.id));
    const from = input.cursor ? Number(input.cursor) : 0;
    if (!Number.isInteger(from) || from < 0) throw new McpToolError('That cursor is none of mine.');
    const page = fitting.slice(from, from + PAGE);
    return answer({
      tasks: page,
      ...(from + PAGE < fitting.length && { nextCursor: String(from + PAGE) }),
    });
  }
  if (name === TASK_TOOL_NAMES.update) {
    const input = TASK_SCHEMAS.update.input.parse(args);
    const todo = await reachable(deps, caller, input.id);
    if (!todo.canEdit) throw forbidden('In diesem Bereich darfst du nur ansehen.');
    if (input.ifUpdated && Date.parse(input.ifUpdated) !== Date.parse(todo.updatedAt))
      throw new McpToolError(`Changed since ${input.ifUpdated}: read it again first.`);
    const changed = await updateTodo(
      deps,
      userId,
      todo.id,
      {
        // The progress it has already moves nothing: one in the backlog is `needs-action` too.
        ...(input.progress &&
          input.progress !== TODO_TO_PROGRESS[todo.status] && {
            status: PROGRESS_TO_TODO[input.progress],
            // Out of the person's „Eingang“ by that, as on the board.
            ...(waitsFor(todo, userId) && { triage: false }),
          }),
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.due !== undefined && { dueOn: input.due === null ? null : day(input.due) }),
      },
      { ai: true },
    );
    return answer({ task: taskOf(deps, changed, await namer(deps, caller, changed.workspaceId)) });
  }
  const input = TASK_SCHEMAS.create.input.parse(args);
  const mine = await workspacesOf(deps, caller);
  const [workspaceId, place] = input.list ? input.list.split(':') : [mine[0]?.id, OWN];
  if (!workspaceId || !mine.some((each) => each.id === workspaceId) || !place)
    throw new McpToolError(`No list ${input.list ?? ''}: name one of those tasks_list gives.`);
  const made = await createTodo(
    deps,
    userId,
    workspaceId,
    {
      title: input.title,
      description: input.description,
      areaId: place === OWN ? null : place,
      // As `create_todo` over MCP: planned, not begun.
      status: 'backlog',
      dueOn: input.due ? day(input.due) : undefined,
    },
    { ai: true },
  );
  return answer({ task: taskOf(deps, made, await namer(deps, caller, workspaceId)) });
}

/** Runs one of the contract's tools for the caller; what goes wrong comes back as its error. */
export async function runTaskContractTool(
  deps: AppDeps,
  caller: McpCaller,
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  try {
    return await run(deps, caller, name, args);
  } catch (error) {
    // As `runAppTool`: what the person or the app may read, else a word and the log.
    const message =
      error instanceof McpToolError || error instanceof ApiError
        ? error.message
        : error instanceof z.ZodError
          ? z.prettifyError(error)
          : null;
    if (message === null) deps.log.error(`MCP tool ${name} failed`, error);
    return {
      isError: true,
      content: [{ type: 'text', text: message ?? 'That did not work – a problem on the server.' }],
    };
  }
}
