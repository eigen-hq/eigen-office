/* The chat's side panel opens by an event: ✨ stands in the header, the chat in the page. */

import type { Attachment } from '@slider/shared';

export const OPEN_CHAT_EVENT = 'slider:cloud-chat';

/** What the chat is asked to do at once (the companion's field). */
export interface ChatAsk {
  text: string;
  /** Files put on it: sent along. */
  attachments?: Attachment[];
}
