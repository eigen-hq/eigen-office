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
import type { AccentColor } from '@slider/shared';
import { upsertUser } from '../services/users';
import { workspaceMembers } from './schema';
import { PEOPLE } from './seed-data';
import { seedSetup } from './seed-setup';

const DEMO_PEOPLE: { name: string; email: string; color: AccentColor }[] = [
  PEOPLE.lena,
  PEOPLE.max,
  PEOPLE.anna,
  { name: 'Jonas Richter', email: 'jonas.richter@example.org', color: 'green' },
  { name: 'Sophie Hartmann', email: 'sophie.hartmann@example.org', color: 'cyan' },
  { name: 'Ben Albrecht', email: 'ben.albrecht@example.org', color: 'red' },
  { name: 'Clara Neumann', email: 'clara.neumann@example.org', color: 'violet' },
];

const { db, workspace, close } = await seedSetup();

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
await close();
process.exit(0);
