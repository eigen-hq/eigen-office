import { describe, expect, it } from 'vitest';
import {
  classify,
  createClassifier,
  DEFAULT_RULES,
  from,
  header,
  readMail,
  subject,
  type MailInput,
} from '../src';

const label = (mail: MailInput) => classify(mail).label;

describe('mail-labels', () => {
  it('labels mail from its headers, sender and attachments – and says why', () => {
    // Sent to a list, nothing more said: an offer – mail to many is selling by default.
    expect(
      label({
        from: 'Acme <newsletter@acme.com>',
        subject: 'Was es Neues gibt im Dezember',
        headers: { 'List-Unsubscribe': '<https://acme.com/u>', 'List-Id': 'news.acme.com' },
      }),
    ).toBe('promotion');
    // News: a newsroom, a writer's platform, an issue full of links into articles.
    const list = { 'List-Unsubscribe': '<https://x.example/u>' };
    expect(
      label({
        from: 'DER SPIEGEL <newsletter@newsletter.spiegel.de>',
        subject: 'Die Lage am Morgen',
        headers: list,
      }),
    ).toBe('news');
    expect(
      label({
        from: 'Anna Schreibt <annaschreibt@substack.com>',
        subject: 'Über das Warten',
        headers: { 'List-Unsubscribe': '<https://annaschreibt.substack.com/action/disable_email>' },
      }),
    ).toBe('news');
    expect(
      label({
        from: 'Klimabrief <post@klimabrief.org>',
        subject: 'Ausgabe 42: Wärmepumpen im Winter',
        headers: { ...list, 'X-Mailchimp-Id': '1' },
        text: 'Studie zu Pumpen … weiterlesen\nNeue Förderung … weiterlesen\nZum Schluss … weiterlesen',
      }),
    ).toBe('news');
    // The shop's „Newsletter“ that sells stays an offer; the newsroom's own sale too.
    expect(
      label({
        from: 'Mode Shop <newsletter@modeshop.de>',
        subject: 'Unser Dezember-Newsletter',
        headers: list,
        text: 'Mantel 129,90 € – jetzt kaufen',
      }),
    ).toBe('promotion');
    expect(
      label({ from: 'abo@spiegel.de', subject: '50 % Rabatt auf SPIEGEL+', headers: list }),
    ).toBe('promotion');
    // A shipping note with an unsubscribe link is still about one's own order.
    expect(
      label({ from: 'versand@shop.de', subject: 'Ihre Bestellung wurde versandt', headers: list }),
    ).toBe('notification');
    // Selling: the same headers, but a discount in the subject and a marketing sender.
    expect(
      label({
        from: 'Shop <angebote@shop.de>',
        subject: '-30 % auf alles – nur heute',
        headers: { 'list-unsubscribe': '<mailto:u@shop.de>', 'X-Mailchimp-Id': '1' },
      }),
    ).toBe('promotion');
    // A notification that also has an unsubscribe link (GitHub): its service wins, not the list.
    const github = classify({
      from: 'GitHub <notifications@github.com>',
      subject: 'Re: [acme/app] Fix login (#12)',
      headers: {
        'List-Unsubscribe': '<https://github.com/u>',
        'List-ID': 'acme/app <app.acme.github.com>',
        'X-GitHub-Reason': 'mention',
      },
    });
    expect(github.label).toBe('notification');
    expect(github.matches[0]?.rule).toBe('notification.service-header');
    expect(github.matches.map((one) => one.reason)).toContain(
      'comes from a service that sends notifications',
    );
    // A password reset, Auto-Submitted.
    expect(
      label({
        from: 'no-reply@bank.example',
        subject: 'Ihr Sicherheitscode',
        headers: { 'Auto-Submitted': 'auto-generated' },
      }),
    ).toBe('notification');
    // Auto-Submitted: no is a person's.
    expect(
      label({
        from: 'Anna <anna@partner.de>',
        subject: 'Re: Unser Treffen',
        headers: { 'Auto-Submitted': 'no', 'In-Reply-To': '<1@acme.com>' },
      }),
    ).toBe('person');
    // An invitation.
    expect(
      label({
        from: 'anna@partner.de',
        attachments: [{ filename: 'invite.ics', contentType: 'text/calendar; method=REQUEST' }],
      }),
    ).toBe('calendar');
    // An e-invoice is certain; a PDF named so with a subject nearly.
    expect(
      label({
        from: 'buchhaltung@lieferant.de',
        attachments: [{ filename: 'factur-x.xml' }, { filename: 'RE-2026-1201.pdf' }],
      }),
    ).toBe('invoice');
    expect(
      label({
        from: 'billing@saas.io',
        subject: 'Your receipt from Saas',
        attachments: [{ filename: 'Invoice-1201.pdf', contentType: 'application/pdf' }],
      }),
    ).toBe('invoice');
    // A social network.
    expect(
      label({ from: 'LinkedIn <messages-noreply@linkedin.com>', subject: 'Neue Nachricht' }),
    ).toBe('social');
    // A person: known, or answering in a conversation.
    expect(label({ from: 'Jana Busch <jana@studio.de>', subject: 'Moodboard', known: true })).toBe(
      'person',
    );
    expect(
      label({
        from: 'jana@studio.de',
        subject: 'Re: Moodboard',
        headers: { 'In-Reply-To': '<a@studio.de>' },
      }),
    ).toBe('person');
    // Not enough to tell: no label – left to the AI or a person.
    const unsure = classify({ from: 'someone@firma.de', subject: 'Frage' });
    expect(unsure.label).toBeNull();
    expect(unsure.scores.person).toBe(0.3);
    // Headers come in any shape and case; the sender from the From header.
    const read = readMail({
      headers: [
        ['From', '"Müller, Anna" <Anna@Mail.ACME.com>'],
        ['Received', 'a'],
        ['Received', 'b'],
      ],
    });
    expect([read.address, read.local, read.domain, read.name]).toEqual([
      'anna@mail.acme.com',
      'anna',
      'mail.acme.com',
      'Müller, Anna',
    ]);
    expect(readMail({ headers: new Map([['LIST-ID', 'x']]) }).has('list-id')).toBe(true);
    expect(from('acme.com')(read)).toBe(true);
    expect(from('cme.com')(read)).toBe(false);
  });

  it('takes your labels, weights, rules, senders, threshold and margin', () => {
    const newsletter: MailInput = {
      from: 'newsletter@acme.com',
      headers: { 'List-Unsubscribe': '<x>', 'List-Id': 'x' },
    };
    // A weight changed by its rule's id; 0 switches a rule off.
    expect(createClassifier({ weights: { 'promotion.bulk': 0 } })(newsletter).label).toBeNull();
    // A label left out: its rules are gone, the next best wins.
    expect(
      createClassifier({ labels: ['notification', 'person'] })({
        from: 'notifications@github.com',
        headers: { 'List-Unsubscribe': '<x>' },
      }).label,
    ).toBe('notification');
    // A label of one's own with one's own rule.
    const own = createClassifier({
      labels: ['job', ...['promotion', 'person']],
      addRules: [
        {
          id: 'job.portal',
          label: 'job',
          weight: 1.5,
          reason: 'from a job portal',
          test: (mail) => from('stepstone.de', 'indeed.com')(mail) || subject(/bewerbung/i)(mail),
        },
      ],
    });
    expect(own({ from: 'jobs@stepstone.de', headers: { 'List-Unsubscribe': '<x>' } }).label).toBe(
      'job',
    );
    // Only one's own rules.
    expect(
      createClassifier({
        labels: ['vip'],
        rules: [{ id: 'vip', label: 'vip', weight: 1, reason: 'the boss', test: header('x-boss') }],
      })({ headers: { 'X-Boss': '1' } }).label,
    ).toBe('vip');
    // A person's correction: this sender always gets this label, over every other sign.
    const corrected = createClassifier({ senders: { person: ['newsletter@acme.com'] } })(
      newsletter,
    );
    expect(corrected.label).toBe('person');
    expect(corrected.matches[0]?.rule).toBe('sender.person');
    // Stricter: a higher threshold, or a lead it must have.
    expect(createClassifier({ threshold: 5 })(newsletter).label).toBeNull();
    expect(
      createClassifier({ margin: 2 })({
        from: 'newsletter@acme.com',
        subject: 'Weekly',
        headers: { 'List-Unsubscribe': '<x>' },
      }).label,
    ).toBeNull();
    // A mail made to be slow (a long run of digits) is not.
    const digits = '1'.repeat(1_000_000);
    const started = Date.now();
    createClassifier()({ from: 'a@b.de', subject: digits, text: digits });
    expect(Date.now() - started).toBeLessThan(2000);
    // Every default rule has what a reader needs to change it.
    const ids = DEFAULT_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(DEFAULT_RULES.every((rule) => rule.reason && rule.label)).toBe(true);
  });
});
