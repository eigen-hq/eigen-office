/*
 * Demo colleagues in a workspace (the user, 2026-12-21): people to chat with – the chats' list
 * shows everyone of the workspace, those one has not written with yet under a line. Members with
 * `example.org` addresses; nobody signs in as them. Again: who is there stays, nobody twice.
 *
 *   bun run seed:people                        # the dev owner's first workspace
 *   bun run seed:people -- --workspace <id|name>
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { and, asc, eq, or } from 'drizzle-orm';
import type { AccentColor } from '@slider/shared';
import { dataPaths, loadBootConfig, loadConfig } from '../config';
import { adoptOldEnvNames } from '../env-names';
import { upsertUser } from '../services/users';
import { openDatabase } from './client';
import { users, workspaceMembers, workspaces } from './schema';
import { PEOPLE } from './seed-data';

const DEMO_PEOPLE: { name: string; email: string; color: AccentColor }[] = [
  PEOPLE.lena,
  PEOPLE.max,
  PEOPLE.anna,
  { name: 'Jonas Richter', email: 'jonas.richter@example.org', color: 'green' },
  { name: 'Sophie Hartmann', email: 'sophie.hartmann@example.org', color: 'cyan' },
  { name: 'Ben Albrecht', email: 'ben.albrecht@example.org', color: 'red' },
  { name: 'Clara Neumann', email: 'clara.neumann@example.org', color: 'violet' },
];

const env = adoptOldEnvNames(process.env, () => {});
const boot = loadBootConfig(env);
const config = loadConfig(env);
const { dbDir } = dataPaths(boot);
const database = await openDatabase(boot.hosting?.databaseUrl ?? dbDir);
const { db } = database;

const [owner] = await db.select().from(users).where(eq(users.email, config.devOwner.email));
if (!owner) throw new Error(`No user ${config.devOwner.email} – start the API once first.`);
const at = process.argv.indexOf('--workspace');
const asked = at > 0 ? (process.argv[at + 1] ?? '') : null;
const [workspace] = await db
  .select({ id: workspaces.id, name: workspaces.name })
  .from(workspaceMembers)
  .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
  .where(
    and(
      eq(workspaceMembers.userId, owner.id),
      ...(asked !== null ? [or(eq(workspaces.id, asked), eq(workspaces.name, asked))] : []),
    ),
  )
  .orderBy(asc(workspaceMembers.createdAt))
  .limit(1);
if (!workspace) throw new Error(`${config.devOwner.email} is in no such workspace.`);

const now = new Date();
let joined = 0;
for (const person of DEMO_PEOPLE) {
  const user = await upsertUser(db, person);
  const added = await db
    .insert(workspaceMembers)
    .values({ workspaceId: workspace.id, userId: user.id, role: 'member', createdAt: now })
    .onConflictDoNothing()
    .returning();
  joined += added.length;
}
console.info(
  `„${workspace.name}“: ${joined} people joined, ${DEMO_PEOPLE.length - joined} were there.`,
);
await database.close?.();
process.exit(0);
