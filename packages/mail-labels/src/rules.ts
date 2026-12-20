import {
  all,
  any,
  attachment,
  from,
  header,
  headerNamed,
  isReply,
  known,
  localPart,
  not,
  subject,
  type Test,
} from './match';

/**
 * One sign of a label: when `test` holds, `weight` counts towards `label` (a negative weight
 * counts against it). `id` is how you change its weight or switch it off; `reason` says in plain
 * words why it matched.
 */
export interface Rule {
  id: string;
  label: string;
  weight: number;
  reason: string;
  test: Test;
}

/** The labels the default rules give, in the order they win a tie. */
export const DEFAULT_LABELS = [
  'calendar',
  'invoice',
  'social',
  'notification',
  'promotion',
  'newsletter',
  'person',
] as const;

export type DefaultLabel = (typeof DEFAULT_LABELS)[number];

/** Social networks: what they send is about one's account there. */
export const SOCIAL_SENDERS = [
  'linkedin.com',
  'facebookmail.com',
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'xing.com',
  'reddit.com',
  'redditmail.com',
  'pinterest.com',
  'tiktok.com',
  'youtube.com',
  'discord.com',
  'meetup.com',
  'strava.com',
];

/**
 * Services whose mail is about something one did or that happened in one's account – even when it
 * carries an unsubscribe link (where a newsletter rule alone would get it wrong).
 */
export const NOTIFICATION_SENDERS = [
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'atlassian.net',
  'atlassian.com',
  'slack.com',
  'notion.so',
  'linear.app',
  'figma.com',
  'vercel.com',
  'netlify.com',
  'sentry.io',
  'stripe.com',
  'paypal.com',
  'paypal.de',
  'accounts.google.com',
  'id.apple.com',
  'apple.com',
  'microsoft.com',
  'microsoftonline.com',
  'dropbox.com',
  'zoom.us',
  'calendly.com',
  'docusign.net',
  'dhl.de',
  'dhl.com',
  'dpd.de',
  'hermesworld.com',
  'myhermes.de',
  'ups.com',
  'gls-group.eu',
  'deutschepost.de',
];

/** Sending services whose own headers mark mail sent to many at once. */
const BULK_SERVICE_HEADER =
  /^(x-campaign|x-campaignid|x-mc-user|x-mailchimp-|x-mailgun-|x-sg-eid|x-sib-|x-mailjet-|x-klaviyo-|x-hubspot-|x-mkto-|x-newsletter|x-cleverreach-|x-rapidmail-|x-emarsys-|x-sfmc-|x-braze-|x-customerio-)/;

const NOREPLY =
  /^(no-?reply|do-?not-?reply|donotreply|noreply[-.+].*|notifications?|alerts?|notify|mailer-daemon|postmaster|system|automated|auto-?confirm)$/;
const NEWSLETTER_SENDER = /^(newsletter|news|digest|weekly|updates?|info|hello|hallo|team)$/;
const PROMOTION_SENDER = /^(marketing|offers?|angebote?|promo(tions?)?|deals?|sale|shop|store)$/;

const PROMOTION_SUBJECT =
  /(\d+\s?%|rabatt|gutschein|sale\b|black friday|cyber monday|angebot|deal|sparen|gratis|kostenlos testen|nur heute|last chance|letzte chance|discount|coupon|% off|free shipping|versandkostenfrei)/i;
const NOTIFICATION_SUBJECT =
  /(passwort|password|anmeldung|sign[- ]?in|login|verif|bestätig|confirm|sicherheitscode|security code|verification code|einmalcode|ihre bestellung|your order|order confirmation|bestellbestätigung|versandt|shipped|sendung|delivery|lieferung|zahlung eingegangen|payment received|reset)/i;
const INVOICE_SUBJECT =
  /(rechnung|invoice|receipt|quittung|zahlungsbeleg|beleg\b|gutschrift|credit note)/i;

/** E-invoices carry their data as XML (ZUGFeRD / Factur-X in the PDF, XRechnung on its own). */
const E_INVOICE_FILE = /^(factur-x|zugferd-invoice|zugferd|xrechnung|order-x)[^/]*\.xml$/;
const INVOICE_FILE = /(rechnung|invoice|receipt|quittung|beleg|gutschrift)[^/]*\.pdf$/;

const bulk: Test = any(
  header('list-unsubscribe'),
  header('list-id'),
  header('precedence', /bulk|list|junk/i),
  headerNamed(BULK_SERVICE_HEADER),
);

const automatic: Test = any(header('auto-submitted', /^(?!no\b)/i), localPart(NOREPLY));

/**
 * The default rules – start from them, change weights by `id`, add your own. Weights are tuned so
 * a label needs about two signs (the default threshold is 1).
 */
export const DEFAULT_RULES: readonly Rule[] = [
  // Calendar: an invitation, its answer or its change.
  {
    id: 'calendar.ics',
    label: 'calendar',
    weight: 1.5,
    reason: 'carries a calendar invitation (text/calendar or .ics)',
    test: any(
      attachment({ contentType: /^text\/calendar/ }),
      attachment({ filename: /\.ics$/ }),
      header('content-class', /calendarmessage/i),
    ),
  },

  // Invoice: an e-invoice is certain, a PDF named so and the subject nearly.
  {
    id: 'invoice.e-invoice',
    label: 'invoice',
    weight: 1.5,
    reason: 'carries an e-invoice (ZUGFeRD, Factur-X or XRechnung XML)',
    test: attachment({ filename: E_INVOICE_FILE }),
  },
  {
    id: 'invoice.pdf',
    label: 'invoice',
    weight: 0.7,
    reason: 'carries a PDF named as an invoice or receipt',
    test: attachment({ filename: INVOICE_FILE }),
  },
  {
    id: 'invoice.subject',
    label: 'invoice',
    weight: 0.6,
    reason: 'its subject speaks of an invoice or receipt',
    test: subject(INVOICE_SUBJECT),
  },

  // Social networks.
  {
    id: 'social.sender',
    label: 'social',
    weight: 1.2,
    reason: 'comes from a social network',
    test: from(...SOCIAL_SENDERS),
  },

  // Notifications: sent by a machine about something of one's own.
  {
    id: 'notification.auto-submitted',
    label: 'notification',
    weight: 0.8,
    reason: 'marked as sent automatically (Auto-Submitted)',
    test: header('auto-submitted', /^(?!no\b)/i),
  },
  {
    id: 'notification.noreply',
    label: 'notification',
    weight: 0.5,
    reason: 'sent from an address nobody reads (noreply, notifications …)',
    test: localPart(NOREPLY),
  },
  {
    id: 'notification.sender',
    label: 'notification',
    weight: 0.7,
    reason: 'comes from a service that sends notifications',
    test: from(...NOTIFICATION_SENDERS),
  },
  {
    id: 'notification.service-header',
    label: 'notification',
    weight: 0.8,
    reason: 'carries a notification header of its service (GitHub, GitLab, Jira …)',
    test: headerNamed(
      /^(x-github-reason|x-gitlab-notificationreason|x-jira-fingerprint|x-linear-|x-slack-)/,
    ),
  },
  {
    id: 'notification.subject',
    label: 'notification',
    weight: 0.5,
    reason: 'its subject is about an account, an order or a delivery',
    test: subject(NOTIFICATION_SUBJECT),
  },

  // Promotion: selling something.
  {
    id: 'promotion.bulk',
    label: 'promotion',
    weight: 0.4,
    reason: 'sent to many at once',
    test: bulk,
  },
  {
    id: 'promotion.service',
    label: 'promotion',
    weight: 0.3,
    reason: 'sent through a marketing service',
    test: headerNamed(BULK_SERVICE_HEADER),
  },
  {
    id: 'promotion.subject',
    label: 'promotion',
    weight: 0.6,
    reason: 'its subject offers a discount or deal',
    test: subject(PROMOTION_SUBJECT),
  },
  {
    id: 'promotion.sender',
    label: 'promotion',
    weight: 0.5,
    reason: 'sent from a marketing address (marketing, offers, shop …)',
    test: localPart(PROMOTION_SENDER),
  },

  // Newsletter: sent to a list, to be read.
  {
    id: 'newsletter.list-unsubscribe',
    label: 'newsletter',
    weight: 0.5,
    reason: 'has an unsubscribe link (List-Unsubscribe)',
    test: header('list-unsubscribe'),
  },
  {
    id: 'newsletter.one-click',
    label: 'newsletter',
    weight: 0.3,
    reason: 'can be left in one click (List-Unsubscribe-Post), as bulk senders must',
    test: header('list-unsubscribe-post'),
  },
  {
    id: 'newsletter.list-id',
    label: 'newsletter',
    weight: 0.5,
    reason: 'sent to a mailing list (List-Id)',
    test: header('list-id'),
  },
  {
    id: 'newsletter.precedence',
    label: 'newsletter',
    weight: 0.3,
    reason: 'marked as bulk mail (Precedence)',
    test: header('precedence', /bulk|list/i),
  },
  {
    id: 'newsletter.sender',
    label: 'newsletter',
    weight: 0.4,
    reason: 'sent from a newsletter address (newsletter, digest …)',
    test: localPart(NEWSLETTER_SENDER),
  },

  // Person: someone writing themselves.
  {
    id: 'person.known',
    label: 'person',
    weight: 1,
    reason: 'from someone you have written to',
    test: known,
  },
  {
    id: 'person.reply',
    label: 'person',
    weight: 0.7,
    reason: 'a reply in a conversation',
    test: all(isReply, not(bulk), not(automatic)),
  },
  {
    id: 'person.not-bulk',
    label: 'person',
    weight: 0.3,
    reason: 'nothing marks it as sent to many or by a machine',
    test: all(not(bulk), not(automatic)),
  },
  {
    id: 'person.against-bulk',
    label: 'person',
    weight: -1,
    reason: 'sent to many or by a machine',
    test: any(bulk, automatic),
  },
];
