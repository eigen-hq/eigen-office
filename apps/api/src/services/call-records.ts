import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  DELETED_ACCOUNT_NAME,
  type AccountAuthor,
  type Author,
  type CallBrief,
  type CallRecord,
  type CallRecordLink,
  type ChatChannelKind,
  type Viewer,
} from '@slider/shared';
import type { Executor } from '../db/client';
import { callRecords, chatMessages } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, notFound } from '../http/errors';
import { cloudContext, loadNode } from './cloud/context';
import { agentFor } from './cloud-agents';
import { conversationForCall, keepCallInConversation } from './chat';

/**
 * Calls that are over, kept (`call_records`): when, how long and who was in it, once two were. It
 * stands in its conversation as one message (`keepCallInConversation`) – seen by who sees the
 * conversation. Older ones hold more, shown as it was kept: what was said, notes, what was sent to
 * agents – and calls with an agent alone, seen by who sees the agent.
 * Personal data: in the account export (`callsOf`) and anonymised on deletion
 * (`anonymiseCalls`); it goes with its conversation or agent.
 */

const callNotFound = () => notFound('Diesen Anruf gibt es nicht.');

/** A call as the hub hands it over when it ends. */
export interface KeptCall {
  id: string;
  workspaceId: string;
  /** Its conversation. */
  channelId: string;
  areaId: string | null;
  kind: ChatChannelKind;
  title: string;
  startedBy: AccountAuthor;
  startedAt: Date;
  endedAt: Date;
  joined: AccountAuthor[];
}

/** Keeps a call that is over and puts it into its conversation. */
export async function keepCall(deps: AppDeps, call: KeptCall): Promise<void> {
  await deps.db.insert(callRecords).values({
    id: call.id,
    workspaceId: call.workspaceId,
    channelId: call.channelId,
    areaId: call.areaId,
    kind: call.kind,
    title: call.title,
    startedBy: call.startedBy.id,
    personIds: call.joined.map((each) => each.id),
    people: call.joined,
    lines: [],
    orders: [],
    notesState: 'none',
    startedAt: call.startedAt,
    endedAt: call.endedAt,
  });
  await keepCallInConversation(deps, {
    id: call.id,
    channelId: call.channelId,
    startedBy: call.startedBy.id,
    text: `Anruf (${minutesOf(call.startedAt, call.endedAt)} Min.) mit ${call.joined.map((each) => each.name).join(', ')}`,
    brief: {
      id: call.id,
      startedAt: call.startedAt.toISOString(),
      endedAt: call.endedAt.toISOString(),
      people: call.joined,
      summary: null,
    },
  });
}

const minutesOf = (startedAt: Date, endedAt: Date) =>
  Math.max(1, Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000));

/**
 * A call that is over, for who may see it (404 otherwise): a conversation's call for who sees the
 * conversation now, an older call with an agent for who sees the agent.
 */
export async function getCallRecord(
  deps: AppDeps,
  viewer: Viewer,
  callId: string,
): Promise<CallRecord> {
  const userId = viewer.author.id;
  const [row] = await deps.db.select().from(callRecords).where(eq(callRecords.id, callId));
  if (!row) throw callNotFound();
  try {
    if (row.channelId) await conversationForCall(deps, userId, row.channelId);
    else if (row.agentId) await agentFor(deps, userId, row.agentId);
    else throw callNotFound();
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403))
      throw callNotFound();
    throw error;
  }
  const notes = row.notes
    ? { ...row.notes, links: await visibleLinks(deps, row.workspaceId, userId, row.notes.links) }
    : null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    channelId: row.channelId,
    agentId: row.agentId,
    areaId: row.areaId,
    kind: row.kind,
    title: row.title,
    startedBy: row.people.find((each) => each.id === row.startedBy) ?? null,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    people: row.people,
    lines: row.lines,
    orders: row.orders,
    notes,
  };
}

/** Only the links the viewer may open: what is not theirs to see is not named to them either. */
async function visibleLinks(
  deps: AppDeps,
  workspaceId: string,
  userId: string,
  links: readonly CallRecordLink[],
): Promise<CallRecordLink[]> {
  const ctx = await cloudContext(deps.db, workspaceId, userId).catch(() => null);
  if (!ctx) return [];
  const shown: CallRecordLink[] = [];
  for (const link of links) {
    const sees =
      link.kind === 'area'
        ? Boolean(ctx.areas.get(link.id)?.access)
        : link.kind === 'agent'
          ? await agentFor(deps, userId, link.id).then(
              () => true,
              () => false,
            )
          : await loadNode(deps, userId, link.id).then(
              () => true,
              () => false,
            );
    if (sees) shown.push(link);
  }
  return shown;
}

/** The calls these chat entries are, as the chat shows them. */
export async function callBriefs(
  deps: Pick<AppDeps, 'db'>,
  callIds: readonly string[],
): Promise<Map<string, CallBrief>> {
  const briefs = new Map<string, CallBrief>();
  if (callIds.length === 0) return briefs;
  const rows = await deps.db
    .select()
    .from(callRecords)
    .where(inArray(callRecords.id, [...new Set(callIds)]));
  for (const row of rows)
    briefs.set(row.id, {
      id: row.id,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt.toISOString(),
      people: row.people,
      summary: row.notes?.summary.slice(0, 240) || null,
    });
  return briefs;
}

// ── Personal data ───────────────────────────────────────────────────────────

/**
 * The account export: the calls the person was in – when, where, with whom, their own words
 * (not what others said) and the notes written after it.
 */
export async function callsOf(deps: Pick<AppDeps, 'db'>, userId: string) {
  const rows = await deps.db
    .select()
    .from(callRecords)
    .where(sql`${callRecords.personIds} @> ${JSON.stringify([userId])}::jsonb`);
  return rows
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((row) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      where: row.channelId
        ? { conversationId: row.channelId, name: row.title || null }
        : { agentId: row.agentId, name: row.title },
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt.toISOString(),
      people: row.people.map((each) => each.name),
      said: row.lines
        .filter((line) => line.userId === userId)
        .map((line) => ({ text: line.text, at: line.at })),
      notes: row.notes
        ? {
            summary: row.notes.summary,
            decisions: row.notes.decisions,
            todos: row.notes.todos,
            open: row.notes.open,
          }
        : null,
    }));
}

/**
 * Deleting an account: the calls the person was alone in with an agent go; in the others they
 * read as the deleted account – their name in the list, on their turns and in the notes – with
 * their words kept for who took part (as comments stay, anonymised).
 */
export async function anonymiseCalls(
  tx: Executor,
  userId: string,
  deletedId: string,
  name: string,
) {
  const rows = await tx
    .select()
    .from(callRecords)
    .where(sql`${callRecords.personIds} @> ${JSON.stringify([userId])}::jsonb`);
  const deleted: Author = {
    id: deletedId,
    name: DELETED_ACCOUNT_NAME,
    type: 'deleted',
    color: 'deleted',
  };
  const full = name.trim();
  const first = full.split(/\s+/)[0] ?? '';
  const words = [full, first].filter((word) => word.length >= 2);
  const scrub = (text: string) =>
    words.reduce(
      (out, word) =>
        out.replace(
          new RegExp(
            `(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
            'giu',
          ),
          DELETED_ACCOUNT_NAME,
        ),
      text,
    );
  for (const row of rows) {
    const others = row.personIds.filter((id) => id !== userId);
    if (others.length === 0) {
      await tx.delete(callRecords).where(eq(callRecords.id, row.id));
      continue;
    }
    await tx
      .update(callRecords)
      .set({
        personIds: others,
        people: row.people.map((each) => (each.id === userId ? deleted : each)),
        lines: row.lines.map((line) =>
          line.userId === userId
            ? { ...line, userId: deletedId, name: DELETED_ACCOUNT_NAME }
            : { ...line, text: scrub(line.text) },
        ),
        orders: row.orders.map((order) => ({
          ...order,
          sentBy: order.sentBy === full ? DELETED_ACCOUNT_NAME : order.sentBy,
        })),
        notes: row.notes
          ? {
              ...row.notes,
              summary: scrub(row.notes.summary),
              decisions: row.notes.decisions.map(scrub),
              todos: row.notes.todos.map((todo) => ({
                text: scrub(todo.text),
                who:
                  todo.who && words.some((word) => todo.who === word)
                    ? DELETED_ACCOUNT_NAME
                    : todo.who,
              })),
              open: row.notes.open.map(scrub),
            }
          : null,
      })
      .where(and(eq(callRecords.id, row.id)));
    // Its entry in the conversation names who was in it.
    const entries = await tx
      .select({ id: chatMessages.id, text: chatMessages.text })
      .from(chatMessages)
      .where(eq(chatMessages.callId, row.id));
    for (const entry of entries)
      await tx
        .update(chatMessages)
        .set({ text: scrub(entry.text) })
        .where(eq(chatMessages.id, entry.id));
  }
}
