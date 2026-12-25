import { and, asc, count, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { MAX_CLOUD_AGENT_MEMORY_FILE, type CloudAgentMemory } from '@slider/shared';
import type { Executor } from '../db/client';
import { agentMemories, users } from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';

/*
 * An agent's memory („Gedächtnis“): small text files under `/memories` it keeps across its chats.
 * One per agent: a shared agent's is everyone's who works with it, and everyone of them sees and
 * changes it on the agent's page.
 */

const MEMORY_ROOT = '/memories';
/** The most files one agent keeps. */
const MAX_FILES = 50;
/** The longest a file may be (characters). */
const MAX_MEMORY_FILE = MAX_CLOUD_AGENT_MEMORY_FILE;
const MAX_PATH = 200;

/** A path under `/memories`, made plain; anything else (`..`, odd signs, too long) `null`. */
function memoryPath(raw: string): string | null {
  const path = raw.trim().replace(/\/+$/, '') || MEMORY_ROOT;
  const parts = path.split('/').slice(1);
  if (
    path.length > MAX_PATH ||
    !path.startsWith(`${MEMORY_ROOT}`) ||
    parts[0] !== MEMORY_ROOT.slice(1) ||
    parts.length > 4 ||
    parts.slice(1).some((part) => !/^[\p{L}\p{N}._ -]{1,80}$/u.test(part) || /^\.+$/.test(part))
  )
    return null;
  return path;
}

async function filesOf(deps: AppDeps, agentId: string) {
  return deps.db
    .select()
    .from(agentMemories)
    .where(eq(agentMemories.agentId, agentId))
    .orderBy(asc(agentMemories.path));
}

/** The agent's memory, as its page shows it: each file with who changed it last. */
export async function memoriesOf(deps: AppDeps, agentId: string): Promise<CloudAgentMemory[]> {
  const files = await filesOf(deps, agentId);
  const people = [...new Set(files.flatMap((each) => (each.updatedBy ? [each.updatedBy] : [])))];
  const names = people.length
    ? await deps.db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, people))
    : [];
  return files.map((each) => ({
    path: each.path,
    content: each.content,
    updatedBy: names.find((person) => person.id === each.updatedBy)?.name ?? null,
    updatedAt: each.updatedAt.toISOString(),
  }));
}

/** How many files each agent's memory holds. */
export async function memoryCounts(
  deps: AppDeps,
  agentIds: string[],
): Promise<Map<string, number>> {
  if (agentIds.length === 0) return new Map();
  const rows = await deps.db
    .select({ agentId: agentMemories.agentId, files: count() })
    .from(agentMemories)
    .where(inArray(agentMemories.agentId, agentIds))
    .groupBy(agentMemories.agentId);
  return new Map(rows.map((row) => [row.agentId, row.files]));
}

/**
 * Its memory forgotten where who reads it changes: all of it when its owner shares it (what it
 * kept for them alone does not go to others), or – kept to its owner again – what others wrote
 * last (`keptBy`: the owner).
 */
export async function forgetMemory(db: Executor, agentId: string, keptBy?: string) {
  await db
    .delete(agentMemories)
    .where(
      and(
        eq(agentMemories.agentId, agentId),
        keptBy
          ? or(isNull(agentMemories.updatedBy), ne(agentMemories.updatedBy, keptBy))
          : undefined,
      ),
    );
}

/** A person changes a file of the agent's memory on its page (an empty text deletes it). */
export async function keepMemory(
  deps: AppDeps,
  agentId: string,
  userId: string,
  rawPath: string,
  content: string,
): Promise<void> {
  const path = memoryPath(rawPath);
  if (!path)
    throw badRequest(
      `Eine Datei des Gedächtnisses liegt unter ${MEMORY_ROOT}, etwa ${MEMORY_ROOT}/notizen.md.`,
    );
  if (path === MEMORY_ROOT) throw badRequest('Gib eine Datei an.');
  if (content.length > MAX_MEMORY_FILE)
    throw badRequest(
      `Eine Datei hat höchstens ${MAX_MEMORY_FILE.toLocaleString('de-DE')} Zeichen.`,
    );
  const files = await filesOf(deps, agentId);
  const file = files.find((each) => each.path === path);
  if (!content.trim()) {
    const gone = files.filter((each) => each.path === path || each.path.startsWith(`${path}/`));
    if (gone.length > 0)
      await deps.db.delete(agentMemories).where(
        inArray(
          agentMemories.id,
          gone.map((each) => each.id),
        ),
      );
    return;
  }
  const values = { content, updatedBy: userId, updatedAt: deps.clock.now() };
  if (file) await deps.db.update(agentMemories).set(values).where(eq(agentMemories.id, file.id));
  else if (files.length >= MAX_FILES)
    throw badRequest(`Mehr als ${MAX_FILES} Dateien behält er nicht.`);
  else
    await deps.db
      .insert(agentMemories)
      .values({ id: crypto.randomUUID(), agentId, path, ...values });
}
