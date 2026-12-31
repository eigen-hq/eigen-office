import { and, eq, gte, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  CloudAgentDetail,
  CloudAgentSummary,
  CloudArea,
  CloudHome,
  CloudNode,
  PeoplePictures,
  ChatEvent,
  ChatHome,
  ChatMessage,
  Todo,
  TodoActivity,
  TodoMilestone,
  TodoProject,
  WorkspaceRole,
} from '@slider/shared';
import {
  PROGRESS_TO_TODO,
  TAKEN_IN,
  readTaskAnswer,
  TASK_SCHEMAS,
  taskToolsOf,
  inInbox,
  isArchivedTodo,
  waitsFor,
} from '@slider/shared';
import { createCanvas } from '@napi-rs/canvas';
import JSZip from 'jszip';
import {
  cloudAgents,
  cloudNodes,
  headCovers,
  integrationKeys,
  todoComments,
  todoMilestones,
  todoProjects,
  todos,
  chatScheduled,
} from '../src/db/schema';
import { trashNodes } from '../src/services/cloud';
import { openAgentChat } from '../src/services/agent-chats';
import { SEALED_PREFIX } from '../src/crypto/content-crypto';
import { APP_TOOLS, runAppTool } from '../src/services/mcp-cloud';
import { changeAppTaskIn, collectAppTasks } from '../src/services/app-tasks';
import { AppToolsError } from '../src/services/app-tools';
import { chatLive } from '../src/services/chat';
import { sendDueScheduled } from '../src/services/chat-scheduled';
import { addMember, createTestContext, ok, uploadAttachment, type TestContext } from './helpers';

let ctx: TestContext;
/** The AI service: never the real one – set once the app stands, it would be asked. */
let askAi: (init?: RequestInit) => Response;
beforeEach(async () => {
  askAi = () => new Response(null, { status: 503 });
  ctx = await createTestContext({ aiFetch: (_url, init) => Promise.resolve(askAi(init)) });
});
afterEach(() => ctx.cleanup());

const member = (name: string, role: WorkspaceRole) => addMember(ctx, name, role);
const send = (method: string, url: string, json?: unknown, cookie?: string) =>
  ctx.request(`/api${url}`, { method, ...(json === undefined ? {} : { json }), cookie });
const list = (query = '', cookie?: string) =>
  ok<Todo[]>(send('GET', `/workspaces/${ctx.workspaceId}/todos${query}`, undefined, cookie));
const make = (input: object, cookie?: string) =>
  ok<Todo>(send('POST', `/workspaces/${ctx.workspaceId}/todos`, input, cookie), 201);

describe('To-dos', () => {
  it('keeps one’s own to oneself, an area’s to who sees it, numbers them, gives them to agents by scope and says it live', async () => {
    const anna = await member('Anna Lenz', 'member');
    const vera = await member('Vera Blum', 'viewer');
    const sales = await ok<CloudArea>(
      send('POST', `/workspaces/${ctx.workspaceId}/cloud/areas`, {
        name: 'Vertrieb',
        color: 'cyan',
      }),
      201,
    );
    const secret = await ok<CloudArea>(
      send('POST', `/workspaces/${ctx.workspaceId}/cloud/areas`, {
        name: 'Geheim',
        color: 'red',
        visibility: 'members',
      }),
      201,
    );
    const heard: ChatEvent[] = [];
    const leave = chatLive.join(ctx.workspaceId, anna.user.id, (event) => heard.push(event));

    // One's own: only oneself sees it, only oneself does it; numbered per workspace.
    const mine = await make({ title: '  Steuer machen ', priority: 2 });
    expect(mine).toMatchObject({
      number: 1,
      title: 'Steuer machen',
      status: 'todo',
      areaId: null,
      canEdit: true,
      createdBy: { id: ctx.ownerId },
    });
    expect(
      (
        await send('POST', `/workspaces/${ctx.workspaceId}/todos`, {
          title: 'X',
          assigneeIds: [anna.user.id],
        })
      ).status,
    ).toBe(400);
    // Sent twice under the app's id (the first answer lost on the way): there once, the second
    // answered with it; another's id says nothing of theirs.
    const onceId = crypto.randomUUID();
    const once = { title: 'Einmal', id: onceId };
    const twice = [await make(once), await make(once)];
    expect(twice.map((each) => [each.id, each.number])).toEqual([
      [onceId, 2],
      [onceId, 2],
    ]);
    expect(
      (await send('POST', `/workspaces/${ctx.workspaceId}/todos`, once, anna.cookie)).status,
    ).toBe(404);
    await ok(send('DELETE', `/todos/${onceId}`), 204);
    // A source is one's own mail, its link https only.
    for (const source of [
      { kind: 'mail', threadId: 'x', url: 'javascript:alert(1)' },
      { kind: 'mail', threadId: 'not-mine' },
    ])
      expect(
        (await send('POST', `/workspaces/${ctx.workspaceId}/todos`, { title: 'X', source })).status,
      ).toBe(400);
    expect((await send('GET', `/todos/${mine.id}`, undefined, anna.cookie)).status).toBe(404);
    expect(await list('', anna.cookie)).toEqual([]);
    expect(heard).toEqual([]);
    // Title and words sealed at rest.
    const [stored] = await ctx.deps.db
      .select({ raw: sql<string>`${todos.title}` })
      .from(todos)
      .where(eq(todos.id, mine.id));
    expect(stored?.raw.startsWith(SEALED_PREFIX)).toBe(true);

    // An area's: whoever sees the area – live; a viewer reads, does not change; a closed
    // area's stays with its people; someone who does not see it cannot be given it.
    const offer = await make({
      title: 'Angebot Acme',
      areaId: sales.id,
      assigneeIds: [anna.user.id],
      dueOn: '2026-12-01',
    });
    expect(offer).toMatchObject({
      number: 2,
      assignees: [{ id: anna.user.id }],
      dueOn: '2026-12-01',
    });
    expect(heard).toEqual([{ type: 'todos' }]);
    await make({ title: 'Geheimplan', areaId: secret.id });
    expect((await list('', anna.cookie)).map((one) => one.title)).toEqual(['Angebot Acme']);
    expect(
      (
        await send(
          'GET',
          `/workspaces/${ctx.workspaceId}/todos?area=${secret.id}`,
          undefined,
          anna.cookie,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await send('POST', `/workspaces/${ctx.workspaceId}/todos`, {
          title: 'Y',
          areaId: secret.id,
          assigneeIds: [anna.user.id],
        })
      ).status,
    ).toBe(400);
    const verasView = await ok<Todo>(send('GET', `/todos/${offer.id}`, undefined, vera.cookie));
    expect(verasView.canEdit).toBe(false);
    expect(
      (await send('PATCH', `/todos/${offer.id}`, { status: 'done' }, vera.cookie)).status,
    ).toBe(403);
    expect(
      (
        await send(
          'POST',
          `/workspaces/${ctx.workspaceId}/todos`,
          { title: 'Z', areaId: sales.id },
          vera.cookie,
        )
      ).status,
    ).toBe(403);

    // Linear's order: in progress, to do, backlog, then done; urgent first, none last.
    await make({ title: 'Dringend', areaId: sales.id, priority: 1 });
    await make({ title: 'Später', areaId: sales.id, status: 'backlog' });
    const started = await ok<Todo>(
      send('PATCH', `/todos/${offer.id}`, { status: 'in_progress' }, anna.cookie),
    );
    expect(started.completedAt).toBeNull();
    expect((await list(`?area=${sales.id}`)).map((one) => one.title)).toEqual([
      'Angebot Acme',
      'Dringend',
      'Später',
    ]);
    const done = await ok<Todo>(
      send('PATCH', `/todos/${offer.id}`, { status: 'done' }, anna.cookie),
    );
    expect(done.completedAt).toEqual(expect.any(String));
    expect((await list(`?area=${sales.id}`)).at(-1)?.title).toBe('Angebot Acme');
    // Finished so many days ago it is in the „Archiv“ – open again not, whenever it was finished.
    const finishedAt = Date.parse(done.completedAt!);
    const after = (days: number) => finishedAt + days * 86_400_000;
    expect(isArchivedTodo(done, 14, after(14))).toBe(true);
    expect(isArchivedTodo(done, 14, after(14) - 1)).toBe(false);
    expect(isArchivedTodo(done, 7, after(8))).toBe(true);
    expect(isArchivedTodo({ ...done, status: 'todo' }, 14, after(30))).toBe(false);
    // However many are finished after it, an open one stays in the list: only those are cut.
    const finishedLater = new Date(Date.now() + 60_000);
    await ctx.deps.db.insert(todos).values(
      Array.from({ length: 2001 }, (_, index) => ({
        id: crypto.randomUUID(),
        workspaceId: ctx.workspaceId,
        ownerId: ctx.ownerId,
        number: 10_000 + index,
        title: 'Alt',
        description: '',
        status: 'done' as const,
        completedAt: finishedLater,
        updatedAt: finishedLater,
      })),
    );
    const many = await list();
    expect(many.some((one) => one.id === mine.id)).toBe(true);
    expect(many.filter((one) => one.status === 'done')).toHaveLength(2000);
    await ctx.deps.db.delete(todos).where(gte(todos.number, 10_000));
    // Moved to one's own, the one doing it goes when they would not see it.
    const moved = await ok<Todo>(send('PATCH', `/todos/${offer.id}`, { areaId: null }));
    expect(moved).toMatchObject({ areaId: null, assignees: [] });
    expect((await send('GET', `/todos/${offer.id}`, undefined, anna.cookie)).status).toBe(404);

    // Agents: one's own to-do only to one's own private agent; an area's also to one shared there.
    // Giving it starts nothing: agents do nothing by themselves.
    const agent = async (userId: string, shared: boolean, areaId: string | null) => {
      const agentId = crypto.randomUUID();
      await ctx.deps.db.insert(cloudAgents).values({
        id: agentId,
        workspaceId: ctx.workspaceId,
        userId,
        title: shared ? 'Vertriebsagent' : 'Mein Agent',
        shared,
        areaId,
      });
      await openAgentChat(
        ctx.deps.db,
        { id: agentId, workspaceId: ctx.workspaceId },
        { id: agentId, userId, at: ctx.deps.clock.now() },
      );
      return agentId;
    };
    const salesAgent = await agent(anna.user.id, true, sales.id);
    const own = await agent(ctx.ownerId, false, null);
    expect((await send('PATCH', `/todos/${mine.id}`, { assigneeAgentId: salesAgent })).status).toBe(
      400,
    );
    await ok(send('PATCH', `/todos/${mine.id}`, { assigneeAgentId: own }));
    expect((await ok<Todo>(send('GET', `/todos/${mine.id}`))).assigneeAgent?.id).toBe(own);
    const say = (todoId: string, body: string, cookie?: string) =>
      send('POST', `/todos/${todoId}/comments`, { body }, cookie);
    const comments = async (todoId: string) =>
      (await ok<TodoActivity[]>(send('GET', `/todos/${todoId}/activity`))).flatMap((each) =>
        each.kind === 'comment' ? [[each.agent?.title ?? each.author?.name, each.body]] : [],
      );
    // Named in the thread it is only named: the comment stands, nothing answers.
    const calling = { id: crypto.randomUUID(), body: '@Agent los' };
    // Twice, the first answer lost: it stands once.
    for (let i = 0; i < 2; i++) await ok(send('POST', `/todos/${mine.id}/comments`, calling), 201);
    const plan2 = await make({
      title: 'Präsentation bauen',
      areaId: sales.id,
      description: 'Für Acme.',
    });
    const given = await ok<Todo>(
      send('PATCH', `/todos/${plan2.id}`, { assigneeAgentId: salesAgent }),
    );
    expect(given).toMatchObject({
      status: 'todo',
      assigneeAgent: { id: salesAgent, title: 'Vertriebsagent' },
    });
    // Who only views the area gives it nobody.
    expect(
      (await send('PATCH', `/todos/${plan2.id}`, { assigneeAgentId: null }, vera.cookie)).status,
    ).toBe(403);
    await ok(say(plan2.id, '@Agent was kostet es?'), 201);
    await ctx.deps.background?.idle();
    expect((await comments(mine.id)).map(([, body]) => body)).toEqual(['@Agent los']);
    expect((await comments(plan2.id)).map(([, body]) => body)).toEqual(['@Agent was kostet es?']);
    expect((await ok<Todo>(send('GET', `/todos/${plan2.id}`))).status).toBe('todo');
    // What an agent wrote before stands as the agent's; its order from a to-do is called as that.
    await ctx.deps.db.insert(todoComments).values({
      id: crypto.randomUUID(),
      todoId: plan2.id,
      authorId: ctx.ownerId,
      authorAgentId: salesAgent,
      body: 'Folien stehen.',
      createdAt: new Date(ctx.deps.clock.now().getTime() + 1000),
    });
    expect((await comments(plan2.id)).at(-1)).toEqual(['Vertriebsagent', 'Folien stehen.']);
    const order = await openAgentChat(
      ctx.deps.db,
      { id: salesAgent, workspaceId: ctx.workspaceId },
      {
        userId: ctx.ownerId,
        at: ctx.deps.clock.now(),
        title: 'Präsentation bauen',
        from: { kind: 'todo', todoId: plan2.id, number: plan2.number },
      },
    );
    const seen = await ok<CloudAgentSummary[]>(
      send('GET', `/workspaces/${ctx.workspaceId}/cloud/agents`),
    );
    expect(seen.find((each) => each.id === salesAgent)?.orders).toMatchObject([
      {
        id: order.id,
        title: 'Präsentation bauen',
        from: { kind: 'todo', todoId: plan2.id, number: plan2.number },
      },
    ]);
    await ok(send('PATCH', `/todos/${plan2.id}`, { status: 'done' }));
    // The area's standing agent: made once, called as the area by who shows it; who only views the
    // area makes none.
    const standing = (cookie?: string) =>
      send(
        'POST',
        `/workspaces/${ctx.workspaceId}/cloud/agents/standing`,
        { areaId: sales.id },
        cookie,
      );
    expect((await standing(vera.cookie)).status).toBe(403);
    const ofSales = await ok<CloudAgentDetail>(standing());
    expect(ofSales).toMatchObject({ standing: 'area', named: false, shared: true, orders: [] });
    expect((await ok<CloudAgentDetail>(standing())).id).toBe(ofSales.id);
    // Known before it was made (its picture is drawn by it).
    const home = await ok<CloudHome>(send('GET', `/workspaces/${ctx.workspaceId}/cloud`));
    expect(home.agentIds[sales.id]).toBe(ofSales.id);
    // In the side bars called as its area too.
    const bars = await ok<ChatHome>(send('GET', `/workspaces/${ctx.workspaceId}/chat`));
    expect(bars.agents.find((one) => one.id === ofSales.id)?.title).toBe(sales.name);
    // A picture of its own, set by its owner: who sees the agent sees it, a private one's only its
    // owner; replaced or deleted, or its agent gone, the file goes.
    const png = new Uint8Array(await createCanvas(40, 80).encode('png'));
    const putPicture = (id: string, bytes = png, cookie?: string) => {
      const body = new FormData();
      body.append('file', new File([bytes], 'bild.png'));
      return ctx.request(`/api/cloud/agents/${id}/picture`, { method: 'PUT', body, cookie });
    };
    const pictures = (cookie?: string) =>
      ok<PeoplePictures>(send('GET', '/people/pictures', undefined, cookie));
    const blobs = async () =>
      (await ctx.deps.db.select().from(headCovers))
        .filter((row) => row.head.startsWith('agent:'))
        .map((row) => (row.cover as { key: string }).key);
    expect((await putPicture(ofSales.id, png, vera.cookie)).status).toBe(403);
    expect((await putPicture(ofSales.id, new TextEncoder().encode('kein Bild'))).status).toBe(400);
    const { url } = await ok<{ url: string }>(putPicture(ofSales.id));
    expect((await ctx.request(url)).headers.get('content-type')).toBe('image/jpeg');
    const [first] = await blobs();
    const alone = await ok<CloudAgentDetail>(
      send('POST', `/workspaces/${ctx.workspaceId}/cloud/agents/own`),
    );
    await ok(putPicture(alone.id));
    expect(Object.keys(await pictures()).sort()).toEqual([alone.id, ofSales.id].sort());
    expect(Object.keys(await pictures(vera.cookie))).toEqual([ofSales.id]);
    await ok(putPicture(ofSales.id));
    expect(await ctx.deps.storage.get(first!)).toBeNull();
    const kept = await blobs();
    await ok(send('DELETE', `/cloud/agents/${ofSales.id}/picture`), 204);
    await ok(send('DELETE', `/cloud/agents/${alone.id}`), 204);
    expect(await blobs()).toEqual([]);
    for (const key of kept) expect(await ctx.deps.storage.get(key)).toBeNull();
    expect(await pictures()).toEqual({});
    // One made by its name belongs to no area and is its maker's alone.
    const booking = await ok<CloudAgentDetail>(
      send('POST', `/workspaces/${ctx.workspaceId}/cloud/agents/named`, { title: 'Buchhaltung' }),
      201,
    );
    expect(booking).toMatchObject({
      title: 'Buchhaltung',
      named: true,
      shared: false,
      areaId: null,
    });
    expect((await send('GET', `/cloud/agents/${booking.id}`, undefined, vera.cookie)).status).toBe(
      404,
    );
    await ok(send('DELETE', `/cloud/agents/${booking.id}`), 204);
    // „Neuer Agent“: one's own, plainly „Agent“, in its area, given it – nothing runs.
    const fresh = await ok<Todo>(send('POST', `/todos/${plan2.id}/agent`), 201);
    expect(fresh.assigneeAgent).toMatchObject({ title: 'Agent' });
    const [made] = await ctx.deps.db
      .select()
      .from(cloudAgents)
      .where(eq(cloudAgents.id, fresh.assigneeAgent!.id));
    expect(made).toMatchObject({ userId: ctx.ownerId, areaId: sales.id, shared: false });

    // An app (MCP) works as the person: makes one in an area for someone named, changes it by number.
    const runAs = (name: string, args: Record<string, unknown>, as = ctx.ownerId) =>
      runAppTool(
        ctx.deps,
        {
          viewer: {
            kind: 'owner',
            author: { type: 'owner', id: as, name: 'Owner', color: 'blue' },
          },
        },
        name,
        args,
      );
    const app = async (...asked: Parameters<typeof runAs>) => {
      const ran = await runAs(...asked);
      return { error: ran.isError === true, text: (ran.content[0] as { text: string }).text };
    };
    const fair = await app('create_todo', {
      title: 'Messe planen',
      area: sales.id,
      assignees: ['Anna Lenz'],
      priority: 3,
    });
    expect(fair.text).toMatch(/^Made: .*Messe planen – area „Vertrieb“.*Anna Lenz/);
    const fairNumber = /#(\d+)/.exec(fair.text)?.[1];
    // Its author: the one whose MCP it came through („Autor“ in its panel).
    const [fairRow] = await ctx.deps.db
      .select()
      .from(todos)
      .where(and(eq(todos.workspaceId, ctx.workspaceId), eq(todos.number, Number(fairNumber))));
    expect(fairRow?.createdBy).toBe(ctx.ownerId);
    expect(fairRow?.status).toBe('backlog');
    // A description an AI wrote keeps its addresses plain links – through a person's change,
    // until it is emptied; a person's own are previewed.
    const described = async (description: string, byAi: boolean) => {
      if (byAi) await app('update_todo', { todo: fairNumber, description });
      else await ok(send('PATCH', `/todos/${fairRow!.id}`, { description }));
      return (await ok<Todo>(send('GET', `/todos/${fairRow!.id}`))).plainLinks;
    };
    expect(await described('Von mir: https://mensch.example', false)).toBe(false);
    expect(await described('Siehe https://ki.example/?q=geheim', true)).toBe(true);
    expect(await described('Siehe https://ki.example/?q=geheim, danke', false)).toBe(true);
    expect(await described('', false)).toBe(false);
    expect((await app('update_todo', { todo: fairNumber, status: 'done' })).text).toContain(
      '[done',
    );
    expect((await app('list_todos', { open_only: true })).text).not.toContain('Messe planen');
    expect(await app('create_todo', { title: 'Z', assignees: ['Anna Lenz'] })).toMatchObject({
      error: true,
    });
    expect((await app('read_todo', { todo: '#999' })).error).toBe(true);

    // The same to-dos in the task contract (tasks/1), as another app of a cell reads them: found
    // by name (also behind a gateway's prefix), answered in structuredContent that fits its schema.
    const contractTools = APP_TOOLS.filter((each) => each.name.startsWith('tasks_'));
    expect(taskToolsOf(contractTools.map((each) => each.name))).toEqual({
      prefix: '',
      list: 'tasks_list',
      update: 'tasks_update',
      create: 'tasks_create',
    });
    expect(taskToolsOf(['office_tasks_list', 'office_tasks_update', 'other_tasks_create'])).toEqual(
      {
        prefix: 'office_',
        list: 'office_tasks_list',
        update: 'office_tasks_update',
        create: undefined,
      },
    );
    expect(taskToolsOf(['list_todos'])).toBeNull();
    expect(contractTools[0]).toMatchObject({
      outputSchema: { type: 'object', properties: { tasks: { type: 'array' } } },
      _meta: { 'io.eigen/contract': 'tasks/1#list' },
    });
    const asTasks = readTaskAnswer(TASK_SCHEMAS.list.output, await runAs('tasks_list', {}));
    const fairTask = asTasks.tasks.find((each) => each.title === 'Messe planen')!;
    expect(fairTask).toMatchObject({
      progress: 'completed',
      nativeStatus: 'Erledigt',
      priority: 5,
      assignees: [{ name: 'Anna Lenz' }],
      list: { id: `${ctx.workspaceId}:${sales.id}`, name: 'Vertrieb' },
    });
    expect(fairTask.url).toMatch(new RegExp(`/dateien/bereich/${sales.id}/aufgaben\\?aufgabe=`));
    expect(
      readTaskAnswer(
        TASK_SCHEMAS.list.output,
        await runAs('tasks_list', { openOnly: true }),
      ).tasks.map((each) => each.title),
    ).not.toContain('Messe planen');
    expect(
      readTaskAnswer(
        TASK_SCHEMAS.list.output,
        await runAs('tasks_list', { changedSince: fairTask.updated }),
      ).tasks.map((each) => each.id),
    ).not.toContain(fairTask.id);
    // Changed by an app: progress maps back; one read before a change elsewhere is refused.
    const reopenedTask = readTaskAnswer(
      TASK_SCHEMAS.update.output,
      await runAs('tasks_update', {
        id: fairTask.id,
        progress: 'in-process',
        ifUpdated: fairTask.updated,
      }),
    ).task;
    expect(reopenedTask).toMatchObject({ progress: 'in-process', nativeStatus: 'In Arbeit' });
    expect(
      await runAs('tasks_update', {
        id: fairTask.id,
        progress: 'failed',
        ifUpdated: '2000-01-01T00:00:00Z',
      }),
    ).toMatchObject({ isError: true });
    expect(() =>
      readTaskAnswer(TASK_SCHEMAS.update.output, {
        isError: true,
        content: [{ type: 'text', text: 'Nein.' }],
      }),
    ).toThrow('Nein.');
    expect(() =>
      readTaskAnswer(TASK_SCHEMAS.list.output, {
        content: [{ type: 'text', text: '{"tasks":[{}]}' }],
      }),
    ).toThrow(/does not fit tasks\/1/);
    const madeTask = readTaskAnswer(
      TASK_SCHEMAS.create.output,
      await runAs('tasks_create', {
        title: 'Stand bauen',
        description: 'https://ki.example/stand',
        due: '2027-03-01T10:00:00Z',
        list: fairTask.list!.id,
      }),
    ).task;
    expect(madeTask).toMatchObject({
      progress: 'needs-action',
      due: '2027-03-01',
      list: fairTask.list,
    });
    expect((await ok<Todo>(send('GET', `/todos/${madeTask.id}`))).plainLinks).toBe(true);
    expect((await runAs('tasks_update', { id: 'nope' })).isError).toBe(true);
    // In the backlog; the progress it has already does not move it on.
    expect(madeTask.nativeStatus).toBe('Backlog');
    expect(
      readTaskAnswer(
        TASK_SCHEMAS.update.output,
        await runAs('tasks_update', { id: madeTask.id, progress: 'needs-action' }),
      ).task.nativeStatus,
    ).toBe('Backlog');
    expect(PROGRESS_TO_TODO.failed).toBe('canceled');

    // „Aufgaben“ reads other apps of a cell the same way (app-tasks.ts): Office itself behind the
    // gateway's prefix as one app, one that answers out of shape, one that does not answer, one
    // without the contract (left out). One failing never hides the others.
    const gatewayTools = [
      ...contractTools.map((each) => ({ ...each, name: `office_${each.name}` })),
      { name: 'broken_tasks_list' },
      { name: 'down_tasks_list' },
      { name: 'forgejo_list_issues' },
    ];
    const reach = {
      tools: async () => gatewayTools,
      call: async (name: string, args: Record<string, unknown>) => {
        if (name === 'broken_tasks_list') return { content: [{ type: 'text', text: '[]' }] };
        if (name === 'down_tasks_list') throw new AppToolsError('unreachable', 'down');
        return runAs(name.replace(/^office_/, ''), args);
      },
    };
    const fromApps = await collectAppTasks(reach);
    expect(fromApps.reached).toBe('yes');
    expect(fromApps.sources.map((each) => [each.app, each.error, each.canChange])).toEqual([
      ['broken', 'unfit', false],
      ['down', 'unreachable', false],
      ['office', null, true],
    ]);
    expect(fromApps.sources[2]!.tasks.map((each) => each.id)).toEqual(
      asTasks.tasks.map((each) => each.id).concat(madeTask.id),
    );
    // Granted to itself, Office's own come back through the gateway: known by where they link, left
    // out whatever the cell named the app.
    expect(
      (await collectAppTasks(reach, new URL(ctx.deps.config.webOrigin).origin)).sources.map(
        (each) => each.app,
      ),
    ).toEqual(['broken', 'down']);
    const doneThere = await changeAppTaskIn(reach, 'office', fairTask.id, {
      progress: 'completed',
    });
    expect(doneThere).toMatchObject({ id: fairTask.id, progress: 'completed' });
    // Changed there meanwhile (as read before), or an app that cannot change: refused.
    await expect(
      changeAppTaskIn(reach, 'office', fairTask.id, {
        progress: 'needs-action',
        ifUpdated: '2000-01-01T00:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 403, message: expect.stringMatching(/: Changed since/) });
    await expect(
      changeAppTaskIn(reach, 'broken', fairTask.id, { progress: 'completed' }),
    ).rejects.toMatchObject({ status: 404 });
    // Nobody signed in in a browser: said, not an error.
    expect(
      await collectAppTasks({
        ...reach,
        tools: () => Promise.reject(new AppToolsError('not_signed_in', 'no')),
      }),
    ).toEqual({ reached: 'not_signed_in', sources: [] });
    // The gateway turning it down or silent: said so, never a failure of the page.
    const gatewayDown = {
      ...reach,
      tools: () => Promise.reject(new AppToolsError('refused', 'no')),
    };
    expect(await collectAppTasks(gatewayDown)).toEqual({ reached: 'refused', sources: [] });
    await expect(
      changeAppTaskIn(gatewayDown, 'office', fairTask.id, { progress: 'completed' }),
    ).rejects.toMatchObject({ status: 403 });
    // Not on a cell with other apps: the route answers „off“.
    expect(await (await send('GET', '/app-tasks')).json()).toEqual({ reached: 'off', sources: [] });

    // Milestones: a place's own – a to-do takes only one of its place's, moved it leaves it; who
    // views changes none; deleted, its to-dos stay without it. Apps name them, start and milestone
    // stand in their lines.
    const milestones = (cookie?: string) =>
      ok<TodoMilestone[]>(
        send('GET', `/workspaces/${ctx.workspaceId}/todo-milestones`, undefined, cookie),
      );
    const beta = await ok<TodoMilestone>(
      send('POST', `/workspaces/${ctx.workspaceId}/todo-milestones`, {
        name: ' Beta ',
        areaId: sales.id,
        dueOn: '2026-12-20',
      }),
      201,
    );
    // Made under the app's own id: sent again, the first answer lost, it is there once.
    const taxYearInput = { id: crypto.randomUUID(), name: 'Steuerjahr' };
    const makeTaxYear = (cookie?: string) =>
      send('POST', `/workspaces/${ctx.workspaceId}/todo-milestones`, taxYearInput, cookie);
    const taxYear = await ok<TodoMilestone>(makeTaxYear(), 201);
    expect(await ok<TodoMilestone>(makeTaxYear(), 201)).toEqual(taxYear);
    expect((await makeTaxYear(vera.cookie)).status).toBe(404);
    const [sealedName] = await ctx.deps.db
      .select({ raw: sql<string>`${todoMilestones.name}` })
      .from(todoMilestones)
      .where(eq(todoMilestones.id, beta.id));
    expect(sealedName?.raw.startsWith(SEALED_PREFIX)).toBe(true);
    expect((await send('PATCH', `/todos/${mine.id}`, { milestoneId: beta.id })).status).toBe(400);
    expect(
      await ok<Todo>(
        send('PATCH', `/todos/${plan2.id}`, {
          milestoneId: beta.id,
          startOn: '2026-12-01',
          dueOn: '2026-12-10',
        }),
      ),
    ).toMatchObject({
      startOn: '2026-12-01',
      dueOn: '2026-12-10',
      milestone: { id: beta.id, name: 'Beta', dueOn: '2026-12-20' },
    });
    // Put into a milestone without a place among its lines: last of all; a place given: kept, also
    // into another milestone at once.
    const listed = await ok<Todo[]>(send('GET', `/workspaces/${ctx.workspaceId}/todos`));
    const placed = listed.find((one) => one.id === plan2.id)!;
    expect(placed.position).toBe(Math.max(...listed.map((one) => one.position)));
    expect(placed.position).toBeGreaterThan(plan2.position);
    expect(
      await ok<Todo>(send('PATCH', `/todos/${plan2.id}`, { position: 0.5, milestoneId: null })),
    ).toMatchObject({ position: 0.5, milestone: null });
    await ok(send('PATCH', `/todos/${plan2.id}`, { milestoneId: beta.id, position: 0.25 }));
    expect((await milestones(anna.cookie)).map((one) => one.name)).toEqual(['Beta']);
    expect(
      (await send('PATCH', `/todo-milestones/${beta.id}`, { name: 'X' }, vera.cookie)).status,
    ).toBe(403);
    const stand = await app('create_todo', {
      title: 'Stand bauen',
      area: sales.id,
      start: '2026-12-05',
      due: '2026-12-08',
      milestone: ' beta ',
    });
    expect(stand.text).toContain(
      'starts 2026-12-05, due 2026-12-08, milestone „Beta“ (2026-12-20)',
    );
    const standNumber = /#(\d+)/.exec(stand.text)?.[1];
    // „Wartet auf“: to-dos of its own place alone – not itself, not one of another place, no loop.
    const standRef = /^Made: (\S+)/.exec(stand.text)?.[1];
    expect(
      (await ok<Todo>(send('PATCH', `/todos/${plan2.id}`, { blockedBy: [standRef, standRef] })))
        .blockedBy,
    ).toEqual([standRef]);
    expect((await ok<Todo>(send('GET', `/todos/${standRef}`))).blockedBy).toEqual([]);
    for (const [id, blockedBy] of [
      [standRef, [plan2.id]],
      [plan2.id, [plan2.id]],
      [plan2.id, [mine.id]],
    ] as const)
      expect((await send('PATCH', `/todos/${id}`, { blockedBy })).status).toBe(400);
    // Two at once, each on the other: one goes through, the other would close the loop – and the
    // file it brought is not taken, so it can be put on again.
    await ok(send('PATCH', `/todos/${plan2.id}`, { blockedBy: [] }));
    const upload = async (name: string) => (await uploadAttachment(ctx, name, 'Plan')).id;
    const pair = [
      { id: plan2.id, on: standRef, file: await upload('A.txt') },
      { id: standRef!, on: plan2.id, file: await upload('B.txt') },
    ];
    const both = await Promise.all(
      pair.map((one) =>
        send('PATCH', `/todos/${one.id}`, { blockedBy: [one.on], attachments: [one.file] }),
      ),
    );
    expect(both.map((res) => res.status).sort()).toEqual([200, 400]);
    const lost = pair[both.findIndex((res) => res.status === 400)]!;
    expect(
      (
        await ok<Todo>(send('PATCH', `/todos/${lost.id}`, { attachments: [lost.file] }))
      ).attachments?.map((one) => one.id),
    ).toEqual([lost.file]);
    // Made with its file in one go; taken, not twice.
    const jotted = await upload('Notiz.txt');
    const filed = await make({
      title: 'Messestand planen',
      status: 'backlog',
      attachments: [jotted],
    });
    expect(filed.attachments?.map((one) => one.id)).toEqual([jotted]);
    expect(
      (
        await send('POST', `/workspaces/${ctx.workspaceId}/todos`, {
          title: 'X',
          attachments: [jotted],
        })
      ).status,
    ).toBe(400);
    await ok(send('DELETE', `/todos/${filed.id}`), 204);
    // One a person may only see: refused before a project of theirs is made for it.
    expect(
      await app('update_todo', { todo: standNumber, area: null, project: 'Privat' }, vera.user.id),
    ).toMatchObject({ error: true });
    expect(
      (
        await ok<{ name: string }[]>(
          send('GET', `/workspaces/${ctx.workspaceId}/todo-projects`, undefined, vera.cookie),
        )
      ).map((one) => one.name),
    ).not.toContain('Privat');
    // An app puts it on the timeline as dragged there: before one of its milestone's, or last;
    // before one of another place is refused. list_todos lists them in that order.
    await app('update_todo', { todo: standNumber, before: plan2.id });
    const sales2 = (await app('list_todos', { area: sales.id })).text;
    expect(sales2.indexOf('Stand bauen')).toBeLessThan(sales2.indexOf(plan2.title));
    expect((await ok<Todo>(send('GET', `/todos/${standRef}`))).position).toBe(0.25 - 1);
    expect(await app('update_todo', { todo: standNumber, before: mine.id })).toMatchObject({
      error: true,
    });
    await app('update_todo', { todo: standNumber, before: null });
    // „Wartet auf“ from an app: the list as it should stand, by number; read both ways.
    await app('update_todo', { todo: String(plan2.number), blocked_by: [] });
    expect(
      (await app('update_todo', { todo: standNumber, blocked_by: [String(plan2.number)] })).text,
    ).toContain(`waits on #${plan2.number}`);
    expect((await app('read_todo', { todo: String(plan2.number) })).text).toContain(
      `Waiting on it: #${standNumber}`,
    );
    expect(
      await app('update_todo', { todo: String(plan2.number), blocked_by: [standNumber] }),
    ).toMatchObject({ error: true });
    expect((await ok<Todo>(send('GET', `/todos/${standRef}`))).position).toBe(1.25);
    expect((await app('update_todo', { todo: standNumber, milestone: 'Launch' })).text).toContain(
      'milestone „Launch“',
    );
    expect((await milestones()).map((one) => one.name)).toEqual(['Beta', 'Steuerjahr', 'Launch']);
    // Moved to another place: its milestone and what it waits on go.
    expect(await ok<Todo>(send('PATCH', `/todos/${plan2.id}`, { areaId: null }))).toMatchObject({
      milestone: null,
      blockedBy: [],
    });
    await ok(send('PATCH', `/todos/${plan2.id}`, { milestoneId: taxYear.id }));
    const launch = (await milestones()).find((one) => one.name === 'Launch')!;
    expect(
      await ok<TodoMilestone>(
        send('PATCH', `/todo-milestones/${launch.id}`, { dueOn: '2027-01-15' }),
      ),
    ).toMatchObject({ name: 'Launch', dueOn: '2027-01-15', canEdit: true });
    await ok(send('DELETE', `/todo-milestones/${launch.id}`), 204);
    expect((await app('read_todo', { todo: standNumber })).text).not.toContain('milestone');

    // Projects: a place's plans beside its „Standard“ – a to-do or milestone goes only into its
    // own place's; another project drops the old one's milestone; who views makes none; apps name
    // them; deleted, its to-dos and milestones go back to „Standard“.
    const fairProject = await ok<TodoProject>(
      send('POST', `/workspaces/${ctx.workspaceId}/todo-projects`, {
        name: ' Messe ',
        areaId: sales.id,
      }),
      201,
    );
    expect(fairProject).toMatchObject({ name: 'Messe', areaId: sales.id, canEdit: true });
    const [sealedProject] = await ctx.deps.db
      .select({ raw: sql<string>`${todoProjects.name}` })
      .from(todoProjects)
      .where(eq(todoProjects.id, fairProject.id));
    expect(sealedProject?.raw.startsWith(SEALED_PREFIX)).toBe(true);
    expect(
      (
        await send(
          'POST',
          `/workspaces/${ctx.workspaceId}/todo-projects`,
          { name: 'X', areaId: sales.id },
          vera.cookie,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await ok<TodoProject[]>(
          send(
            'GET',
            `/workspaces/${ctx.workspaceId}/todo-projects?area=${sales.id}`,
            undefined,
            anna.cookie,
          ),
        )
      ).map((one) => one.name),
    ).toEqual(['Messe']);
    // Its page („Übersicht“): made once, by who may edit there, with what was typed – a page of the
    // area, never its Startseite; renamed with the project, told to apps by `read_todo`.
    const pageOf = async (id: string) =>
      (await ok<TodoProject[]>(send('GET', `/workspaces/${ctx.workspaceId}/todo-projects`))).find(
        (one) => one.id === id,
      )?.pageId;
    expect(fairProject.pageId).toBeNull();
    const write = (id: string, markdown: string, cookie?: string, pageId?: string) =>
      send('POST', `/todo-projects/${id}/page`, { id: pageId, markdown }, cookie);
    expect((await write(fairProject.id, 'Nein', vera.cookie)).status).toBe(403);
    // Made again under its id, the answer lost: that one it is.
    const fairPageId = crypto.randomUUID();
    const writeFair = () =>
      ok<CloudNode>(write(fairProject.id, 'Stand 12 in Halle 3.', undefined, fairPageId), 201);
    const fairPage = await writeFair();
    expect((await writeFair()).id).toBe(fairPage.id);
    expect(fairPage.id).toBe(fairPageId);
    expect(fairPage).toMatchObject({ name: 'Messe.md', areaId: sales.id, app: 'pages' });
    expect((await write(fairProject.id, 'Zweite')).status).toBe(409);
    expect(await pageOf(fairProject.id)).toBe(fairPage.id);
    expect((await send('PATCH', `/todos/${mine.id}`, { projectId: fairProject.id })).status).toBe(
      400,
    );
    // One's own have projects too – one's alone: another neither sees nor changes them.
    const ownInput = { id: crypto.randomUUID(), name: 'Umzug' };
    const makeOwn = (cookie?: string) =>
      send('POST', `/workspaces/${ctx.workspaceId}/todo-projects`, ownInput, cookie);
    const ownProject = await ok<TodoProject>(makeOwn(), 201);
    // Sent again, the first answer lost: there once – and another's id is nobody else's.
    expect(await ok<TodoProject>(makeOwn(), 201)).toEqual(ownProject);
    expect((await makeOwn(anna.cookie)).status).toBe(404);
    expect(ownProject).toMatchObject({ areaId: null, canEdit: true });
    expect(
      (
        await ok<TodoProject[]>(
          send('GET', `/workspaces/${ctx.workspaceId}/todo-projects`, undefined, anna.cookie),
        )
      ).map((one) => one.name),
    ).toEqual(['Messe']);
    // Over MCP all of it: into any column at once or later, projects and milestones, deleted.
    const planned = await app('create_todo', { title: 'Keller', status: 'todo' });
    expect(planned.text).toContain('[todo]');
    const plannedRef = /#(\d+)/.exec(planned.text)![1]!;
    expect((await app('update_todo', { todo: plannedRef, status: 'backlog' })).text).toContain(
      '[backlog]',
    );
    // A file put on it and taken off, back into the „Eingang“, a comment said and deleted.
    const listFile = /\b[0-9a-f-]{36}\b/.exec(
      (await app('write_file', { name: 'Liste.md', content: 'Regale', own: true })).text,
    )![0];
    await app('update_todo', { todo: plannedRef, files: [listFile], inbox: 'put_back' });
    await app('comment_todo', { todo: plannedRef, text: 'Erst messen' });
    const plannedText = (await app('read_todo', { todo: plannedRef })).text;
    expect(plannedText).toContain(`${listFile}: Liste.md`);
    expect(plannedText).toContain('in triage');
    const comment = /\[comment (\S+)\]/.exec(plannedText)![1];
    expect((await app('delete_todo_comment', { comment }, anna.user.id)).error).toBe(true);
    expect((await app('delete_todo_comment', { comment })).error).toBe(false);
    await app('update_todo', { todo: plannedRef, files: [], inbox: 'accept' });
    // Given to an agent by name – only one's own on one's own to-do; it starts nothing.
    expect((await app('update_todo', { todo: plannedRef, agent: salesAgent })).error).toBe(true);
    expect((await app('update_todo', { todo: plannedRef, agent: 'mein agent' })).text).toContain(
      'Mein Agent',
    );
    const cleared = (await app('read_todo', { todo: plannedRef })).text;
    for (const gone of ['Liste.md', 'Erst messen', 'in triage'])
      expect(cleared).not.toContain(gone);
    expect((await app('create_project', { name: 'Garten', page: 'Beete anlegen.' })).text).toMatch(
      /page id \S+\.$/,
    );
    expect((await app('update_project', { project: 'Garten', page: 'Neu' })).error).toBe(true);
    expect(new Set(APP_TOOLS.map((each) => each.name)).size).toBe(APP_TOOLS.length);
    expect(
      (await app('create_milestone', { name: 'Beet', project: 'Garten', due: '2027-04-01' })).error,
    ).toBe(false);
    await app('update_project', { project: 'garten', name: 'Hof' });
    await app('update_milestone', { milestone: 'Beet', due: null });
    expect((await app('list_milestones', {})).text).toMatch(/: Beet – own, project „Hof“/);
    expect(
      (await app('update_todo', { todo: plannedRef, project: 'Hof', milestone: 'Beet' })).text,
    ).toMatch(/project „Hof“.*milestone „Beet“/);
    for (const [name, args] of [
      ['delete_milestone', { milestone: 'Beet' }],
      ['delete_project', { project: 'Hof' }],
      ['delete_todo', { todo: plannedRef }],
    ] as const) {
      // Another person has none of that name.
      expect((await app(name, args, anna.user.id)).error).toBe(true);
      expect((await app(name, args)).text).toMatch(/^Deleted: /);
    }
    expect((await app('list_projects', {})).text).not.toContain('Hof');
    expect((await app('read_todo', { todo: plannedRef })).error).toBe(true);
    expect(
      (await send('PATCH', `/todo-projects/${ownProject.id}`, { name: 'X' }, anna.cookie)).status,
    ).toBe(404);
    expect(
      (await ok<Todo>(send('PATCH', `/todos/${mine.id}`, { projectId: ownProject.id }))).project,
    ).toEqual({ id: ownProject.id, name: 'Umzug' });
    const boxes = await app('create_todo', { title: 'Kartons', project: 'umzug' });
    expect(boxes.text).toContain('own, project „Umzug“');
    await ok(send('DELETE', `/todos/${/^Made: (\S+) #/.exec(boxes.text)?.[1]}`), 204);
    // One's own page lies in one's „Notizen“; deleted there, the project has none – and may again.
    const ownPage = await ok<CloudNode>(write(ownProject.id, 'Kisten'), 201);
    expect(ownPage.areaId).toBeNull();
    expect(ownPage.parentId).not.toBeNull();
    expect((await write(ownProject.id, 'X', anna.cookie)).status).toBe(404);
    await trashNodes(ctx.deps, ctx.ownerId, [ownPage.id]);
    expect(await pageOf(ownProject.id)).toBeNull();
    await ok(write(ownProject.id, 'Neu'), 201);
    await ok(send('DELETE', `/todo-projects/${ownProject.id}`), 204);
    expect(
      (await ok<Todo>(send('PATCH', `/todos/${mine.id}`, { priority: 2 }))).project,
    ).toBeNull();
    const standId = /^(\S+) #/.exec((await app('read_todo', { todo: standNumber })).text)?.[1];
    await ok(send('PATCH', `/todos/${standId}`, { milestoneId: beta.id }));
    expect(
      await ok<Todo>(send('PATCH', `/todos/${standId}`, { projectId: fairProject.id })),
    ).toMatchObject({ project: { id: fairProject.id, name: 'Messe' }, milestone: null });
    expect((await send('PATCH', `/todos/${standId}`, { milestoneId: beta.id })).status).toBe(400);
    expect((await app('update_todo', { todo: standNumber, milestone: 'Aufbau' })).text).toContain(
      'project „Messe“, starts 2026-12-05, due 2026-12-08, milestone „Aufbau“',
    );
    expect((await milestones()).find((one) => one.name === 'Aufbau')?.projectId).toBe(
      fairProject.id,
    );
    const flyer = await app('create_todo', { title: 'Flyer', area: sales.id, project: 'werbung' });
    expect(flyer.text).toContain('project „werbung“');
    const flyerId = /^Made: (\S+) #/.exec(flyer.text)?.[1];
    expect(
      (await ok<Todo>(send('PATCH', `/todos/${flyerId}`, { areaId: null }))).project,
    ).toBeNull();
    await ok(send('DELETE', `/todos/${flyerId}`), 204);
    // No project by „Kein Projekt“ or a name of before („Standard“, „Default“, „Allgemein“) –
    // none made (a place starts without a project).
    for (const name of ['kein projekt', 'standard', 'Default', 'Allgemein']) {
      const poster = await app('create_todo', { title: 'Plakat', area: sales.id, project: name });
      expect(poster.text).toContain('no project');
      await ok(send('DELETE', `/todos/${/^Made: (\S+) #/.exec(poster.text)?.[1]}`), 204);
    }
    expect(
      (
        await ok<TodoProject[]>(
          send('GET', `/workspaces/${ctx.workspaceId}/todo-projects?area=${sales.id}`),
        )
      )
        .map((one) => one.name.toLowerCase())
        .filter((name) => ['kein projekt', 'standard', 'default', 'allgemein'].includes(name)),
    ).toEqual([]);
    // A real project of such a name wins over the place's own.
    await ok(send('PATCH', `/todo-projects/${fairProject.id}`, { name: 'Default' }));
    const named = await app('create_todo', { title: 'Plakat', area: sales.id, project: 'default' });
    expect(named.text).toContain('project „Default“');
    await ok(send('DELETE', `/todos/${/^Made: (\S+) #/.exec(named.text)?.[1]}`), 204);
    await ok(send('PATCH', `/todo-projects/${fairProject.id}`, { name: 'Messe 2027' }));
    const standText = (await app('read_todo', { todo: standNumber })).text;
    expect(standText).toContain('project „Messe 2027“');
    expect(standText).toContain(`page id ${fairPage.id}`);
    const fairNode = async () =>
      (await ctx.deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, fairPage.id)))[0]!;
    expect((await fairNode()).name).toBe('Messe 2027.md');
    await ok(send('PATCH', `/todo-projects/${fairProject.id}`, { name: 'Startseite' }));
    expect((await fairNode()).name).toBe('Startseite (Projekt).md');
    await ok(send('DELETE', `/todo-projects/${fairProject.id}`), 204);
    // Its page with it, into „Papierkorb“.
    expect((await fairNode()).deletedAt).not.toBeNull();
    expect((await app('read_todo', { todo: standNumber })).text).toContain(
      'no project, starts 2026-12-05, due 2026-12-08, milestone „Aufbau“',
    );

    // The person's own beyond the files: settings (only what is on the server), the chats, mail, agents.
    expect((await app('read_settings', {})).text).toMatch(
      /name: Owner[\s\S]*mail_check_minutes: 1[\s\S]*browser only/,
    );
    // An app reads them; changing is the person's own.
    expect(await app('change_settings', { mail_check_minutes: 15 })).toMatchObject({ error: true });
    expect((await app('read_settings', {})).text).toContain('mail_check_minutes: 1 ');
    expect((await app('list_conversations', {})).text).toContain('channel of the area „Vertrieb“');
    const channel = /^(\S+) channel of the area „Vertrieb“/m.exec(
      (await app('list_conversations', {})).text,
    )?.[1];
    const posted = /^Posted \((\S+)\)\.$/.exec(
      (await app('post_message', { conversation: channel, text: 'Hallo Vertrieb' })).text,
    )?.[1];
    expect(posted).toBeTruthy();
    expect((await app('read_conversation', { conversation: channel })).text).toContain(
      `[${posted}] `,
    );
    // An answer to it, as „Antworten“ does; a file that is none here is refused.
    await app('post_message', { conversation: channel, text: 'Gern', reply_to: posted });
    expect((await app('read_conversation', { conversation: channel })).text).toContain(
      `: (answering [${posted}]) Gern`,
    );
    expect(await app('post_message', { conversation: channel, files: ['nope'] })).toMatchObject({
      error: true,
    });
    const note = /\(file id (\S+)\)/.exec(
      (await app('write_file', { name: 'Plan.md', content: '# Plan', own: true })).text,
    )?.[1];
    await app('post_message', { conversation: channel, files: [note] });
    expect((await app('read_conversation', { conversation: channel })).text).toContain(
      ': [file „Plan.md“]',
    );
    // Planned for later: said so, nothing in the conversation yet.
    expect(
      (
        await app('post_message', {
          conversation: channel,
          text: 'Morgen früh',
          send_at: new Date(ctx.deps.clock.now().getTime() + 86_400_000).toISOString(),
        })
      ).text,
    ).toMatch(/^Planned for /);
    expect((await app('read_conversation', { conversation: channel })).text).not.toContain(
      'Morgen früh',
    );
    // What an app posts as the person keeps its addresses plain links – at once, planned, passed
    // on by someone and after a change; what a person writes is previewed.
    const plain = async (id: string | undefined) =>
      (
        await ok<{ messages: ChatMessage[] }>(send('GET', `/chat/channels/${channel}/messages`))
      ).messages.find((one) => one.id === id)?.plainLinks ?? false;
    expect(await plain(posted)).toBe(true);
    await ok(send('PATCH', `/chat/messages/${posted}`, { text: 'Hallo https://ki.example/a' }));
    expect(await plain(posted)).toBe(true);
    const byHand = await ok<ChatMessage>(
      send('POST', `/chat/channels/${channel}/messages`, { text: 'https://mensch.example' }),
      201,
    );
    expect(await plain(byHand.id)).toBe(false);
    const passOn = async (id: string | undefined) =>
      (
        await ok<ChatMessage>(
          send('POST', `/chat/messages/${id}/forward`, { channelId: channel, text: 'Schau' }),
          201,
        )
      ).plainLinks ?? false;
    expect(await passOn(posted)).toBe(true);
    expect(await passOn(byHand.id)).toBe(false);
    const [later] = await ctx.deps.db.select().from(chatScheduled);
    await ctx.deps.db.update(chatScheduled).set({ sendAt: ctx.deps.clock.now() });
    await sendDueScheduled(ctx.deps);
    expect(await plain(later!.id)).toBe(true);
    expect(await app('read_conversation', { conversation: 'nope' })).toMatchObject({ error: true });
    expect((await app('list_mailboxes', {})).error).toBe(false);
    expect((await app('list_agents', {})).text).toContain('Mein Agent');
    await ok(send('POST', `/cloud/agents/${own}/messages`, { text: 'Prüf die Zahlen' }));
    expect((await app('read_agent', { agent: own })).text).toContain('Prüf die Zahlen');
    expect(await app('read_agent', { agent: 'nope' })).toMatchObject({ error: true });

    // Made for another: in the „Eingang“ until taken in (one's own made for oneself is not).
    expect(mine.triage).toBe(false);
    const forAnna = await make({
      title: 'Preisliste',
      areaId: sales.id,
      assigneeIds: [anna.user.id],
    });
    expect(forAnna.triage).toBe(true);
    // Sub-tasks: of its very place.
    // … waiting with its to-do in the „Eingang“, taken in with it.
    const step = await make({ title: 'Preise klären', areaId: sales.id, parentId: forAnna.id });
    expect(step).toMatchObject({ parentId: forAnna.id, triage: true });
    // … four levels in all (epic, story, task, sub-task), never under one of its own.
    const third = await make({ title: 'Rabatte', areaId: sales.id, parentId: step.id });
    const fourth = await make({ title: 'Staffel', areaId: sales.id, parentId: third.id });
    expect(fourth).toMatchObject({ parentId: third.id, triage: true });
    for (const parentId of [mine.id, fourth.id])
      expect(
        (
          await send('POST', `/workspaces/${ctx.workspaceId}/todos`, {
            title: 'Z',
            areaId: sales.id,
            parentId,
          })
        ).status,
      ).toBe(400);
    for (const parentId of [forAnna.id, step.id, fourth.id])
      expect((await send('PATCH', `/todos/${forAnna.id}`, { parentId })).status).toBe(400);
    // Nor with what it brings along: two more under the third are one too many.
    const brought = await make({ title: 'Paar', areaId: sales.id });
    const broughtStep = await make({ title: 'Paar innen', areaId: sales.id, parentId: brought.id });
    expect((await send('PATCH', `/todos/${brought.id}`, { parentId: third.id })).status).toBe(400);
    await ok(send('PATCH', `/todos/${brought.id}`, { parentId: step.id }));
    for (const { id } of [broughtStep, brought]) await ok(send('DELETE', `/todos/${id}`), 204);
    // Taken in, it leaves the „Eingang“; its thread tells what changed and by whom, and what was
    // said – a viewer says something too (sealed); only one's own is deleted, by oneself.
    const taken = await ok<Todo>(
      send('PATCH', `/todos/${forAnna.id}`, { triage: false, status: 'in_progress' }, anna.cookie),
    );
    expect(taken.triage).toBe(false);
    for (const { id } of [step, third, fourth])
      expect((await ok<Todo>(send('GET', `/todos/${id}`))).triage).toBe(false);
    const thread = await ok<TodoActivity[]>(
      send('POST', `/todos/${forAnna.id}/comments`, { body: ' Passt so ' }, vera.cookie),
      201,
    );
    const threadLines = thread.map((one) =>
      one.kind === 'event'
        ? `${one.actor?.name}: ${one.field} ${one.from} > ${one.to}`
        : `${one.author?.name}: ${one.body}`,
    );
    expect(threadLines).toHaveLength(3);
    expect(threadLines).toEqual(
      expect.arrayContaining([
        'Anna Lenz: triage triage > taken',
        'Anna Lenz: status todo > in_progress',
        'Vera Blum: Passt so',
      ]),
    );
    const [sealedComment] = await ctx.deps.db
      .select({ raw: sql<string>`${todoComments.body}` })
      .from(todoComments);
    expect(sealedComment?.raw.startsWith(SEALED_PREFIX)).toBe(true);
    const said = thread.find((one) => one.kind === 'comment')!;
    expect((await send('DELETE', `/todo-comments/${said.id}`, undefined, anna.cookie)).status).toBe(
      403,
    );
    await ok(send('DELETE', `/todo-comments/${said.id}`, undefined, vera.cookie), 204);
    // Brought over from a closed area: who sees it now does not read where it came from.
    const hidden = await make({ title: 'Umzug', areaId: secret.id });
    await ok(send('PATCH', `/todos/${hidden.id}`, { areaId: sales.id }));
    const moves = await ok<TodoActivity[]>(
      send('GET', `/todos/${hidden.id}/activity`, undefined, anna.cookie),
    );
    expect(moves).toMatchObject([{ kind: 'event', field: 'area', to: 'Vertrieb' }]);
    expect(JSON.stringify(moves)).not.toContain('Geheim');
    {
      // A sub-task has what its to-do has, unless it says otherwise – and goes along as that changes,
      // in what it left to it; its status is its own.
      const fair = await make({
        title: 'Messe',
        areaId: sales.id,
        assigneeIds: [ctx.ownerId],
        dueOn: '2027-03-01',
        priority: 2,
      });
      const under = { areaId: sales.id, parentId: fair.id };
      const plain1 = await make({ title: 'Stand buchen', ...under });
      expect(plain1).toMatchObject({
        assignees: [{ id: ctx.ownerId }],
        dueOn: '2027-03-01',
        priority: 2,
        status: 'todo',
      });
      const ownWay = await make({ title: 'Flug', ...under, assigneeIds: [], dueOn: '2027-02-01' });
      expect(ownWay).toMatchObject({ assignees: [], dueOn: '2027-02-01', priority: 2 });
      // Its own sub-task goes along through it.
      const deep = await make({ title: 'Teppich', areaId: sales.id, parentId: plain1.id });
      const change = (id: string, body: object) => ok<Todo>(send('PATCH', `/todos/${id}`, body));
      const read = (id: string) => ok<Todo>(send('GET', `/todos/${id}`));
      await change(fair.id, { dueOn: '2027-04-01', startOn: '2027-01-10', status: 'in_progress' });
      expect(await read(plain1.id)).toMatchObject({
        dueOn: '2027-04-01',
        startOn: '2027-01-10',
        status: 'todo',
      });
      expect(await read(deep.id)).toMatchObject({ dueOn: '2027-04-01', startOn: '2027-01-10' });
      expect(await read(ownWay.id)).toMatchObject({ dueOn: '2027-02-01', startOn: '2027-01-10' });
      await change(fair.id, { assigneeIds: [anna.user.id] });
      expect((await read(plain1.id)).assignees[0]?.id).toBe(anna.user.id);
      expect((await read(ownWay.id)).assignees[0]?.id).toBe(anna.user.id);
      // Moved, they move with it – and nobody does what they would not see there.
      await change(fair.id, { areaId: null });
      expect(await read(plain1.id)).toMatchObject({
        areaId: null,
        parentId: fair.id,
        assignees: [],
      });
      expect(await read(deep.id)).toMatchObject({ areaId: null, parentId: plain1.id });
      expect((await send('GET', `/todos/${plain1.id}`, undefined, anna.cookie)).status).toBe(404);
      // Its agent it is given by who may give it, never by its to-do.
      expect((await change(fair.id, { assigneeAgentId: own })).assigneeAgent?.id).toBe(own);
      expect((await read(plain1.id)).assigneeAgent).toBeNull();
      // One that becomes a sub-task takes over what it leaves empty.
      const late = await make({ title: 'Hotel', priority: 4 });
      expect(await change(late.id, { parentId: fair.id })).toMatchObject({
        priority: 4,
        dueOn: '2027-04-01',
      });
      for (const { id } of [deep, plain1, ownWay, late, fair])
        await ok(send('DELETE', `/todos/${id}`), 204);
    }

    // An app works the thread as the person: a sub-task, a comment, taking one in.
    const leaflet = await make({ title: 'Flyer', areaId: sales.id, assigneeIds: [anna.user.id] });
    const flyerRef = String(leaflet.number);
    await app('create_todo', { title: 'Druckerei fragen', area: sales.id, parent: flyerRef });
    await app('comment_todo', { todo: flyerRef, text: 'Bis Freitag' });
    await app('update_todo', { todo: flyerRef, inbox: 'accept' });
    const flyerText = (await app('read_todo', { todo: flyerRef })).text;
    expect(flyerText).toContain('[backlog]');
    expect(flyerText).toContain('Sub-tasks (0 of 1 done):\n- #');
    expect(flyerText).toContain(' wrote: Bis Freitag');
    expect(flyerText).toContain('changed triage: triage → taken');
    expect(flyerText).not.toContain('in triage');
    expect(flyerText).toContain(' made it\n');

    // Several do it together: it waits in the „Eingang“ of each, one's own not among them; declined
    // by one it stays the others' (no reason needed), the last one's goes back as ever.
    const ben = await member('Ben Roth', 'member');
    const shared = await make({
      title: 'Broschüre',
      areaId: sales.id,
      assigneeIds: [anna.user.id, ben.user.id, anna.user.id],
    });
    expect(shared.assignees.map((one) => one.name)).toEqual(['Anna Lenz', 'Ben Roth']);
    expect(shared.triage).toBe(true);
    expect([anna.user.id, ben.user.id, ctx.ownerId].map((id) => waitsFor(shared, id))).toEqual([
      true,
      true,
      false,
    ]);
    // Seen in the „Eingang“ by who does not do it too, until it is done.
    expect(inInbox(shared, ctx.ownerId)).toBe(true);
    expect(inInbox({ ...shared, status: 'done' }, ctx.ownerId)).toBe(false);
    expect(inInbox({ ...shared, status: 'done' }, ben.user.id)).toBe(true);
    const bothStep = await make({ title: 'Fotos', areaId: sales.id, parentId: shared.id });
    expect(bothStep.assignees).toHaveLength(2);
    for (const id of [shared.id, bothStep.id]) {
      if (id === shared.id) await ok(send('POST', `/todos/${id}/decline`, {}, anna.cookie));
      expect(await ok<Todo>(send('GET', `/todos/${id}`))).toMatchObject({
        triage: true,
        status: 'todo',
        assignees: [{ id: ben.user.id }],
      });
    }
    expect((await send('POST', `/todos/${shared.id}/decline`, {}, ben.cookie)).status).toBe(400);
    // Both at once: neither gets it back, it goes to who wrote it.
    const atOnce = await make({
      title: 'Plakate',
      areaId: sales.id,
      assigneeIds: [anna.user.id, ben.user.id],
    });
    await Promise.all(
      [anna, ben].map(({ cookie }) =>
        ok(send('POST', `/todos/${atOnce.id}/decline`, { reason: 'Keine Zeit' }, cookie)),
      ),
    );
    expect(await ok<Todo>(send('GET', `/todos/${atOnce.id}`))).toMatchObject({
      triage: true,
      assignees: [{ id: ctx.ownerId }],
    });
    // Its sub-task goes along with everyone on it; the history tells of each on their own; one
    // who does not see the area is refused, those on it already stay.
    const people = async (assigneeIds: string[]) =>
      (await ok<Todo>(send('PATCH', `/todos/${shared.id}`, { assigneeIds }))).assignees.map(
        (one) => one.name,
      );
    expect(await people([ben.user.id, vera.user.id, anna.user.id])).toEqual([
      'Ben Roth',
      'Vera Blum',
      'Anna Lenz',
    ]);
    expect((await ok<Todo>(send('GET', `/todos/${bothStep.id}`))).assignees).toHaveLength(3);
    expect(
      (await send('PATCH', `/todos/${shared.id}`, { assigneeIds: [ben.user.id, 'niemand'] }))
        .status,
    ).toBe(400);
    const bothLines = (
      await ok<TodoActivity[]>(send('GET', `/todos/${shared.id}/activity`))
    ).flatMap((one) => (one.kind === 'event' ? [`${one.field} ${one.from} > ${one.to}`] : []));
    expect(bothLines.toSorted()).toEqual([
      'assignee null > Anna Lenz',
      'assignee null > Vera Blum',
      'triage triage > declined',
    ]);
    expect(
      (
        await app('update_todo', {
          todo: String(shared.number),
          assignees: ['Ben Roth', 'Anna Lenz'],
        })
      ).text,
    ).toMatch(/Ben Roth .*Anna Lenz/);
    // Among those it is given to oneself: taken in already. Gone from the workspace, they do none.
    expect(
      (
        await make({
          title: 'Mit mir',
          areaId: sales.id,
          assigneeIds: [ctx.ownerId, ben.user.id],
        })
      ).triage,
    ).toBe(false);
    await ok(send('DELETE', `/workspaces/${ctx.workspaceId}/members/${ben.user.id}`), 204);
    expect((await ok<Todo>(send('GET', `/todos/${shared.id}`))).assignees).toMatchObject([
      { id: anna.user.id },
    ]);

    // Declined, what a person wrote goes back into their „Eingang“ with the reason (none: refused),
    // its sub-tasks with it; declined by them, or written by an agent, it is dropped with them.
    const back = await make({ title: 'Messestand', areaId: sales.id, assigneeIds: [anna.user.id] });
    const backStep = await make({ title: 'Maße', areaId: sales.id, parentId: back.id });
    const decline = (id: string, body: object, cookie?: string) =>
      send('POST', `/todos/${id}/decline`, body, cookie);
    expect((await decline(back.id, {}, anna.cookie)).status).toBe(400);
    expect((await decline(back.id, { reason: 'Nein' }, vera.cookie)).status).toBe(403);
    const reason = 'Das schaffe ich zurzeit leider nicht.';
    expect(await ok<Todo>(decline(back.id, { reason }, anna.cookie))).toMatchObject({
      triage: true,
      status: 'todo',
      assignees: [{ id: back.createdBy!.id }],
    });
    // Declined again by the same person, it stays with its writer.
    expect((await decline(back.id, { reason }, anna.cookie)).status).toBe(400);
    expect(await ok<Todo>(send('GET', `/todos/${backStep.id}`))).toMatchObject({
      triage: true,
      assignees: [{ id: back.createdBy!.id }],
    });
    expect(
      await ok<TodoActivity[]>(send('GET', `/todos/${back.id}/activity`, undefined, anna.cookie)),
    ).toMatchObject([
      { kind: 'event', field: 'triage', to: 'returned', actor: { name: 'Anna Lenz' } },
      { kind: 'comment', body: reason, author: { name: 'Anna Lenz' } },
    ]);
    expect(await ok<Todo>(decline(back.id, {}))).toMatchObject({
      triage: false,
      status: 'canceled',
    });
    const stepNow = () => ok<Todo>(send('GET', `/todos/${backStep.id}`));
    expect(await stepNow()).toMatchObject({ triage: false, status: 'canceled' });
    expect((await decline(back.id, {})).status).toBe(400);
    // Undone: both wait again; taken in, both are in the backlog.
    await ok(send('PATCH', `/todos/${back.id}`, { triage: true, status: 'todo' }));
    expect(await stepNow()).toMatchObject({ triage: true, status: 'todo', completedAt: null });
    await ok(send('PATCH', `/todos/${back.id}`, TAKEN_IN));
    expect(await stepNow()).toMatchObject({ triage: false, status: 'backlog' });
    // An app moving one out of the person's „Eingang“ into a column takes it in.
    await ok(send('PATCH', `/todos/${back.id}`, { triage: true }));
    await app('update_todo', { todo: String(back.number), status: 'todo' });
    expect(await ok<Todo>(send('GET', `/todos/${back.id}`))).toMatchObject({
      triage: false,
      status: 'todo',
    });
    // Accepted once more, it stays in its column.
    const byApp = async (args: object, as?: string) => {
      await app('update_todo', { todo: String(back.number), ...args }, as);
      return ok<Todo>(send('GET', `/todos/${back.id}`));
    };
    expect(await byApp({ inbox: 'accept' })).toMatchObject({ triage: false, status: 'todo' });
    // Declined by an app, a status given along does not close it in its writer's „Eingang“.
    await ok(send('PATCH', `/todos/${back.id}`, { triage: true, assigneeIds: [anna.user.id] }));
    expect(
      await byApp({ inbox: 'decline', reason, status: 'canceled' }, anna.user.id),
    ).toMatchObject({ triage: true, status: 'todo', assignees: [{ id: back.createdBy!.id }] });
    // Dropped by its writer and put back, it is open again.
    expect(await byApp({ inbox: 'decline' })).toMatchObject({ triage: false, status: 'canceled' });
    expect(await byApp({ inbox: 'put_back' })).toMatchObject({
      triage: true,
      status: 'todo',
      completedAt: null,
    });

    // Deleted: gone for everyone; the data export carries one's own.
    await ok(send('DELETE', `/todos/${plan2.id}`), 204);
    expect((await send('GET', `/todos/${plan2.id}`)).status).toBe(404);
    const archive = await ctx.request('/api/me/export');
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    const exported = JSON.parse((await zip.file('todos.json')?.async('string')) ?? '[]') as {
      title: string;
      own: boolean;
    }[];
    expect(
      exported
        .filter((one) => one.own)
        .map((one) => one.title)
        .sort(),
    ).toEqual(['Angebot Acme', 'Steuer machen']);
    expect(
      JSON.parse((await zip.file('meilensteine.json')?.async('string')) ?? '[]'),
    ).toMatchObject([{ name: 'Steuerjahr' }]);

    {
      // „Als Aufgabe festlegen“: a message becomes one's own to-do in the „Eingang“, by its sender,
      // the message linked – at once under its words, then titled and split up by the AI.
      const direct = await ok<{ id: string }>(
        send('POST', `/workspaces/${ctx.workspaceId}/chat/direct`, { userId: anna.user.id }),
        200,
      );
      const write = (text: string, cookie?: string) =>
        ok<ChatMessage>(
          send('POST', `/chat/channels/${direct.id}/messages`, { text }, cookie),
          201,
        );
      await write('Der Termin mit Acme steht');
      const wish = await write('Schick ihnen das Angebot und **buch** den Raum', anna.cookie);
      const make = (messageId: string, id: string, cookie?: string) =>
        send('POST', `/chat/messages/${messageId}/todo`, { id }, cookie);
      const taskId = crypto.randomUUID();
      const plain = 'Schick ihnen das Angebot und buch den Raum';
      // Without an AI its words stay the title; sent again, it is there once; others neither make
      // one of a message they do not see nor see this one.
      const task = await ok<Todo>(make(wish.id, taskId), 201);
      expect(task).toMatchObject({
        id: taskId,
        title: plain,
        areaId: null,
        triage: true,
        createdBy: { id: anna.user.id },
        source: { kind: 'message', channelId: direct.id, messageId: wish.id },
      });
      expect(waitsFor(task, ctx.ownerId)).toBe(true);
      expect((await ok<Todo>(make(wish.id, taskId), 201)).number).toBe(task.number);
      expect((await make(wish.id, crypto.randomUUID(), vera.cookie)).status).toBe(404);
      expect((await send('GET', `/todos/${taskId}`, undefined, anna.cookie)).status).toBe(404);
      // Not in its sender's export either, who does not see it – nor once it lies in an area
      // closed to them.
      const hers = async () => {
        const res = await ctx.request('/api/me/export', { cookie: anna.cookie });
        const zip = await JSZip.loadAsync(await res.arrayBuffer());
        return zip.file('todos.json')?.async('string');
      };
      expect(await hers()).not.toContain(taskId);
      const closed = await ok<{ id: string }>(
        send('POST', `/workspaces/${ctx.workspaceId}/cloud/areas`, {
          name: 'Vertraulich',
          color: 'cyan',
          visibility: 'members',
        }),
        201,
      );
      const inArea = crypto.randomUUID();
      await ok<Todo>(make(wish.id, inArea), 201);
      await ok(send('PATCH', `/todos/${inArea}`, { areaId: closed.id, title: 'Geheim' }));
      expect(await hers()).not.toContain(inArea);
      // Declined it is dropped, not given back to who wrote the message.
      expect(await ok<Todo>(decline(taskId, {}))).toMatchObject({ status: 'canceled' });

      await ctx.deps.background?.idle();
      await ctx.deps.db.insert(integrationKeys).values({
        id: 'ai',
        kind: 'ai',
        provider: 'openai',
        apiKey: 'sk-test',
        hint: 'sk-…',
        model: 'gut',
        quickModel: 'schnell',
        active: true,
        setAt: ctx.deps.clock.now(),
      });
      const askedOf: string[] = [];
      let said: object = {
        titel: 'Acme das Angebot schicken und Raum buchen',
        unteraufgaben: ['Angebot an Acme schicken', 'Raum buchen'],
      };
      askAi = (init) => {
        askedOf.push(String(init?.body));
        const call = { function: { name: 'aufgabe', arguments: JSON.stringify(said) } };
        return Response.json({ choices: [{ message: { tool_calls: [call] } }] });
      };
      const named = crypto.randomUUID();
      await ok(make(wish.id, named), 201);
      await ctx.deps.background?.idle();
      const all = await list();
      expect(all.find((each) => each.id === named)).toMatchObject({
        title: 'Acme das Angebot schicken und Raum buchen',
        triage: true,
        createdBy: { id: anna.user.id },
      });
      expect(
        all
          .filter((each) => each.parentId === named)
          .map((each) => [each.title, each.triage, each.createdBy?.id])
          .sort(),
      ).toEqual([
        ['Angebot an Acme schicken', true, anna.user.id],
        ['Raum buchen', true, anna.user.id],
      ]);
      // Asked on the quick model, with who wrote it and what was said before.
      expect(askedOf).toHaveLength(1);
      expect(askedOf[0]).toContain('schnell');
      expect(askedOf[0]).toContain('Der Termin mit Acme steht');
      expect(askedOf[0]).toContain('Anna Lenz: Schick ihnen');
      // An answer that is none: the message's words stay.
      said = { titel: '' };
      const kept = crypto.randomUUID();
      await ok(make(wish.id, kept), 201);
      await ctx.deps.background?.idle();
      expect((await list()).find((each) => each.id === kept)?.title).toBe(plain);
    }
    leave();
  });
});
