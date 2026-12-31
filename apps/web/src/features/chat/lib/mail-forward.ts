import { mailPersonLine, MAX_MESSAGE_LENGTH, type MailMessage } from '@slider/shared';
import { formatDateTime } from '@/lib/format';
import { t } from '@/lib/i18n';

/** „Re: …“ – once, as the server writes it (not over an „AW:“). */
export function replySubject(subject: string) {
  const bare = subject.trim();
  return /^(re|aw)\s*:/i.test(bare) ? bare : t('Re: {{bare}}', { bare });
}

/**
 * A mail passed on, as its words in a new one: room to write on top, then who wrote it, when,
 * about what, to whom – and what it said.
 */
export function forwardedText(message: MailMessage, from: string) {
  const head = [
    t('---------- Weitergeleitete Nachricht ----------'),
    t('Von: {{from}}', { from }),
    t('Datum: {{datetime}}', { datetime: formatDateTime(message.sentAt) }),
    t('Betreff: {{subject}}', { subject: message.subject }),
    message.to.length > 0
      ? t('An: {{map}}', { map: message.to.map(mailPersonLine).join(', ') })
      : null,
    message.cc.length > 0
      ? t('Cc: {{map}}', { map: message.cc.map(mailPersonLine).join(', ') })
      : null,
  ].filter((line) => line !== null);
  return `\n\n${head.join('\n')}\n\n${message.text}`;
}

/**
 * A mail passed on into a chat: who wrote it and when, then what it said – its subject stands over
 * the message by itself. Longer than a message may be, it is cut, and says so.
 */
export function forwardedChatText(message: MailMessage, from: string) {
  const text = [
    t('Von: {{from}}', { from }),
    t('Datum: {{datetime}}', { datetime: formatDateTime(message.sentAt) }),
    '',
    message.text.trim(),
  ]
    .join('\n')
    .trim();
  if (text.length <= MAX_MESSAGE_LENGTH) return text;
  const cut = t('… (gekürzt, die ganze Mail ist länger)');
  return `${text.slice(0, MAX_MESSAGE_LENGTH - cut.length - 2).trimEnd()}\n\n${cut}`;
}
