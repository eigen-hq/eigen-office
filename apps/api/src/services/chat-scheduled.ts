import { and, asc, eq, inArray, lt, lte, ne } from 'drizzle-orm';
import { MAX_SCHEDULE_DAYS, type Attachment, type ChatScheduled } from '@slider/shared';
import {
  attachments as attachmentRows,
  cloudAgents,
  chatMessages,
  chatScheduled,
  users,
  type ChatScheduledRow,
} from '../db/schema';
import type { AppDeps } from '../deps';
import { badRequest, notFound } from '../http/errors';
import { claimAttachments } from './attachments';
import { BERLIN } from './calendar/agent-tools';
import { checkPost, postMessage, seenChannel, chatLive } from './chat';

/*
 * „Später senden“ (a right click on „Senden“; an app's `post_message` with a time): a
 * message kept apart from the conversation until it is due, seen by who planned it alone. Due, it
 * is posted as if sent that moment – `postMessage` checks everything again and
 * starts the agents named in it. Refused, it stays with why („Nicht gesendet: …“) until sent again
 * or deleted. Its files are taken while it waits, so the sweep of unsent ones leaves them. Posted,
 * the message takes its id: one out already (the server stopped before the plan went) is never
 * sent twice, nor its files – now the message's – freed by a „Löschen“.
 */

const scheduledNotFound = () => notFound('Diese geplante Nachricht gibt es nicht (mehr).');

/** Sent but never told back (the server stopped meanwhile): said so after this long. */
const STUCK_MS = 5 * 60_000;

/** Out already: the message posted under its id. */
async function posted(deps: AppDeps, id: string): Promise<boolean> {
  const [hit] = await deps.db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(eq(chatMessages.id, id));
  return Boolean(hit);
}

/**
 * When it goes: later than now, at most a year ahead. `waited`: the app may have held it without a
 * connection until its time was over – it goes now, not never.
 */
function sendTime(deps: AppDeps, sendAt: string, waited: boolean): Date {
  const at = new Date(sendAt);
  const now = deps.clock.now().getTime();
  if (Number.isNaN(at.getTime())) throw badRequest('Diesen Zeitpunkt gibt es nicht.');
  if (at.getTime() <= now) {
    if (waited) return new Date(now);
    throw badRequest('Dieser Zeitpunkt ist schon vorbei.');
  }
  if (at.getTime() > now + MAX_SCHEDULE_DAYS * 86_400_000)
    throw badRequest('Höchstens ein Jahr im Voraus.');
  return at;
}

/** Who planned it hears of it (their open tabs fetch the line above the field anew). */
function tell(row: Pick<ChatScheduledRow, 'workspaceId' | 'userId' | 'channelId'>) {
  chatLive.publish(row.workspaceId, new Set([row.userId]), {
    type: 'scheduled',
    channelId: row.channelId,
  });
}

async function toScheduled(deps: AppDeps, rows: ChatScheduledRow[]): Promise<ChatScheduled[]> {
  const agentIds = [...new Set(rows.map((row) => row.agentId).filter(Boolean))] as string[];
  const agents = agentIds.length
    ? await deps.db
        .select({ id: cloudAgents.id, title: cloudAgents.title })
        .from(cloudAgents)
        .where(inArray(cloudAgents.id, agentIds))
    : [];
  return rows.map((row) => {
    const agent = agents.find((one) => one.id === row.agentId);
    return {
      id: row.id,
      channelId: row.channelId,
      text: row.text,
      attachments: row.attachments,
      replyTo: row.replyTo,
      sendAt: row.sendAt.toISOString(),
      state: row.state,
      error: row.error,
      agent: row.agentId ? { id: row.agentId, title: agent?.title || 'Agent' } : null,
    };
  });
}

/**
 * Its files free again – to be posted with it, or put back into the field. Free from now: the
 * week files never sent are kept (`sweepAttachments`) counts anew, not from when they went up.
 */
async function release(deps: AppDeps, row: ChatScheduledRow) {
  const ids = row.attachments.map((one) => one.id);
  if (!ids.length) return;
  await deps.db
    .update(attachmentRows)
    .set({ takenAt: null, createdAt: deps.clock.now() })
    .where(and(inArray(attachmentRows.id, ids), eq(attachmentRows.userId, row.userId)));
}

/** Its files taken again while it waits (after a refused send). */
async function retake(deps: AppDeps, row: ChatScheduledRow) {
  const ids = row.attachments.map((one) => one.id);
  if (!ids.length) return;
  await deps.db
    .update(attachmentRows)
    .set({ takenAt: deps.clock.now() })
    .where(and(inArray(attachmentRows.id, ids), eq(attachmentRows.userId, row.userId)));
}

/** One's message of that id, planned or out already – `null`: none yet. */
async function plannedAs(
  deps: AppDeps,
  userId: string,
  id: string,
  { channelId, sendAt }: { channelId: string; sendAt: string },
): Promise<ChatScheduled | null> {
  const [row] = await deps.db.select().from(chatScheduled).where(eq(chatScheduled.id, id));
  if (row) {
    if (row.userId !== userId || row.channelId !== channelId) throw scheduledNotFound();
    return (await toScheduled(deps, [row]))[0]!;
  }
  const [out] = await deps.db.select().from(chatMessages).where(eq(chatMessages.id, id));
  if (!out) return null;
  if (out.userId !== userId || out.channelId !== channelId) throw scheduledNotFound();
  return {
    id,
    channelId,
    text: out.text,
    attachments: [],
    replyTo: out.replyTo,
    sendAt,
    state: 'sending',
    error: null,
    agent: null,
  };
}

/**
 * Plans a message: checked as if sent now, its files taken. `id`: the app's own – sent again, the
 * first answer lost, it is planned once.
 */
export async function scheduleMessage(
  deps: AppDeps,
  userId: string,
  channelId: string,
  input: {
    id?: string | undefined;
    text: string;
    attachments?: readonly string[];
    replyTo?: string;
    sendAt: string;
  },
  /** An AI plans it (`chat_scheduled.plain_links`). */
  plainLinks = false,
): Promise<ChatScheduled> {
  const known = input.id && (await plannedAs(deps, userId, input.id, { ...input, channelId }));
  if (known) return known;
  const text = input.text.trim();
  const wanted = input.attachments ?? [];
  if (!text && wanted.length === 0) throw badRequest('Schreib etwas.');
  const { row: channel } = await checkPost(deps, userId, channelId, input.replyTo);
  const sendAt = sendTime(deps, input.sendAt, !!input.id);
  const now = deps.clock.now();
  const files: Attachment[] = await claimAttachments(
    deps.db,
    now,
    userId,
    channel.workspaceId,
    wanted,
  );
  const [row] = await deps.db
    .insert(chatScheduled)
    .values({
      id: input.id ?? crypto.randomUUID(),
      workspaceId: channel.workspaceId,
      channelId: channel.id,
      userId,
      text,
      plainLinks,
      attachments: files,
      replyTo: input.replyTo ?? null,
      sendAt,
      createdAt: now,
    })
    .returning();
  tell(row!);
  return (await toScheduled(deps, [row!]))[0]!;
}

/**
 * An app's `post_message` with `send_at`: planned, answered with the time it goes and
 * the time now (Berlin) – their prompt knows the day alone, so a wrong guess shows and is put
 * right. Refused, the time now is said with why.
 */
export async function scheduleForTool(
  deps: AppDeps,
  userId: string,
  channelId: string,
  input: { text: string; attachments?: readonly string[]; replyTo?: string; sendAt: string },
): Promise<string> {
  const now = BERLIN.format(deps.clock.now());
  try {
    const planned = await scheduleMessage(deps, userId, channelId, input, true);
    return `Planned for ${BERLIN.format(new Date(planned.sendAt))} Berlin time (it is ${now} now) – until then only the person sees it, above their field; then it is posted.`;
  } catch (error) {
    if (error instanceof Error) error.message = `${error.message} (Berlin time now: ${now})`;
    throw error;
  }
}

/** The caller's planned messages of a conversation (their agents' too), the next first. */
export async function listScheduled(
  deps: AppDeps,
  userId: string,
  channelId: string,
): Promise<ChatScheduled[]> {
  await seenChannel(deps, userId, channelId);
  const rows = await deps.db
    .select()
    .from(chatScheduled)
    .where(and(eq(chatScheduled.userId, userId), eq(chatScheduled.channelId, channelId)))
    .orderBy(asc(chatScheduled.sendAt))
    .limit(100);
  return toScheduled(deps, rows);
}

async function loadMine(deps: AppDeps, userId: string, id: string) {
  const [row] = await deps.db.select().from(chatScheduled).where(eq(chatScheduled.id, id));
  if (!row || row.userId !== userId) throw scheduledNotFound();
  return row;
}

/**
 * „Löschen“ (and „Bearbeiten“, which puts it back into the field): gone, its files free again –
 * what it was is answered, to be typed on.
 */
export async function deleteScheduled(
  deps: AppDeps,
  userId: string,
  id: string,
): Promise<ChatScheduled> {
  const mine = await loadMine(deps, userId, id);
  if (await posted(deps, mine.id)) {
    await deps.db.delete(chatScheduled).where(eq(chatScheduled.id, mine.id));
    tell(mine);
    throw badRequest('Sie steht schon im Gespräch.');
  }
  // Not while it goes out: its files are the message's then.
  const [row] = await deps.db
    .delete(chatScheduled)
    .where(and(eq(chatScheduled.id, mine.id), ne(chatScheduled.state, 'sending')))
    .returning();
  if (!row) throw badRequest('Sie wird gerade gesendet.');
  await release(deps, row);
  tell(row);
  return (await toScheduled(deps, [row]))[0]!;
}

/** Posts a claimed one (`sending`): gone once out; refused, kept with why. */
async function fire(deps: AppDeps, row: ChatScheduledRow) {
  if (await posted(deps, row.id)) {
    await deps.db.delete(chatScheduled).where(eq(chatScheduled.id, row.id));
    tell(row);
    return;
  }
  await release(deps, row);
  try {
    if (row.agentId) {
      // Planned by an agent before: agents write nothing any more, the person sees why.
      throw badRequest('Agenten schreiben keine Nachrichten mehr.');
    } else {
      const [user] = await deps.db.select().from(users).where(eq(users.id, row.userId));
      if (!user) throw badRequest('Diese Person gibt es nicht mehr.');
      await postMessage(
        deps,
        row.userId,
        row.channelId,
        row.text,
        row.attachments.map((one) => one.id),
        row.replyTo ?? undefined,
        row.id,
        undefined,
        { plainLinks: row.plainLinks },
      );
    }
    await deps.db.delete(chatScheduled).where(eq(chatScheduled.id, row.id));
  } catch (error) {
    // Out already, a step after it failed (telling the others, its files' list): done.
    if (await posted(deps, row.id)) {
      await deps.db.delete(chatScheduled).where(eq(chatScheduled.id, row.id));
      tell(row);
      return;
    }
    await retake(deps, row);
    await deps.db
      .update(chatScheduled)
      .set({ state: 'failed', error: error instanceof Error ? error.message : String(error) })
      .where(eq(chatScheduled.id, row.id));
  }
  tell(row);
}

/**
 * Takes it to send – once: another round (or a second server) finds it taken. Its time becomes
 * now: one stuck sending is told by when sending began, not when it was planned (sent again long
 * after it was due, it is not taken for stuck while it goes out).
 */
async function claim(deps: AppDeps, id: string, from: ChatScheduledRow['state'][]) {
  const [row] = await deps.db
    .update(chatScheduled)
    .set({ state: 'sending', error: null, sendAt: deps.clock.now() })
    .where(and(eq(chatScheduled.id, id), inArray(chatScheduled.state, from)))
    .returning();
  return row;
}

/** „Jetzt senden“ (and „Erneut senden“ on a refused one): out at once. */
export async function sendScheduledNow(deps: AppDeps, userId: string, id: string): Promise<void> {
  const mine = await loadMine(deps, userId, id);
  const row = await claim(deps, mine.id, ['waiting', 'failed']);
  if (!row) throw badRequest('Sie wird gerade gesendet.');
  await fire(deps, row);
  const [left] = await deps.db.select().from(chatScheduled).where(eq(chatScheduled.id, id));
  if (left?.error) throw badRequest(left.error);
}

/**
 * The server's round (every few seconds): what is due goes out; one stuck sending (begun more than
 * `STUCK_MS` ago, `claim`) is said so.
 */
export async function sendDueScheduled(deps: AppDeps): Promise<void> {
  const now = deps.clock.now();
  await deps.db
    .update(chatScheduled)
    .set({ state: 'failed', error: 'Unterbrochen – sieh nach, ob sie schon im Gespräch steht.' })
    .where(
      and(
        eq(chatScheduled.state, 'sending'),
        lt(chatScheduled.sendAt, new Date(now.getTime() - STUCK_MS)),
      ),
    );
  const due = await deps.db
    .select({ id: chatScheduled.id })
    .from(chatScheduled)
    .where(and(eq(chatScheduled.state, 'waiting'), lte(chatScheduled.sendAt, now)))
    .orderBy(asc(chatScheduled.sendAt))
    .limit(50);
  for (const { id } of due) {
    const row = await claim(deps, id, ['waiting']);
    if (row) await fire(deps, row);
  }
}
