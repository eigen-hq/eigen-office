import { createTransport, type Transporter } from 'nodemailer';
import type { SmtpConfig } from '../config';
import type { Logger } from '../logger';

/** A file the mail carries – shown in its HTML part through `cid:<cid>` when it has one. */
export interface MailAttachment {
  cid?: string;
  filename: string;
  contentType: string;
  content: Buffer;
}

/** Outgoing e-mail: the website's contact form. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: MailAttachment[];
  /** Where a reply goes, e.g. the sender of a contact message. */
  replyTo?: string;
  /**
   * Whose mail it is, as the sender's name („Robert Hofmann (über Slider)“) – the address stays
   * the instance's own: one claiming the person's own domain fails SPF/DMARC and lands in spam.
   */
  fromName?: string;
}

/** The address in a `from` like „Slider <noreply@example.org>“ (or the bare address). */
const fromAddress = (from: string): string => /<([^>]+)>/.exec(from)?.[1]?.trim() ?? from.trim();

export interface Mailer {
  /** `false` when no SMTP server is configured. */
  readonly configured: boolean;
  send(message: MailMessage): Promise<void>;
}

/**
 * Invites wait for the mail inside the request, so a blocked port (many hosters drop outgoing
 * 25/465) must fail within seconds – nodemailer's defaults wait 2 minutes, longer than proxies
 * like Cloudflare keep the request open. The invite stands either way; the link is shown.
 */
const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
};

/** Sends through SMTP (`SMTP_URL`, e.g. `smtps://user:pass@host:465`). */
class SmtpMailer implements Mailer {
  readonly configured = true;
  private readonly transport: Transporter;

  constructor(
    private readonly config: SmtpConfig,
    timeouts: typeof SMTP_TIMEOUTS = SMTP_TIMEOUTS,
  ) {
    this.transport = createTransport({ url: config.url, ...timeouts });
  }

  async send({ fromName, ...message }: MailMessage): Promise<void> {
    const from = fromName
      ? { name: fromName, address: fromAddress(this.config.from) }
      : this.config.from;
    await this.transport.sendMail({ from, ...message });
  }
}

/** Without SMTP: nothing is sent, and callers check `configured` before promising a mail. */
export class NullMailer implements Mailer {
  readonly configured = false;
  constructor(private readonly log?: Logger) {}

  async send(message: MailMessage): Promise<void> {
    this.log?.warn(`No SMTP configured – mail to ${message.to} ("${message.subject}") not sent.`);
  }
}

/**
 * Development without SMTP: logs every mail (with its link) to the console instead of sending
 * it, so invitations can be tried right away. Never used in production.
 */
class DevMailer implements Mailer {
  readonly configured = true;
  constructor(private readonly log: Logger) {}

  async send(message: MailMessage): Promise<void> {
    this.log.info(
      [
        `[dev mail] to ${message.to}: ${message.subject}`,
        ...message.text
          .trim()
          .split('\n')
          .map((line) => `  ${line}`),
      ].join('\n'),
    );
  }
}

/** For tests: keeps every message. */
export class RecordingMailer implements Mailer {
  readonly configured = true;
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}

/** For tests: a mail server that refuses everything. */
export class FailingMailer implements Mailer {
  readonly configured = true;

  async send(): Promise<void> {
    throw new Error('SMTP refused');
  }
}

/** SMTP when configured; without it a {@link DevMailer} in development, else nothing. */
export const createMailer = (
  config: SmtpConfig | null,
  log: Logger,
  env: 'development' | 'production' | 'test' = 'production',
): Mailer => {
  if (config) return new SmtpMailer(config);
  return env === 'development' ? new DevMailer(log) : new NullMailer(log);
};
