/* The chat's side panel opens and closes by events: ✨ stands in the header, the chat in the page. */

import type { Attachment } from '@slider/shared';

export const OPEN_CHAT_EVENT = 'slider:cloud-chat';
const CLOSE_CHAT_EVENT = 'slider:cloud-chat-close';

/** What a menu asks the chat to do at once, and where. */
export interface ChatAsk {
  text: string;
  /** Files put on it (the companion's field): sent along. */
  attachments?: Attachment[];
  folderId?: string | null;
  areaId?: string | null;
}

/** Opens the chat and sends `text` – „Aufräumen“ in a menu: the AI tidies that place. */
export function askCloudChat(ask: ChatAsk) {
  window.dispatchEvent(new CustomEvent<ChatAsk>(OPEN_CHAT_EVENT, { detail: ask }));
}

/** Closes the chat: another side panel takes its place. */
export function closeCloudChat() {
  window.dispatchEvent(new Event(CLOSE_CHAT_EVENT));
}

/** Told when the chat is closed from elsewhere. */
export function onCloudChatClosed(close: () => void) {
  window.addEventListener(CLOSE_CHAT_EVENT, close);
  return () => window.removeEventListener(CLOSE_CHAT_EVENT, close);
}
