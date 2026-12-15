import { z } from 'zod';
import type { TodoPriority, TodoStatus } from './todos';
import { PRODUCT_NAME } from './brand';

/*
 * The task contract („Aufgaben-Vertrag“): one fixed shape in which any app offers its tasks – its
 * to-dos, issues, tickets, cards – as MCP tools, so that Eigen Office (and any other app of a
 * cell) reads and changes them the same way, whatever app holds them. An app speaks it itself, or
 * an adapter beside it does (a connector of the platform for an app of its catalog).
 *
 * - Three tools, named alike everywhere: `tasks_list` (required), `tasks_update` and
 *   `tasks_create` (optional: a source may only be read). Through a cell's MCP gateway they come
 *   as `<app>_tasks_list` …; {@link taskToolsOf} finds them either way.
 * - Each declares `outputSchema` and answers in `structuredContent`, the same JSON also as text
 *   (MCP 2025-06-18): read without a model, checked against the schema here.
 * - A task's fields follow JSCalendar's Task (RFC 8984): `title`, `description`, `progress`
 *   (`needs-action`, `in-process`, `completed`, `failed`, `cancelled`), `due`, `start`,
 *   `priority` (0 none, 1 highest … 9 lowest), `updated`. What the app itself calls the state
 *   stays beside it (`nativeStatus`: „Review“, a label), as unified ticketing APIs keep theirs.
 * - Reading what changed: `changedSince` (an `updated` read before) and `cursor` for the next
 *   page. A change names the `updated` it was read at (`ifUpdated`): changed since, it is refused.
 * - Everything else a place plans with – milestones, projects, „Wartet auf“ – is Eigen Office's
 *   own and not in the contract.
 */

export const TASK_CONTRACT = 'tasks/1';
/** Where a tool says it belongs to the contract (MCP `_meta`, reverse-DNS key). */
export const TASK_CONTRACT_META = 'io.eigen/contract';

export const TASK_TOOL_NAMES = {
  list: 'tasks_list',
  update: 'tasks_update',
  create: 'tasks_create',
} as const;
export type TaskToolRole = keyof typeof TASK_TOOL_NAMES;

/** JSCalendar's progress values (RFC 8984 5.2.5). */
export const TASK_PROGRESS = [
  'needs-action',
  'in-process',
  'completed',
  'failed',
  'cancelled',
] as const;
export type TaskProgress = (typeof TASK_PROGRESS)[number];

/** A day (`YYYY-MM-DD`) or a moment (ISO 8601, with its offset or `Z`). */
const when = z.union([
  z.iso.date(),
  z.iso.datetime({ offset: true }),
  // JSCalendar's LocalDateTime: a moment without zone, as it stood in the app.
  z.iso.datetime({ local: true }),
]);

const MAX_TITLE = 1000;
const MAX_DESCRIPTION = 100_000;
const MAX_TASKS = 500;

export const contractTaskSchema = z.object({
  /** The app's own id, the same each time; where people use a number (#12, ABC-12), that. */
  id: z.string().min(1).max(200),
  title: z.string().max(MAX_TITLE),
  description: z.string().max(MAX_DESCRIPTION).optional(),
  progress: z.enum(TASK_PROGRESS),
  /** The state as the app names it, shown beside ours. */
  nativeStatus: z.string().max(200).optional(),
  /** Where a person opens it in the app – https, or http inside a cell. */
  url: z.url({ protocol: /^https?$/ }).max(2000),
  start: when.optional(),
  due: when.optional(),
  /** RFC 8984 4.4.1: 0 none, 1 highest, 9 lowest. */
  priority: z.number().int().min(0).max(9).optional(),
  /** Who does it, as the app knows them; `email` matches them to people here. */
  assignees: z
    .array(z.object({ name: z.string().max(200), email: z.email().max(320).optional() }))
    .max(50)
    .optional(),
  /** The list, project or repository it stands in. */
  list: z.object({ id: z.string().min(1).max(200), name: z.string().max(200) }).optional(),
  /** When it last changed (UTC) – the version a change names. */
  updated: z.iso.datetime({ offset: true }),
});
export type ContractTask = z.infer<typeof contractTaskSchema>;

export const taskListInputSchema = z.object({
  /** Only these. */
  ids: z.array(z.string().min(1).max(200)).max(MAX_TASKS).optional(),
  /** Only those changed after this `updated`. */
  changedSince: z.iso.datetime({ offset: true }).optional(),
  /** Without completed, failed and cancelled ones. */
  openOnly: z.boolean().optional(),
  /** Of the list before: its next page. */
  cursor: z.string().min(1).max(1000).optional(),
});
export const taskListOutputSchema = z.object({
  tasks: z.array(contractTaskSchema).max(MAX_TASKS),
  /** There is more: ask again with it. */
  nextCursor: z.string().min(1).max(1000).optional(),
});

export const taskUpdateInputSchema = z.object({
  id: z.string().min(1).max(200),
  progress: z.enum(TASK_PROGRESS).optional(),
  title: z.string().trim().min(1).max(MAX_TITLE).optional(),
  description: z.string().max(MAX_DESCRIPTION).optional(),
  due: when.nullable().optional(),
  /** The `updated` it was read at: changed since, the change is refused (nothing written). */
  ifUpdated: z.iso.datetime({ offset: true }).optional(),
});
export const taskCreateInputSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE),
  description: z.string().max(MAX_DESCRIPTION).optional(),
  due: when.optional(),
  /** One of the lists its tasks name; left out: the app's own choice. */
  list: z.string().min(1).max(200).optional(),
});
/** What `tasks_update` and `tasks_create` answer: the task as it stands now. */
export const taskOutputSchema = z.object({ task: contractTaskSchema });

export const TASK_SCHEMAS = {
  list: { input: taskListInputSchema, output: taskListOutputSchema },
  update: { input: taskUpdateInputSchema, output: taskOutputSchema },
  create: { input: taskCreateInputSchema, output: taskOutputSchema },
} as const;

/** A schema as an MCP tool declares it (`inputSchema`, `outputSchema`: JSON Schema, an object). */
export function taskJsonSchema(schema: z.ZodType): {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
} {
  const { $schema: _draft, ...json } = z.toJSONSchema(schema, { io: 'input' }) as Record<
    string,
    unknown
  >;
  return json as { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

/**
 * The contract's tools among a server's (by name; through a gateway `<app>_tasks_list`): all of
 * one prefix, `null` where there is no `tasks_list` – no task source.
 */
export function taskToolsOf(
  names: readonly string[],
): ({ prefix: string } & Partial<Record<TaskToolRole, string>> & { list: string }) | null {
  const list = names.find(
    (name) => name === TASK_TOOL_NAMES.list || name.endsWith(`_${TASK_TOOL_NAMES.list}`),
  );
  if (!list) return null;
  const prefix = list.slice(0, list.length - TASK_TOOL_NAMES.list.length);
  const has = (role: TaskToolRole) => {
    const name = `${prefix}${TASK_TOOL_NAMES[role]}`;
    return names.includes(name) ? name : undefined;
  };
  return { prefix, list, update: has('update'), create: has('create') };
}

/** The first text an MCP answer carries – what an app said, or its JSON. */
export const answerText = (result: { content?: unknown }): string | undefined =>
  Array.isArray(result.content)
    ? (result.content as { type?: string; text?: string }[]).find((each) => each.type === 'text')
        ?.text
    : undefined;

/**
 * A tool's answer read as the contract says: `structuredContent`, else the JSON of its first text
 * (servers before MCP 2025-06-18). Throws with what does not fit – an app not speaking it.
 */
export function readTaskAnswer<T extends z.ZodType>(
  schema: T,
  result: { structuredContent?: unknown; content?: unknown; isError?: boolean },
): z.infer<T> {
  const text = answerText(result);
  if (result.isError) throw new Error(text || 'The app refused it.');
  let data = result.structuredContent;
  if (data === undefined && text !== undefined) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('The answer is no JSON.');
    }
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success)
    throw new Error(`The answer does not fit ${TASK_CONTRACT}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** Ours → the contract's. */
export const TODO_TO_PROGRESS: Record<TodoStatus, TaskProgress> = {
  backlog: 'needs-action',
  todo: 'needs-action',
  in_progress: 'in-process',
  done: 'completed',
  canceled: 'cancelled',
};

/** The contract's → ours: what failed is over and not done – dropped, as „Verworfen“. */
export const PROGRESS_TO_TODO: Record<TaskProgress, TodoStatus> = {
  'needs-action': 'todo',
  'in-process': 'in_progress',
  completed: 'done',
  failed: 'canceled',
  cancelled: 'canceled',
};

/** Ours (Linear's 0–4) → JSCalendar's 0–9 (RFC 5545: 1–4 high, 5 medium, 6–9 low). */
export const TODO_TO_TASK_PRIORITY: Record<TodoPriority, number> = { 0: 0, 1: 1, 2: 3, 3: 5, 4: 7 };

/** JSCalendar's 0–9 → ours: 1 urgent, 2–4 high, 5 medium, 6–9 low. */
export function todoPriorityOf(priority: number | undefined): TodoPriority {
  if (!priority || priority < 1 || priority > 9) return 0;
  if (priority === 1) return 1;
  if (priority <= 4) return 2;
  return priority === 5 ? 3 : 4;
}

/**
 * „Aufgaben“'s tasks of the other apps of a cell (`GET /app-tasks`): read as the person through
 * the cell's MCP gateway from each app that speaks the contract.
 * - `reached`: `off` – this instance reaches no other apps (no cell, or none granted);
 *   `not_signed_in` – only a browser sign-in holds what is traded for them (not the desktop app);
 *   `refused` / `unreachable` – the cell's gateway (or the login provider) turned it down or did
 *   not answer.
 * - Per app: `canChange` where it offers `tasks_update`; `error` where it could not be read –
 *   `refused` (the app or the gateway turned it down), `unreachable`, `unfit` (it answered, but
 *   not in the contract's shape).
 */
export type AppTaskError = 'refused' | 'unreachable' | 'unfit';

export interface AppTaskSource {
  /** The app's name in the cell (`vikunja`), as its tools carry it. */
  app: string;
  tasks: ContractTask[];
  canChange: boolean;
  error: AppTaskError | null;
}

export interface AppTasks {
  reached: 'yes' | 'off' | 'not_signed_in' | 'refused' | 'unreachable';
  sources: AppTaskSource[];
}

/** Changing one from „Aufgaben“: its progress, as read at `ifUpdated`. */
export const appTaskChangeSchema = z.object({
  progress: z.enum(TASK_PROGRESS),
  ifUpdated: z.iso.datetime({ offset: true }).optional(),
});
export type AppTaskChange = z.infer<typeof appTaskChangeSchema>;

/** An app's name in the cell as people say it: „vikunja“ → „Vikunja“. */
export const appTitle = (app: string) => app.charAt(0).toUpperCase() + app.slice(1);

/** „Aufgaben“'s words for the other apps not there (all of them, `reached`). */
export const APP_TASKS_SAID: Record<Exclude<AppTasks['reached'], 'yes' | 'off'>, string> = {
  not_signed_in: `Andere Apps erreicht ${PRODUCT_NAME} nur, wenn du im Browser angemeldet bist.`,
  refused: `Die anderen Apps lassen ${PRODUCT_NAME} gerade nicht hinein.`,
  unreachable: 'Die anderen Apps antworten gerade nicht.',
};

/** „Aufgaben“'s words for one app whose tasks could not be read. */
export function appTaskSaid(app: string, error: AppTaskError): string {
  const name = appTitle(app);
  return {
    refused: `${name} lässt ${PRODUCT_NAME} seine Aufgaben nicht lesen.`,
    unreachable: `${name} antwortet gerade nicht.`,
    unfit: `${name} schickt seine Aufgaben in einer Form, die ${PRODUCT_NAME} nicht liest.`,
  }[error];
}
