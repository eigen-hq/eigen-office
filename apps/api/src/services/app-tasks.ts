import {
  readTaskAnswer,
  TASK_SCHEMAS,
  taskToolsOf,
  type AppTaskChange,
  type AppTasks,
  type AppTaskSource,
  type ContractTask,
} from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import {
  AppToolsError,
  appOfTool,
  appToolsOf,
  appToolsOn,
  callAppTool,
  type AppTool,
  type AppToolResult,
} from './app-tools';

/*
 * „Aufgaben“'s tasks from the other apps of a cell (`task-contract.ts` in shared): every app whose
 * tools at the cell's MCP gateway (`app-tools.ts`) speak the task contract, read as the person –
 * live when the page asks, kept nowhere here (as a mailbox's calendars). One app that fails says
 * so in its place; the others still come.
 */

/** Pages of one app's list at most (500 tasks each). */
const MAX_PAGES = 4;

/** What reaches the apps: the gateway's, or a test's. */
export interface AppTaskReach {
  tools: () => Promise<AppTool[]>;
  call: (name: string, args: Record<string, unknown>) => Promise<AppToolResult>;
}

const reachOf = (deps: AppDeps, userId: string): AppTaskReach => ({
  tools: () => appToolsOf(deps, userId),
  call: (name, args) => callAppTool(deps, userId, name, args),
});

/** Each app's contract tools, by app – those without `tasks_list` are none. */
function sourcesIn(tools: readonly AppTool[]) {
  const byApp = new Map<string, string[]>();
  for (const tool of tools) {
    const app = appOfTool(tool.name);
    byApp.set(app, [...(byApp.get(app) ?? []), tool.name]);
  }
  return [...byApp].flatMap(([app, names]) => {
    const found = taskToolsOf(names);
    return found ? [{ app, ...found }] : [];
  });
}

/** A tool's call as `reach` makes it: a failure of the way there is said, anything else thrown. */
async function callIn(
  reach: AppTaskReach,
  name: string,
  args: Record<string, unknown>,
): Promise<AppToolResult | AppToolsError> {
  try {
    return await reach.call(name, args);
  } catch (error) {
    if (error instanceof AppToolsError) return error;
    throw error;
  }
}

/** What an app said with `isError`: its own words, cut short. */
const wordsOf = (result: AppToolResult) =>
  result.content
    .flatMap((part) =>
      part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join(' ')
    .trim()
    .slice(0, 300);

/** The cell's gateway turning a change down or silent, for the person. */
function gatewayRefusal(error: AppToolsError, whom: string): ApiError {
  if (error.code === 'unreachable')
    return new ApiError(502, 'source_unreachable', `${whom} antwortet gerade nicht.`);
  return new ApiError(
    403,
    'forbidden',
    error.code === 'not_signed_in'
      ? 'Andere Apps erreicht Eigen Office nur, wenn du im Browser angemeldet bist.'
      : `${whom} lässt Eigen Office gerade nicht hinein.`,
  );
}

/** Whether a task links into `origin`: one of this instance's own, come back through the gateway. */
const linksInto = (task: ContractTask, origin: string) => {
  try {
    return new URL(task.url).origin === origin;
  } catch {
    return false;
  }
};

/**
 * Every task of each app that speaks the contract, as `reach` sees them – but this instance's own
 * (`self`, its origin): granted to itself, its to-dos would come back as „another app“. Known by
 * where they link, not by the app's name in the cell, which the cell chooses.
 */
export async function collectAppTasks(reach: AppTaskReach, self?: string): Promise<AppTasks> {
  let tools: AppTool[];
  try {
    tools = await reach.tools();
  } catch (error) {
    if (error instanceof AppToolsError) return { reached: error.code, sources: [] };
    throw error;
  }
  const sources = await Promise.all(
    sourcesIn(tools).map(async (source): Promise<AppTaskSource> => {
      const tasks: ContractTask[] = [];
      const failed = (error: AppTaskSource['error']): AppTaskSource => ({
        app: source.app,
        tasks: [],
        canChange: false,
        error,
      });
      let cursor: string | undefined;
      let pages = 0;
      do {
        const answer = await callIn(reach, source.list, cursor ? { cursor } : {});
        if (answer instanceof AppToolsError)
          return failed(answer.code === 'unreachable' ? 'unreachable' : 'refused');
        if (answer.isError) return failed('refused');
        let page;
        try {
          page = readTaskAnswer(TASK_SCHEMAS.list.output, answer);
        } catch {
          return failed('unfit');
        }
        tasks.push(...page.tasks);
        cursor = page.nextCursor;
        pages += 1;
      } while (cursor && pages < MAX_PAGES);
      return { app: source.app, tasks, canChange: Boolean(source.update), error: null };
    }),
  );
  const others = self
    ? sources.filter((source) => !source.tasks.some((task) => linksInto(task, self)))
    : sources;
  return { reached: 'yes', sources: others.sort((a, b) => a.app.localeCompare(b.app)) };
}

/** Changes one task's progress in its app; refused there, the app's own words come back. */
export async function changeAppTaskIn(
  reach: AppTaskReach,
  app: string,
  taskId: string,
  change: AppTaskChange,
): Promise<ContractTask> {
  let tools: AppTool[];
  try {
    tools = await reach.tools();
  } catch (error) {
    if (error instanceof AppToolsError) throw gatewayRefusal(error, 'Die anderen Apps');
    throw error;
  }
  const source = sourcesIn(tools).find((each) => each.app === app);
  if (!source?.update)
    throw new ApiError(404, 'not_found', 'Diese App lässt Aufgaben von hier aus nicht ändern.');
  const answer = await callIn(reach, source.update, { id: taskId, ...change });
  if (answer instanceof AppToolsError) throw gatewayRefusal(answer, 'Die App');
  // What the app said (changed there since, no right to it) is for the person.
  if (answer.isError)
    throw new ApiError(
      403,
      'forbidden',
      `Die App hat die Änderung abgelehnt${wordsOf(answer) ? `: ${wordsOf(answer)}` : '.'}`,
    );
  try {
    return readTaskAnswer(TASK_SCHEMAS.update.output, answer).task;
  } catch {
    throw new ApiError(502, 'source_unreachable', 'Die App antwortet nicht so, wie verabredet.');
  }
}

/** „Aufgaben“'s other apps for `userId`: none where this instance reaches no other apps. */
export async function appTasksOf(deps: AppDeps, userId: string): Promise<AppTasks> {
  if (!appToolsOn(deps)) return { reached: 'off', sources: [] };
  return collectAppTasks(reachOf(deps, userId), new URL(deps.config.webOrigin).origin);
}

export async function changeAppTask(
  deps: AppDeps,
  userId: string,
  app: string,
  taskId: string,
  change: AppTaskChange,
): Promise<ContractTask> {
  if (!appToolsOn(deps)) throw new ApiError(404, 'not_found', 'Keine anderen Apps verbunden.');
  return changeAppTaskIn(reachOf(deps, userId), app, taskId, change);
}
