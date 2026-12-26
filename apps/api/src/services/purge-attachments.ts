import { inArray } from 'drizzle-orm';
import { isCloudReference, type Attachment } from '@slider/shared';
import type { Executor } from '../db/client';
import {
  calendarEvents,
  documentComments,
  pdfComments,
  chatMessages,
  chatScheduled,
  todos,
} from '../db/schema';

/*
 * The files put on what is written: comments, messages, to-dos, events. Their rows go with what
 * they are on through the database (cascades), the files themselves would stay: nothing points at
 * them any more. Gathered before the final delete, removed after it (`deleteAttachments`). In the trash
 * they stay, with what they are on.
 */

/** How many ids go into one query. */
const CHUNK = 500;

/**
 * The files of planned messages („Später senden“) being deleted – but not of one posted already
 * (stuck or refused after it went out): the message has them now under the plan's id.
 */
export async function unsentPlanFiles(
  db: Executor,
  planned: readonly { id: string; attachments: Attachment[] | null }[],
): Promise<Attachment[]> {
  const ids = planned.map((row) => row.id);
  const out = new Set<string>();
  for (let from = 0; from < ids.length; from += CHUNK)
    for (const row of await db
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(inArray(chatMessages.id, ids.slice(from, from + CHUNK))))
      out.add(row.id);
  return planned.filter((row) => !out.has(row.id)).flatMap((row) => row.attachments ?? []);
}

/**
 * The files on what goes with these through the database – the comments of Cloud files
 * (`nodeIds`: documents, PDFs), a conversation's messages
 * (`channelIds`, an agent's chats among them), to-dos (`todoIds`), the events of calendars
 * (`calendarIds`) – gathered before the delete, removed after it (`deleteAttachments`). Not the
 * Cloud files and folders they point to.
 */
export async function attachmentsOf(
  db: Executor,
  of: {
    nodeIds?: readonly string[];
    channelIds?: readonly string[];
    todoIds?: readonly string[];
    calendarIds?: readonly string[];
  },
): Promise<Attachment[]> {
  const found: Attachment[] = [];
  const gather = async (
    ids: readonly string[] | undefined,
    read: (chunk: string[]) => Promise<{ attachments: Attachment[] | null }[]>,
  ) => {
    const all = [...(ids ?? [])];
    for (let from = 0; from < all.length; from += CHUNK)
      for (const row of await read(all.slice(from, from + CHUNK)))
        found.push(...(row.attachments ?? []));
  };
  await gather(of.nodeIds, (ids) =>
    db
      .select({ attachments: documentComments.attachments })
      .from(documentComments)
      .where(inArray(documentComments.documentId, ids)),
  );
  await gather(of.nodeIds, (ids) =>
    db
      .select({ attachments: pdfComments.attachments })
      .from(pdfComments)
      .where(inArray(pdfComments.pdfId, ids)),
  );
  await gather(of.channelIds, (ids) =>
    db
      .select({ attachments: chatMessages.attachments })
      .from(chatMessages)
      .where(inArray(chatMessages.channelId, ids)),
  );
  // What was planned there („Später senden“) and holds its files while it waits.
  await gather(of.channelIds, (ids) =>
    db
      .select({ attachments: chatScheduled.attachments })
      .from(chatScheduled)
      .where(inArray(chatScheduled.channelId, ids)),
  );
  await gather(of.todoIds, (ids) =>
    db.select({ attachments: todos.attachments }).from(todos).where(inArray(todos.id, ids)),
  );
  await gather(of.calendarIds, (ids) =>
    db
      .select({ attachments: calendarEvents.attachments })
      .from(calendarEvents)
      .where(inArray(calendarEvents.calendarId, ids)),
  );
  return found.filter((one) => !isCloudReference(one));
}
