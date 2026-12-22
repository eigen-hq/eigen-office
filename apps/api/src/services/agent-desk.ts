import { asc, eq, inArray } from 'drizzle-orm';
import { MAX_CLOUD_AGENT_FILES } from '@slider/shared';
import type { Executor } from '../db/client';
import { cloudAgentFiles } from '../db/schema';
import { ToolChatError } from './tool-chat';

/**
 * Room for `more` things on an agent's desk. One that stands for a place works on for years: the
 * oldest things done make room; what still waits to be taken over stays, and then it is full.
 */
export async function makeDeskRoom(db: Executor, agentId: string, more = 1): Promise<void> {
  const desk = await db
    .select({ id: cloudAgentFiles.id, status: cloudAgentFiles.status })
    .from(cloudAgentFiles)
    .where(eq(cloudAgentFiles.agentId, agentId))
    .orderBy(asc(cloudAgentFiles.createdAt));
  const over = desk.length + more - MAX_CLOUD_AGENT_FILES;
  if (over <= 0) return;
  const done = desk.filter((each) => each.status !== 'open').slice(0, over);
  if (done.length < over) throw new ToolChatError('The desk is full: nothing more in this chat.');
  const gone = done.map((each) => each.id);
  await db.delete(cloudAgentFiles).where(inArray(cloudAgentFiles.id, gone));
}
