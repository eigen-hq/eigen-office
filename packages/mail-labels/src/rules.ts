import {
  all,
  any,
  attachment,
  from,
  header,
  headerNamed,
  body,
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
  'news',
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

/**
 * Newspapers, magazines and other newsrooms: what they send to a list is news to read, not an
 * offer. Their own domain or one under it (`newsletter.spiegel.de`).
 */
export const NEWS_SENDERS = [
  'spiegel.de',
  'zeit.de',
  'faz.net',
  'sueddeutsche.de',
  'sz.de',
  'welt.de',
  'handelsblatt.com',
  'tagesspiegel.de',
  'taz.de',
  'stern.de',
  'focus.de',
  'n-tv.de',
  'tagesschau.de',
  'zdf.de',
  'deutschlandfunk.de',
  'br.de',
  'ndr.de',
  'wdr.de',
  'heise.de',
  'golem.de',
  't3n.de',
  'netzpolitik.org',
  'krautreporter.de',
  'correctiv.org',
  'capital.de',
  'wiwo.de',
  'manager-magazin.de',
  'table.media',
  'thepioneer.de',
  'derstandard.at',
  'diepresse.com',
  'nzz.ch',
  'tagesanzeiger.ch',
  'republik.ch',
  'nytimes.com',
  'washingtonpost.com',
  'wsj.com',
  'ft.com',
  'economist.com',
  'theguardian.com',
  'bbc.co.uk',
  'bbc.com',
  'reuters.com',
  'apnews.com',
  'bloomberg.com',
  'theatlantic.com',
  'newyorker.com',
  'axios.com',
  'politico.com',
  'politico.eu',
  'theverge.com',
  'wired.com',
  'arstechnica.com',
  'techcrunch.com',
  'technologyreview.com',
];

/** Where writers and newsrooms send from – an author's issue, not a shop's mailing. */
export const NEWS_PLATFORMS = [
  'substack.com',
  'beehiiv.com',
  'ghost.io',
  'buttondown.email',
  'buttondown.com',
  'steadyhq.com',
  'letterdrop.com',
];

/** Sending services whose own headers mark mail sent to many at once. */
const BULK_SERVICE_HEADER =
  /^(x-campaign|x-campaignid|x-mc-user|x-mailchimp-|x-mailgun-|x-sg-eid|x-sib-|x-mailjet-|x-klaviyo-|x-hubspot-|x-mkto-|x-newsletter|x-cleverreach-|x-rapidmail-|x-emarsys-|x-sfmc-|x-braze-|x-customerio-)/;

const NOREPLY =
  /^(no-?reply|do-?not-?reply|donotreply|noreply[-.+].*|notifications?|alerts?|notify|mailer-daemon|postmaster|system|automated|auto-?confirm)$/;
const NEWS_SENDER =
  /^(newsletter|news|digest|weekly|daily|briefing|redaktion|editorial|editors?|morning|abendlage|morgenlage)$/;
const PROMOTION_SENDER = /^(marketing|offers?|angebote?|promo(tions?)?|deals?|sale|shop|store)$/;

const PROMOTION_SUBJECT =
  /(\d\s?%|rabatt|gutschein|sale\b|black friday|cyber monday|angebot|deal|sparen|gratis|kostenlos testen|nur heute|last chance|letzte chance|discount|coupon|% off|free shipping|versandkostenfrei)/i;
const NOTIFICATION_SUBJECT =
  /(passwort|password|anmeldung|sign[- ]?in|login|verif|bestätig|confirm|sicherheitscode|security code|verification code|einmalcode|ihre bestellung|your order|order confirmation|bestellbestätigung|versandt|shipped|sendung|delivery|lieferung|zahlung eingegangen|payment received|reset)/i;
/** An issue of something one reads: numbered, a briefing, a look back at the week. */
const NEWS_SUBJECT =
  /(ausgabe\s*(nr\.?\s*)?#?\d|issue\s*#?\d|#\d+\b|\bnr\.\s*\d|newsletter|briefing|digest|morgenlage|abendlage|wochenrückblick|wochenende|die woche|this week|weekly|daily|edition|lagebild|kolumne)/i;
/**
 * A text that sells: prices, carts, codes. A digit, never `\d+`: over a long run of digits that
 * starts anew at each one – a mail of them would hold the server for minutes.
 */
const SELLING_TEXT =
  /(jetzt (kaufen|bestellen|shoppen|sichern)|zum shop|in den warenkorb|warenkorb|gutscheincode|rabattcode|\d[,.]\d{2}\s?€|€\s?\d|shop now|buy now|add to cart|promo code|discount code)/i;
/** Links into articles: many of them make an issue of news. */
const READ_ON =
  /(weiterlesen|mehr lesen|zum artikel|zum beitrag|read more|continue reading|read the full)/gi;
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

/** Sent by a writer's or newsroom's platform: its sender, or its list's address. */
const PLATFORM = new RegExp(NEWS_PLATFORMS.map((one) => one.replace('.', '\\.')).join('|'), 'i');
const newsPlatform: Test = any(
  from(...NEWS_PLATFORMS),
  header('list-id', PLATFORM),
  header('list-unsubscribe', PLATFORM),
);

/** Several links into articles in its text – an issue of news, not a mailing that sells. */
const readOnLinks: Test = (mail) => (mail.text.match(READ_ON)?.length ?? 0) >= 2;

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
  {
    id: 'notification.system',
    label: 'notification',
    weight: 0.5,
    reason: "sent by a shop's or service's system (a list's headers) about an order or account",
    test: all(bulk, subject(NOTIFICATION_SUBJECT)),
  },

  // Promotion: sent to many – an offer, unless the signs below say it is news. Mail sent to a
  // list is selling by default (the user, 2026-12-20): news has to show it is news.
  {
    id: 'promotion.bulk',
    label: 'promotion',
    weight: 1,
    reason: 'sent to many at once (List-Unsubscribe, List-Id, Precedence or a sending service)',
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
  {
    id: 'promotion.text',
    label: 'promotion',
    weight: 0.4,
    reason: 'its text sells: prices, a cart, a code',
    test: body(SELLING_TEXT),
  },
  {
    id: 'promotion.transactional',
    label: 'promotion',
    weight: -0.6,
    reason: "about an order, an account or an invoice of one's own, not an offer",
    test: any(subject(NOTIFICATION_SUBJECT), subject(INVOICE_SUBJECT)),
  },

  // News: an issue of something one reads – from a newsroom or a writer's platform, numbered, a
  // briefing, full of links into articles. It must beat the offer every bulk mail is by default.
  {
    id: 'news.publisher',
    label: 'news',
    weight: 1.5,
    reason: 'comes from a newspaper, magazine or newsroom',
    test: all(from(...NEWS_SENDERS), not(automatic)),
  },
  {
    id: 'news.platform',
    label: 'news',
    weight: 1.2,
    reason: 'sent through a platform for writers (Substack, beehiiv, Ghost, Steady …)',
    test: newsPlatform,
  },
  {
    id: 'news.subject',
    label: 'news',
    weight: 0.6,
    reason: 'its subject names an issue, a briefing or a look back',
    test: all(bulk, subject(NEWS_SUBJECT)),
  },
  {
    id: 'news.sender',
    label: 'news',
    weight: 0.4,
    reason: "sent from a newsroom's address (newsletter, redaktion, briefing …)",
    test: all(bulk, localPart(NEWS_SENDER)),
  },
  {
    id: 'news.read-on',
    label: 'news',
    weight: 0.8,
    reason: 'its text links into several articles (weiterlesen, read more …)',
    test: all(bulk, readOnLinks),
  },
  {
    id: 'news.selling',
    label: 'news',
    weight: -0.6,
    reason: 'it sells something – a discount in the subject or prices in its text',
    test: any(subject(PROMOTION_SUBJECT), body(SELLING_TEXT)),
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
