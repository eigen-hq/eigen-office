import { mailPersonLine, type MailMessage } from '@slider/shared';
import { formatDateTime } from '@/lib/format';

/** „Re: …“ – once, as the server writes it (not over an „AW:“). */
export function replySubject(subject: string) {
  const bare = subject.trim();
  return /^(re|aw)\s*:/i.test(bare) ? bare : `Re: ${bare}`;
}

/**
 * A mail passed on, as its words in a new one: room to write on top, then who wrote it, when,
 * about what, to whom – and what it said.
 */
export function forwardedText(message: MailMessage, from: string) {
  const head = [
    '---------- Weitergeleitete Nachricht ----------',
    `Von: ${from}`,
    `Datum: ${formatDateTime(message.sentAt)}`,
    `Betreff: ${message.subject}`,
    message.to.length > 0 ? `An: ${message.to.map(mailPersonLine).join(', ')}` : null,
    message.cc.length > 0 ? `Cc: ${message.cc.map(mailPersonLine).join(', ')}` : null,
  ].filter((line) => line !== null);
  return `\n\n${head.join('\n')}\n\n${message.text}`;
}
