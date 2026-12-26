import { classify } from '@eigen/mail-labels';
import type { MailPerson } from '@slider/shared';

/*
 * What kind of mail it is (`@eigen/mail-labels`: news, promotion, notification, invoice,
 * calendar, social, person) – no AI, from its headers, sender and files. `null`: not sure (the AI
 * or its person decides later). Kept on each mail as it comes in; a conversation shows its latest
 * received mail's.
 */

/**
 * The headers as they came – mailparser's `headers` joins the `List-*` ones into one `list` and
 * keeps structured values, so the rules read its raw lines (unfolded).
 */
export function headerPairs(lines: readonly { line: string }[]): [string, string][] {
  return lines.flatMap(({ line }) => {
    const colon = line.indexOf(':');
    if (colon < 1) return [];
    return [
      [
        line.slice(0, colon).trim(),
        line
          .slice(colon + 1)
          .replace(/\r?\n[ \t]+/g, ' ')
          .trim(),
      ],
    ];
  });
}

/** A received mail's label as it comes in. */
export function labelOf(mail: {
  headers: [string, string][];
  from: MailPerson;
  subject: string;
  /** Its plain text – links into articles say news, prices say an offer. */
  text: string;
  files: readonly { filename?: string; contentType?: string }[];
  /** Someone the mailbox has written to – only where the sender's domain vouched (`auth` pass). */
  known: boolean;
}): string | null {
  return classify({
    headers: mail.headers,
    from: { address: mail.from.address, name: mail.from.name },
    subject: mail.subject,
    text: mail.text,
    attachments: mail.files,
    known: mail.known,
  }).label;
}

/**
 * A mail kept without a label (its rules were not sure): from what was kept of it – its unsubscribe link, whether
 * it answers, its sender, subject and files. Fewer signs, the same rules.
 */
export function keptLabelOf(mail: {
  from: MailPerson;
  subject: string;
  unsubscribe: unknown;
  inReplyTo: string | null;
  attachments: readonly { name: string; type: string }[];
}): string | null {
  const headers: [string, string][] = [];
  if (mail.unsubscribe) headers.push(['List-Unsubscribe', '<kept>']);
  if (mail.inReplyTo) headers.push(['In-Reply-To', mail.inReplyTo]);
  return classify({
    headers,
    from: { address: mail.from.address, name: mail.from.name },
    subject: mail.subject,
    attachments: mail.attachments.map((file) => ({ filename: file.name, contentType: file.type })),
  }).label;
}
