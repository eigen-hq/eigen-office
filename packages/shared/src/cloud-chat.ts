import { z } from 'zod';
import { attachmentIdsSchema, attachmentSchema, MAX_ATTACHMENTS } from './attachments';
import { MAX_CALL_HERE } from './calls';

/** Longest message one writes to the AI (in Cloud, on the start, to an agent). */
export const MAX_CHAT_MESSAGE = 8000;
/** Longest message the AI is given of the chat so far (a longer answer is cut). */
export const MAX_CHAT_TEXT = 60_000;
/** Messages of the chat so far the AI is given (the latest ones; older fall away). */
export const MAX_CHAT_MESSAGES = 40;

/** How an answer of the AI ended (`stopped`: the person stopped it). */
export type ChatAnswerState = 'done' | 'failed' | 'stopped';

/*
 * The AI in Cloud (✨ beside the files): one person's chat with the workspace's AI in a side
 * panel. It looks through the files the person may see,
 * finds things, names them, makes folders and tidies – with the person's own rights, nothing
 * more. The chat lives in the page (not kept on the server): each message brings the talk so far.
 */

export const cloudChatInputSchema = z.object({
  /** May stay empty where files are put on it. */
  text: z.string().trim().max(MAX_CHAT_MESSAGE),
  /** Files put on the message (`attachments`): the AI reads them. */
  attachments: attachmentIdsSchema,
  /** The chat so far, oldest first – with the files put on one's messages before. */
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(MAX_CHAT_TEXT),
        attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
      }),
    )
    .max(MAX_CHAT_MESSAGES)
    .default([]),
  /** Where the person is: the open folder, or the area whose top is open. */
  folderId: z.string().min(1).max(100).nullable().optional(),
  areaId: z.string().min(1).max(100).nullable().optional(),
  /** The file open in front of the person (a document in Writer, a PDF in Reader): „das hier“. */
  fileId: z.string().min(1).max(100).nullable().optional(),
  /**
   * Asked from the phone beside the computer (`features/companion`): what the computer's page
   * shows (its `useCallHere` lines) – „das hier“, „diese Mail“ mean that.
   */
  here: z.string().max(MAX_CALL_HERE).optional(),
});
export type CloudChatInput = z.input<typeof cloudChatInputSchema>;

/**
 * What the answer's stream tells: `text` – its next words; `reading` – what the AI does now
 * („Sucht im Web …“; `app`: it does it in Slider, shown with Slider's mark); `error` – it failed
 * (German); `done` – over; `changed` – files were touched.
 */
export type CloudChatEvent =
  | { type: 'text'; text: string }
  | { type: 'reading'; label: string; app?: 'slider' }
  | { type: 'error'; message: string }
  | { type: 'done'; state: ChatAnswerState }
  | { type: 'changed' };
