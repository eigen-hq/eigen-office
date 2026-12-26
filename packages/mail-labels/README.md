# @eigen/mail-labels

Label mail as **news, promotion, notification, invoice, calendar, social or person** – from
its headers, its sender and its attachments. No AI, no network, no dependencies: it runs as mail
comes in, costs nothing, and says why it chose a label.

Where the signs are not enough it returns `null` – that is where an AI model or a person decides.
Everything is yours to change: the labels, every rule's weight, your own rules, senders that always
get a label, how sure it must be.

```ts
import { classify } from '@eigen/mail-labels';

const result = classify({
  from: 'GitHub <notifications@github.com>',
  subject: 'Re: [acme/app] Fix login (#12)',
  headers: { 'List-Unsubscribe': '<https://github.com/u>', 'X-GitHub-Reason': 'mention' },
});

result.label; // 'notification'
result.scores; // { calendar: 0, invoice: 0, social: 0, notification: 2.5, promotion: 1, news: 0, person: -1 }
result.matches; // [{ rule: 'notification.service-header', label: 'notification', weight: 0.8, reason: 'carries a notification header …' }, …]
```

## What it reads

`MailInput` takes what any mail library gives you – every field optional:

| Field         | What                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| `headers`     | an object, a `Map` or `[name, value]` pairs; any case, repeated headers |
| `from`        | `"Anna <anna@acme.com>"`, a bare address or `{ address, name }`         |
| `subject`     | the subject (else the `Subject` header)                                 |
| `attachments` | `{ filename, contentType }` for each                                    |
| `text`        | the plain text – the rules for `promotion` and `news` read it too       |
| `known`       | someone the reader has written to – the strongest sign of a person      |

## The default rules

Each rule adds its weight to one label when it matches; the label with the highest score wins if it
reaches the threshold (default `1`) – a sure sign does so alone, weaker ones need a second.

| Label          | Signs                                                                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `calendar`     | a `text/calendar` part or `.ics` file                                                                                                                                                                                      |
| `invoice`      | a ZUGFeRD / Factur-X / XRechnung XML (certain), a PDF named invoice/Rechnung/receipt, the subject                                                                                                                          |
| `social`       | a social network as sender (LinkedIn, Xing, Instagram …)                                                                                                                                                                   |
| `notification` | `Auto-Submitted`, a noreply address, a known service (GitHub, Stripe, DHL …) or its own header, subject                                                                                                                    |
| `promotion`    | sent to many (`List-Unsubscribe`, `List-Id`, `Precedence: bulk`, a sending service) – the default for bulk mail; a discount in the subject, prices in the text, a marketing sender                                         |
| `news`         | bulk mail that shows it is news: a newsroom's domain (Spiegel, Zeit, NYT …), a writers' platform (Substack, beehiiv, Ghost, Steady …), an issue in the subject, links into articles in the text; selling counts against it |
| `person`       | `known`, a reply without bulk signs; counted against when sent to many or by a machine                                                                                                                                     |

Mail sent to a list is an offer unless it shows it is news – the headers of a shop's mailing and a
newspaper's are the same, so news must bring its own signs. A notification often carries an
unsubscribe link too (GitHub, banks, a shop's shipping note) – its service and subject signs
outweigh the list's, which is where header rules alone usually go wrong.

## Make it yours

```ts
import { createClassifier, from, subject } from '@eigen/mail-labels';

const classify = createClassifier({
  // The labels there are, in the order they win a tie – leave one out to switch it off.
  labels: ['job', 'invoice', 'notification', 'news', 'person'],
  // A rule's weight by its id; 0 switches it off.
  weights: { 'news.sender': 0, 'invoice.subject': 1 },
  // Rules of your own (or `rules` to replace the defaults).
  addRules: [
    {
      id: 'job.portal',
      label: 'job',
      weight: 1.5,
      reason: 'from a job portal',
      test: (mail) => from('stepstone.de', 'indeed.com')(mail) || subject(/bewerbung/i)(mail),
    },
  ],
  // A person's corrections: these senders always get this label.
  senders: { person: ['newsletter@friend.org'], news: ['acme.com'] },
  // How sure it must be: the least score, and the lead over the runner-up.
  threshold: 1,
  margin: 0.3,
});
```

The building blocks for tests: `header(name, value?)`, `headerNamed(pattern)`, `from(...domains or
addresses)`, `localPart(pattern)`, `subject(pattern)`, `body(pattern)`, `attachment({ filename,
contentType })`, `known`, `isReply`, combined with `all`, `any`, `not`. `DEFAULT_RULES`,
`SOCIAL_SENDERS` and `NOTIFICATION_SENDERS` are exported to build on.

## Contributing

The rules are only as good as the senders and headers they know. A pull request with a sender list
entry, a sending service's header or a mail it got wrong (its headers, with a test) is the most
useful thing you can send.

## Source

This repository is a mirror of [`packages/mail-labels`](https://github.com/eigen-hq/eigen-office/tree/main/packages/mail-labels)
in [Eigen Office](https://github.com/eigen-hq/eigen-office), updated on every push there. Issues and pull
requests go there.

```sh
bun install
bun run test
bun run typecheck
```

## License

MIT
