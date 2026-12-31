/*
 * Demo colleagues in a workspace (the user, 2026-12-21): people to chat with – the chats' list
 * shows everyone of the workspace, those one has not written with yet under a line. Members with
 * `example.org` addresses, some with a phone number and a birthday; nobody signs in as them. Again:
 * who is there stays, nobody twice, and keeps the number and birthday they have.
 *
 *   bun run seed:people                        # the dev owner's first workspace
 *   bun run seed:people -- --workspace <id|name>
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { setContact, upsertUser } from '../services/users';
import { workspaceMembers } from './schema';
import { PEOPLE } from './seed-data';
import { seedSetup } from './seed-setup';

const DEMO_PEOPLE = Object.values(PEOPLE);

const { db, workspace, close } = await seedSetup();

const now = new Date();
let joined = 0;
for (const person of DEMO_PEOPLE) {
  const user = await upsertUser(db, person);
  await setContact(db, user.id, {
    phone: user.phone ?? person.phone,
    birthday: user.birthday ?? person.birthday,
  });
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
