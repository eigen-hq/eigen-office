import type { Mail } from './mail';

/** A test on a mail – what a rule asks. Combine them with {@link all}, {@link any}, {@link not}. */
export type Test = (mail: Mail) => boolean;

/** The header is there (with `value`: one of its values matches). */
export const header =
  (name: string, value?: RegExp): Test =>
  (mail) => {
    const found = mail.header(name);
    if (found === undefined) return false;
    return value ? value.test(found) : true;
  };

/** Any header whose name matches – for a sending service's own `X-…` headers. */
export const headerNamed =
  (name: RegExp): Test =>
  (mail) =>
    mail.headerNames.some((one) => name.test(one));

/**
 * The sender's domain is one of these, or under one (`github.com` takes
 * `notifications.github.com`). A whole address (`billing@acme.com`) matches only itself.
 */
export const from = (...senders: readonly string[]): Test => {
  const wanted = senders.map((one) => one.toLowerCase().trim());
  return (mail) =>
    wanted.some((one) =>
      one.includes('@')
        ? mail.address === one
        : mail.domain === one || mail.domain.endsWith(`.${one}`),
    );
};

/** The part before the @ matches (`noreply`, `newsletter` …). */
export const localPart =
  (pattern: RegExp): Test =>
  (mail) =>
    pattern.test(mail.local);

export const subject =
  (pattern: RegExp): Test =>
  (mail) =>
    pattern.test(mail.subject);

export const body =
  (pattern: RegExp): Test =>
  (mail) =>
    pattern.test(mail.text);

/** An attachment whose (lower-case) file name or content type matches. */
export const attachment =
  (match: { filename?: RegExp; contentType?: RegExp }): Test =>
  (mail) =>
    mail.attachments.some(
      (one) =>
        (!match.filename || match.filename.test(one.filename)) &&
        (!match.contentType || match.contentType.test(one.contentType)),
    );

/** Someone the reader has written to (`MailInput.known`). */
export const known: Test = (mail) => mail.known === true;

/** A reply in a conversation (`In-Reply-To` or `References`). */
export const isReply: Test = (mail) => mail.has('in-reply-to') || mail.has('references');

export const all =
  (...tests: Test[]): Test =>
  (mail) =>
    tests.every((test) => test(mail));

export const any =
  (...tests: Test[]): Test =>
  (mail) =>
    tests.some((test) => test(mail));

export const not =
  (test: Test): Test =>
  (mail) =>
    !test(mail);
