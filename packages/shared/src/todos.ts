/**
 * To-dos – a workspace's tasks, as Linear's issues at their simplest: a title, words to it, a
 * status, a priority, who does it, from when and by when, the milestone it leads to. One's own
 * (only one sees them) or an area's (whoever sees the area) – an area's list is its project plan
 * („Standard“) beside the projects made in it, each with its milestones and dates on a timeline
 * („Zeitplan“). Read and changed by agents as the person
 * they work for may.
 */
import { z } from 'zod';
import { MAX_ATTACHMENTS, type Attachment } from './attachments';
import type { Author } from './model';

export const TODO_STATUSES = ['backlog', 'todo', 'in_progress', 'done', 'canceled'] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

/** Open: still to be done (not done, not dropped). */
export const isOpenTodo = (status: TodoStatus) => status !== 'done' && status !== 'canceled';

export const TODO_STATUS_LABELS: Record<TodoStatus, string> = {
  backlog: 'Backlog',
  todo: 'Zu tun',
  in_progress: 'In Arbeit',
  done: 'Erledigt',
  canceled: 'Verworfen',
};

/** Linear's numbers: 0 none, 1 urgent, 2 high, 3 medium, 4 low. */
export const TODO_PRIORITIES = [0, 1, 2, 3, 4] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export const TODO_PRIORITY_LABELS: Record<TodoPriority, string> = {
  0: 'Keine Priorität',
  1: 'Dringend',
  2: 'Hoch',
  3: 'Mittel',
  4: 'Niedrig',
};

/**
 * Where a to-do came from, opened from it: a mail conversation (its „Zu tun“), or a message of a
 * chat („Als Aufgabe festlegen“) – `threadId`: it stands in the thread under that one.
 */
export type TodoSource =
  | { kind: 'mail'; threadId: string; url?: string; label?: string }
  | { kind: 'message'; channelId: string; messageId: string; threadId?: string };

export const MAX_TODO_TITLE = 300;
export const MAX_TODO_DESCRIPTION = 20_000;
export const MAX_MILESTONE_NAME = 120;
export const MAX_PROJECT_NAME = 120;
/** As many as one to-do waits on – a plan's worth. */
export const MAX_BLOCKED_BY = 50;
/** As many as do one to-do together. */
export const MAX_ASSIGNEES = 50;

/**
 * An area's to-dos stand in projects: the area's own one – „Standard“, every to-do without a
 * project (`projectId` null) – and those made beside it, each with its own to-dos, milestones and
 * timeline. One's own to-dos have none.
 */
export const DEFAULT_PROJECT_NAME = 'Standard';
/** Its former name, still read as it (by agents and apps naming it). */
export const LEGACY_DEFAULT_PROJECT_NAME = 'Allgemein';

/** A project of an area: a plan of its own beside the area's „Standard“. */
export interface TodoProject {
  id: string;
  workspaceId: string;
  /** `null`: one's own (beside one's own „Standard“). */
  areaId: string | null;
  name: string;
  /** Its page („Übersicht“) among the place's pages; `null`: nobody wrote it yet. */
  pageId: string | null;
  canEdit: boolean;
  createdAt: string;
}

/** `id`: the app's own – sent again, the first answer lost, the one there is answered. */
const madeIdShape = { id: z.uuid().optional() };

export const projectInputSchema = z.object({
  ...madeIdShape,
  name: z.string().trim().min(1).max(MAX_PROJECT_NAME),
  /** `null` or none: one's own. */
  areaId: z.string().min(1).max(100).nullish(),
});
export type ProjectInput = z.infer<typeof projectInputSchema>;

export const projectChangeSchema = z.object({
  name: z.string().trim().min(1).max(MAX_PROJECT_NAME),
});
export type ProjectChange = z.infer<typeof projectChangeSchema>;

/** What a project's page is made with: the first words typed into it, as Markdown. */
export const projectPageInputSchema = z.object({
  /** The page's, the app's own: made again after a lost answer, it is there once. */
  id: z.uuid().optional(),
  markdown: z.string(),
});

/**
 * A milestone – a point a place's to-dos lead to, by a date: one's own or an area's, as the
 * to-dos in it (a to-do takes only a milestone of its own place).
 */
export interface TodoMilestone {
  id: string;
  workspaceId: string;
  areaId: string | null;
  /** Of one of the area's projects; `null`: its „Standard“ (or one's own). */
  projectId: string | null;
  name: string;
  /** `YYYY-MM-DD`: when it is to be reached. */
  dueOn: string | null;
  canEdit: boolean;
  createdAt: string;
}

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

export const milestoneInputSchema = z.object({
  ...madeIdShape,
  name: z.string().trim().min(1).max(MAX_MILESTONE_NAME),
  areaId: z.string().min(1).max(100).nullable().optional(),
  /** One of the area's projects; none: its „Standard“. */
  projectId: z.string().min(1).max(100).nullable().optional(),
  dueOn: day.optional(),
});
export type MilestoneInput = z.infer<typeof milestoneInputSchema>;

export const milestoneChangeSchema = z
  .object({ name: z.string().trim().min(1).max(MAX_MILESTONE_NAME), dueOn: day })
  .partial();
export type MilestoneChange = z.infer<typeof milestoneChangeSchema>;

export interface Todo {
  id: string;
  workspaceId: string;
  /** In an area – its people's; `null`: one's own. */
  areaId: string | null;
  /** The area's project it stands in; `null`: the area's „Standard“ (or one's own). */
  project: { id: string; name: string } | null;
  /** Counted per workspace: „#12“. */
  number: number;
  title: string;
  description: string;
  /** An AI wrote (in) the description: its addresses stay plain links. */
  plainLinks?: boolean;
  /** Files put on it, in their order. */
  attachments?: Attachment[];
  status: TodoStatus;
  priority: TodoPriority;
  /** Who does it, in the order they were put on it; none: nobody. */
  assignees: Author[];
  /** An agent given it: once sent, it works on it as the one who sent it may (running: the agents' list). */
  assigneeAgent: { id: string; title: string } | null;
  /** `YYYY-MM-DD`: when work on it begins – its bar's start on the timeline. */
  startOn: string | null;
  /** `YYYY-MM-DD`. */
  dueOn: string | null;
  /** The milestone it leads to – one of its place's. */
  milestone: { id: string; name: string; dueOn: string | null } | null;
  /** Its place among its milestone's on the timeline, lowest first – moved there by hand. */
  position: number;
  /**
   * The to-dos it waits on („Wartet auf“) – of its own place, ids: it is to start once they are
   * done. The timeline marks it red where it starts before one of them is due.
   */
  blockedBy: string[];
  source: TodoSource | null;
  createdBy: Author | null;
  /** Written by an agent: its name. */
  agent: { id: string; title: string } | null;
  /** Whether the caller may change it (an area they only view: not). */
  canEdit: boolean;
  /** A sub-task of that one (of its place), `MAX_TODO_LEVELS` deep in all. What it does not say itself is that one's (`followsParent`). */
  parentId: string | null;
  /**
   * In the „Eingang“ (Linear's triage) until taken in or declined: made by an agent, or by
   * someone for another.
   */
  triage: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const todoFields = {
  title: z.string().trim().min(1).max(MAX_TODO_TITLE),
  description: z.string().max(MAX_TODO_DESCRIPTION),
  areaId: z.string().min(1).max(100).nullable(),
  /** One of its area's projects; `null`: the area's „Standard“. Moved to another area, it leaves it. */
  projectId: z.string().min(1).max(100).nullable(),
  status: z.enum(TODO_STATUSES),
  priority: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  /** Who does it, as it should stand; empty: nobody. */
  assigneeIds: z.array(z.string().min(1).max(100)).max(MAX_ASSIGNEES),
  /** Gives it to that agent – it starts nothing. */
  assigneeAgentId: z.string().min(1).max(100).nullable(),
  startOn: day,
  dueOn: day,
  /** One of its place's milestones; moved to another place, it leaves it. */
  milestoneId: z.string().min(1).max(100).nullable(),
  /** A sub-task of that to-do (of its place); `null`: stands alone. */
  parentId: z.string().min(1).max(100).nullable(),
};

export const todoInputSchema = z.object({
  ...z.object(todoFields).partial().shape,
  title: todoFields.title,
  /** Files put up for it (ids, the writer's own uploads or Cloud files pointed to): taken with it. */
  attachments: z.array(z.string().min(1).max(100)).max(MAX_ATTACHMENTS).optional(),
  source: z
    .object({
      kind: z.literal('mail'),
      threadId: z.string().min(1).max(100),
      // https only: shown to the area as „Öffnen“, followed by agents – never javascript:, data:.
      url: z
        .string()
        .url()
        .max(2000)
        .refine((each) => each.startsWith('https://'), { message: 'Nur https-Links.' })
        .optional(),
      label: z.string().max(200).optional(),
    })
    .nullable()
    .optional(),
});
export type TodoInput = z.infer<typeof todoInputSchema>;
/** Made in the app: under an id of its making – sent again, it is there once (`chatSendSchema`). */
export const todoCreateSchema = todoInputSchema.extend({ id: z.uuid().optional() });

/**
 * A change: any of the fields; `areaId` moves it (to one's own: `null`) – and drops what it waits
 * on and what waits on it (a place's to-dos wait on each other alone).
 */
export const todoChangeSchema = z
  .object({
    ...todoFields,
    /**
     * Its place among its milestone's (between its neighbours'); none while put into another
     * milestone or place: last.
     */
    position: z.number().finite(),
    /** What it waits on as it should stand (to-dos of its place): itself or a loop is refused. */
    blockedBy: z.array(z.string().min(1).max(100)).max(MAX_BLOCKED_BY),
    /** Its files as they should stand (ids): new ones are taken (`attachments`), left out go. */
    attachments: z.array(z.string().min(1).max(100)).max(MAX_ATTACHMENTS),
    /** Taken in from the „Eingang“; `true`: back into it (a decline undone). */
    triage: z.boolean(),
  })
  .partial();
export type TodoChange = z.infer<typeof todoChangeSchema>;

/** Taken in: planned, not begun (the user, 2026-12-24). */
export const TAKEN_IN = { triage: false, status: 'backlog' } as const satisfies TodoChange;

const isAssigned = (todo: Pick<Todo, 'assignees'>, userId: string) =>
  todo.assignees.some((each) => each.id === userId);

/**
 * Whose „Eingang“ it waits in: theirs it is given to, else everyone's who sees it. Taken in by one
 * of several, it is for all of them.
 */
export const waitsFor = (todo: Pick<Todo, 'triage' | 'assignees'>, userId: string) =>
  todo.triage && (todo.assignees.length === 0 || isAssigned(todo, userId));

/**
 * Whether it stands in the „Eingang“ one sees, its mark violet: one's own (`waitsFor`) and what
 * waits for another (the user, 2026-12-28) – that one only while open: done or dropped before it
 * was taken in, it waits no more.
 */
export const inInbox = (todo: Pick<Todo, 'triage' | 'assignees' | 'status'>, userId: string) =>
  waitsFor(todo, userId) || (todo.triage && isOpenTodo(todo.status));

/**
 * In the „Archiv“ (the user, 2026-12-28): done or dropped `days` ago or longer. Reckoned from
 * `completedAt`, no status of its own – opened again it is out of it by itself.
 */
export const isArchivedTodo = (
  todo: Pick<Todo, 'status' | 'completedAt'>,
  days: number,
  now = Date.now(),
): boolean =>
  !isOpenTodo(todo.status) &&
  todo.completedAt !== null &&
  Date.parse(todo.completedAt) <= now - days * 86_400_000;

/** Declined by one of several, it stays the others': only that one no longer does it. */
export const staysWithOthers = (todo: Pick<Todo, 'assignees'>, userId: string) =>
  todo.assignees.length > 1 && isAssigned(todo, userId);

/** How many wait in one's „Eingang“ – „Aufgaben“'s count. */
export const waitingTodos = (
  todos: readonly Pick<Todo, 'triage' | 'assignees'>[],
  userId: string,
): number => todos.filter((todo) => waitsFor(todo, userId)).length;

/**
 * Whom a to-do declined by `userId` goes back to: the person who wrote it, into their „Eingang“
 * with the reason (the user, 2026-12-24). `null` – an agent wrote it, it is one's own or with its
 * writer already –: it is dropped („Verworfen“), unless others do it too (`staysWithOthers`).
 * One's own (no area) too, whoever wrote the message it came from: nobody else sees it.
 */
export const declinedTo = (
  todo: Pick<Todo, 'agent' | 'areaId' | 'createdBy' | 'assignees'>,
  userId: string,
): Author | null =>
  !todo.agent &&
  todo.areaId &&
  todo.createdBy &&
  todo.createdBy.id !== userId &&
  !isAssigned(todo, todo.createdBy.id) &&
  !staysWithOthers(todo, userId)
    ? todo.createdBy
    : null;

/** What a to-do's field says: a value, or who does it (ids). */
type Said = string | number | readonly string[] | null | undefined;

/**
 * How deep to-dos stand under each other, the one on top counted – epic, story, task, sub-task
 * (the user, 2026-12-31).
 */
export const MAX_TODO_LEVELS = 4;

/** Whether two values of a field say the same – people in whatever order. */
export const saysSame = (a: Said, b: Said): boolean =>
  typeof a === 'object' && typeof b === 'object' && a && b
    ? a.length === b.length && a.every((id) => b.includes(id))
    : a === b;

/**
 * Whether a sub-task's field goes along as its to-do's changes (the user, 2026-12-26): nothing set
 * on it (none, priority 0), or still what its to-do had `before`. Set to something else, it stays.
 * So who does it, priority, start, due day, project and milestone; where it stands always does.
 * Status, words, files, what it waits on and its agent (given by who may) are its own.
 */
export const followsParent = (own: Said, before: Said): boolean =>
  !own || (typeof own === 'object' && own.length === 0) || saysSame(own, before);

/** Declined: why – needed where it goes back to who wrote it. */
export const todoDeclineSchema = z.object({
  /** The app's own: declined again after a lost answer, it was once. */
  id: z.uuid().optional(),
  reason: z.string().trim().max(2_000).optional(),
});

/** What a to-do's history tells of („hat den Status auf Erledigt gesetzt“). */
export type TodoEventField =
  'status' | 'priority' | 'assignee' | 'due' | 'project' | 'area' | 'parent' | 'triage';

export const MAX_TODO_COMMENT = 10_000;
export const todoCommentInputSchema = z.object({
  ...madeIdShape,
  body: z.string().trim().min(1).max(MAX_TODO_COMMENT),
});

/**
 * A to-do's thread, oldest first: what was said on it and what was changed on it, by whom. Of a
 * change the values before and after – a status, a priority (as a number), a day, or the name of
 * the person, project or area (`null`: none – no one, „Standard“, one's own).
 */
export type TodoActivity =
  | {
      kind: 'comment';
      id: string;
      author: Author | null;
      /** Written by an agent for its author. */
      agent: { id: string; title: string } | null;
      body: string;
      /** One's own: one may delete it. */
      mine: boolean;
      createdAt: string;
    }
  | {
      kind: 'event';
      id: string;
      actor: Author | null;
      agent: { id: string; title: string } | null;
      field: TodoEventField;
      from: string | null;
      to: string | null;
      createdAt: string;
    };
