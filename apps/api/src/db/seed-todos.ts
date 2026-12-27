/*
 * Demo to-dos (the user, 2026-12-21): the area „Website-Relaunch“ with a plan to look at – a to-do
 * with sub-tasks, some in the „Eingang“ (made for the dev owner by a colleague), comments and a
 * history, start and due days for the timeline – and a few of the dev owner's own. Dates count from
 * today. The colleagues are the demo people (`seed:people`), joined here when missing. Again: what
 * is there stays, nothing twice (by title in its place).
 *
 *   bun run seed:todos                        # the dev owner's first workspace
 *   bun run seed:todos -- --workspace <id|name>
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { and, eq } from 'drizzle-orm';
import type { TodoPriority, TodoStatus } from '@slider/shared';
import { createArea } from '../services/cloud/areas';
import { addTodoComment, createTodo, listTodos, updateTodo } from '../services/todos';
import { upsertUser } from '../services/users';
import { cloudAreas, workspaceMembers } from './schema';
import { PEOPLE } from './seed-data';
import { seedSetup } from './seed-setup';

const AREA = 'Website-Relaunch';

const { deps, db, owner, workspace, close } = await seedSetup();
const ownerId = owner.id;
const workspaceId = workspace.id;

// The colleagues who hand work over and talk on it.
const colleague = async (person: (typeof PEOPLE)['lena']) => {
  const user = await upsertUser(db, person);
  await db
    .insert(workspaceMembers)
    .values({ workspaceId: workspace.id, userId: user.id, role: 'member', createdAt: new Date() })
    .onConflictDoNothing();
  return user.id;
};
const lena = await colleague(PEOPLE.lena);
const max = await colleague(PEOPLE.max);
const anna = await colleague(PEOPLE.anna);

const [found] = await db
  .select({ id: cloudAreas.id })
  .from(cloudAreas)
  .where(and(eq(cloudAreas.workspaceId, workspace.id), eq(cloudAreas.name, AREA)));
const areaId =
  found?.id ??
  (
    await createArea(deps, owner.id, workspace.id, {
      name: AREA,
      description: 'Demo-Aufgaben',
      color: 'cyan',
      parentId: null,
    })
  ).id;

const day = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString('sv-SE');
};

interface Demo {
  title: string;
  description?: string;
  /** Who makes it: made for another, it comes in through the „Eingang“. */
  by?: string;
  /** Left there, not taken in – the others the one it is for took in. */
  waits?: true;
  assignee?: string | null;
  status?: TodoStatus;
  priority?: TodoPriority;
  start?: number;
  due?: number;
  /** Changed afterwards by the owner, so its history has a line. */
  then?: TodoStatus;
  comments?: { by: string; text: string }[];
  subtasks?: Demo[];
}

const AREA_TODOS: Demo[] = [
  {
    title: 'Neue Startseite',
    description: 'Aufbau nach dem Entwurf aus der Abstimmung: Hero, drei Leistungen, Referenzen.',
    assignee: owner.id,
    priority: 2,
    start: -3,
    due: 6,
    then: 'in_progress',
    comments: [
      { by: anna, text: 'Die Fotos vom Team kommen am Donnerstag.' },
      { by: owner.id, text: 'Danke, dann bauen wir die Referenzen zuerst.' },
    ],
    subtasks: [
      { title: 'Texte schreiben', assignee: owner.id, status: 'done', start: -3, due: 0 },
      { title: 'Bilder auswählen', assignee: anna, status: 'in_progress', start: 0, due: 3 },
      { title: 'Impressum prüfen', assignee: max, start: 3, due: 5 },
    ],
  },
  {
    title: 'Feedback vom Kunden einarbeiten',
    description: 'Anruf von heute: Farben ruhiger, Kontakt nach oben, Preise ohne Sternchen.',
    by: lena,
    assignee: owner.id,
    waits: true,
    priority: 1,
    due: 2,
    comments: [{ by: lena, text: 'Kannst du das bis Mittwoch übernehmen? Notizen im Anhang.' }],
  },
  {
    title: 'Cookie-Banner prüfen',
    by: max,
    assignee: owner.id,
    waits: true,
    priority: 3,
    start: 4,
    due: 8,
  },
  {
    title: 'Kontaktformular testen',
    description: 'Alle Felder, Pflichtfelder, Antwortmail an den Kunden.',
    assignee: max,
    priority: 3,
    start: 5,
    due: 9,
    comments: [{ by: max, text: 'Spam-Schutz brauchen wir noch, sonst geht nichts raus.' }],
  },
  { title: 'Hosting-Angebote vergleichen', status: 'backlog', priority: 4 },
  { title: 'Alte Seite abschalten', assignee: owner.id, status: 'todo', start: 10, due: 12 },
  { title: 'Domain umziehen', assignee: lena, status: 'done', start: -10, due: -6 },
];
const OWN_TODOS: Demo[] = [
  {
    title: 'Präsentation für Montag',
    priority: 2,
    start: 0,
    due: 4,
    then: 'in_progress',
    subtasks: [{ title: 'Zahlen vom Quartal holen', status: 'done' }, { title: 'Folien bauen' }],
  },
  { title: 'Steuerberater anrufen', priority: 3, due: 1 },
  { title: 'Urlaub eintragen', status: 'backlog' },
];

// What is there, by title in its place (titles are sealed: read as the owner reads them).
const existing = await listTodos(deps, ownerId, workspaceId);
let made = 0;
async function plant(demo: Demo, place: string | null, parentId?: string) {
  // One's own listed are only the owner's.
  let id = existing.find((each) => each.title === demo.title && each.areaId === place)?.id;
  if (!id) {
    const todo = await createTodo(deps, demo.by ?? ownerId, workspaceId, {
      title: demo.title,
      description: demo.description,
      areaId: place,
      status: demo.status,
      priority: demo.priority,
      assigneeIds: demo.assignee ? [demo.assignee] : place ? [] : undefined,
      startOn: demo.start !== undefined ? day(demo.start) : undefined,
      dueOn: demo.due !== undefined ? day(demo.due) : undefined,
      parentId,
    });
    id = todo.id;
    made++;
    if (todo.triage && !demo.waits)
      await updateTodo(deps, demo.assignee ?? ownerId, id, { triage: false });
    if (demo.then) await updateTodo(deps, ownerId, id, { status: demo.then });
    for (const comment of demo.comments ?? [])
      await addTodoComment(deps, comment.by, id, comment.text);
  }
  for (const sub of demo.subtasks ?? []) await plant(sub, place, id);
}
for (const demo of AREA_TODOS) await plant(demo, areaId);
for (const demo of OWN_TODOS) await plant(demo, null);

console.info(`„${workspace.name}“: ${made} demo to-dos made (area „${AREA}“ and your own).`);
await close();
process.exit(0);
