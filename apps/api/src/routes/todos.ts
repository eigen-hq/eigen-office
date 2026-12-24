import { Hono } from 'hono';
import {
  appTaskChangeSchema,
  milestoneChangeSchema,
  milestoneInputSchema,
  projectChangeSchema,
  projectInputSchema,
  projectPageInputSchema,
  todoChangeSchema,
  todoCommentInputSchema,
  todoDeclineSchema,
  todoInputSchema,
  todoWriteSchema,
  type AccountAuthor,
} from '@slider/shared';
import { requireOwner } from '../auth/access';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { aiLimits } from '../http/ai-limits';
import { assertWithinLimit } from '../http/rate-limit';
import { readJson } from '../http/validate';
import {
  createMilestone,
  createProject,
  createTodo,
  declineTodo,
  deleteMilestone,
  deleteProject,
  deleteTodo,
  deleteTodoComment,
  getTodo,
  listMilestones,
  listProjects,
  listTodoActivity,
  listTodos,
  newTodoAgent,
  sayOnTodo,
  sendTodoAgent,
  updateMilestone,
  updateProject,
  updateTodo,
  writeProjectPage,
} from '../services/todos';
import { writeTodo } from '../services/todo-write';
import { appTasksOf, changeAppTask } from '../services/app-tasks';

/** What a page is made with: a long text pasted, a drawing's strokes. */
const MAX_PAGE_BYTES = 8 * 1024 * 1024;

/**
 * To-dos (`services/todos.ts`): a workspace's overview (one's own and the areas' one sees), an
 * area's list, one to-do; making, changing, deleting them; a new agent for one, the agent given
 * one sent on it; the milestones they lead to; an area's projects, each with its page; the person's tasks in the
 * other apps of a cell (`services/app-tasks.ts`). Account members only.
 */
export function todoRoutes(deps: AppDeps) {
  const viewer = viewerMiddleware(deps);
  // „Losschicken“ starts an agent's run: counted as the agents' orders are.
  const asks = aiLimits(deps).chatAnswers;
  // A to-do written by the AI: counted as the AI's quick orders are.
  const writes = aiLimits(deps).aiRequests;
  const TOO_MANY = 'Zu viele Aufträge auf einmal. Bitte warte einen Moment.';
  const me = (c: { var: ViewerEnv['Variables'] }) => {
    requireOwner(c.var.viewer);
    return (c.var.viewer.author as AccountAuthor).id;
  };
  return new Hono<ViewerEnv>()
    .get('/workspaces/:workspaceId/todos', viewer, async (c) =>
      c.json(
        await listTodos(deps, me(c), c.req.param('workspaceId'), {
          areaId: c.req.query('area') || undefined,
        }),
      ),
    )
    .post('/workspaces/:workspaceId/todos', viewer, async (c) => {
      const input = await readJson(c, todoInputSchema);
      return c.json(
        await createTodo(deps, me(c), c.req.param('workspaceId'), input, { viewer: c.var.viewer }),
        201,
      );
    })
    .post('/workspaces/:workspaceId/todos/write', viewer, async (c) => {
      // ⌘↵ in the field over the list: the quick model writes it (`services/todo-write.ts`).
      const userId = me(c);
      assertWithinLimit(
        c,
        writes.hit(userId),
        'Zu viele KI-Aufträge auf einmal. Bitte warte einen Moment.',
      );
      const input = await readJson(c, todoWriteSchema);
      return c.json(await writeTodo(deps, userId, c.req.param('workspaceId'), input));
    })
    .get('/app-tasks', viewer, async (c) => c.json(await appTasksOf(deps, me(c))))
    .patch('/app-tasks/:app/:taskId', viewer, async (c) => {
      const change = await readJson(c, appTaskChangeSchema);
      return c.json(
        await changeAppTask(deps, me(c), c.req.param('app'), c.req.param('taskId'), change),
      );
    })
    .get('/todos/:todoId', viewer, async (c) =>
      c.json(await getTodo(deps, me(c), c.req.param('todoId'))),
    )
    .patch('/todos/:todoId', viewer, async (c) => {
      const change = await readJson(c, todoChangeSchema);
      return c.json(
        await updateTodo(deps, me(c), c.req.param('todoId'), change, { viewer: c.var.viewer }),
      );
    })
    .post('/todos/:todoId/decline', viewer, async (c) => {
      // Out of the „Eingang“: back to who wrote it, with the reason, or dropped.
      const { reason } = await readJson(c, todoDeclineSchema);
      return c.json(await declineTodo(deps, me(c), c.req.param('todoId'), reason));
    })
    .post('/todos/:todoId/agent', viewer, async (c) => {
      me(c);
      return c.json(await newTodoAgent(deps, c.var.viewer, c.req.param('todoId')), 201);
    })
    .post('/todos/:todoId/send', viewer, async (c) => {
      assertWithinLimit(c, asks.hit(me(c)), TOO_MANY);
      return c.json(await sendTodoAgent(deps, c.var.viewer, c.req.param('todoId')));
    })
    .delete('/todos/:todoId', viewer, async (c) => {
      await deleteTodo(deps, me(c), c.req.param('todoId'));
      return c.body(null, 204);
    })
    .get('/todos/:todoId/activity', viewer, async (c) =>
      // Its thread: comments and history, oldest first; a comment said on it, one's own deleted.
      c.json(await listTodoActivity(deps, me(c), c.req.param('todoId'))),
    )
    .post('/todos/:todoId/comments', viewer, async (c) => {
      const { body } = await readJson(c, todoCommentInputSchema);
      const userId = me(c);
      // Agents called in it (`@Agent`) set to work: they answer in the thread.
      await sayOnTodo(deps, c.var.viewer, c.req.param('todoId'), body, () =>
        assertWithinLimit(c, asks.hit(userId), TOO_MANY),
      );
      return c.json(await listTodoActivity(deps, me(c), c.req.param('todoId')), 201);
    })
    .delete('/todo-comments/:commentId', viewer, async (c) => {
      await deleteTodoComment(deps, me(c), c.req.param('commentId'));
      return c.body(null, 204);
    })
    .get('/workspaces/:workspaceId/todo-milestones', viewer, async (c) =>
      c.json(
        await listMilestones(deps, me(c), c.req.param('workspaceId'), {
          areaId: c.req.query('area') || undefined,
        }),
      ),
    )
    .post('/workspaces/:workspaceId/todo-milestones', viewer, async (c) => {
      const input = await readJson(c, milestoneInputSchema);
      return c.json(await createMilestone(deps, me(c), c.req.param('workspaceId'), input), 201);
    })
    .patch('/todo-milestones/:milestoneId', viewer, async (c) => {
      const change = await readJson(c, milestoneChangeSchema);
      return c.json(await updateMilestone(deps, me(c), c.req.param('milestoneId'), change));
    })
    .delete('/todo-milestones/:milestoneId', viewer, async (c) => {
      await deleteMilestone(deps, me(c), c.req.param('milestoneId'));
      return c.body(null, 204);
    })
    .get('/workspaces/:workspaceId/todo-projects', viewer, async (c) =>
      c.json(
        await listProjects(deps, me(c), c.req.param('workspaceId'), {
          areaId: c.req.query('area') || undefined,
        }),
      ),
    )
    .post('/workspaces/:workspaceId/todo-projects', viewer, async (c) => {
      const input = await readJson(c, projectInputSchema);
      return c.json(await createProject(deps, me(c), c.req.param('workspaceId'), input), 201);
    })
    .patch('/todo-projects/:projectId', viewer, async (c) => {
      const change = await readJson(c, projectChangeSchema);
      return c.json(await updateProject(deps, me(c), c.req.param('projectId'), change));
    })
    .post('/todo-projects/:projectId/page', viewer, async (c) => {
      // Its „Übersicht“, made by what was first typed or drawn into it.
      const { markdown } = await readJson(c, projectPageInputSchema, MAX_PAGE_BYTES);
      return c.json(await writeProjectPage(deps, me(c), c.req.param('projectId'), markdown), 201);
    })
    .delete('/todo-projects/:projectId', viewer, async (c) => {
      await deleteProject(deps, me(c), c.req.param('projectId'));
      return c.body(null, 204);
    });
}
