import { messageLine, type ChatMessage, type ChatReplyQuote } from '@slider/shared';

/** The quote of a message one answers, as the server would give it. */
export const quoteOf = (message: ChatMessage): ChatReplyQuote => ({
  id: message.id,
  name: message.agent?.title ?? message.author?.name ?? null,
  text: messageLine({ text: message.text }),
  deleted: message.deleted,
});
