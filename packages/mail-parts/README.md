# @eigen/mail-parts

Split a mail into its **own words**, its **signature** and the **quote** below them, so a reader
can fold the rest away – German mails included. No AI, no network. When in doubt it cuts nothing:
a hidden sentence is worse than a shown signature.

```ts
import { markedSignature, splitSignature } from '@eigen/mail-parts';

const split = splitSignature({
  text: 'Hallo Herr Becker,\n\nkorrigierte Datei anbei.\n\nBeste Grüße\nLena Wolf\nWolf Design',
  marked: html ? markedSignature(html) : null, // the mail's HTML, if it has one
  others: otherMailsOfTheSameSender, // their words
  own: outgoing ? [mailboxSignature] : [], // the mailbox's own signature
});

split.body; // 'Hallo Herr Becker,\n\nkorrigierte Datei anbei.'
split.signature; // 'Beste Grüße\nLena Wolf\nWolf Design'
split.source; // 'closing' – which sign decided
```

`text` is the mail's own words: cut its quote off first – `splitQuote` below.

## Quotes

```ts
import { splitQuote } from '@eigen/mail-parts';

splitQuote('Passt!\n\nAm 3. März 2026 schrieb Tom <tom@becker.de>:\n> Geht Freitag?');
// { fresh: 'Passt!', quoted: 'Am 3. März 2026 schrieb Tom <tom@becker.de>:\n> Geht Freitag?' }
```

The quote is what ends the mail, from its head on: what
[email-reply-parser](https://github.com/crisp-oss/email-reply-parser) knows – „Am … schrieb …:“,
„On … wrote:“, Outlook's „Von: … Gesendet: …“ and „-----Ursprüngliche Nachricht-----“ in many
languages, „> …“ lines – and forwarded mails' heads („---------- Weitergeleitete Nachricht“,
„Begin forwarded message:“). Quoted lines answered in between stay words, and a mail that is all
quote stays whole.

## The signs, surest first

The first that holds decides.

| `source`    | Sign                                                                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `own`       | the mailbox's own signature (`own`) stands at the mail's end – for mails written from it                                                                                                                                                                            |
| `marked`    | the line the mail's HTML marks as its signature (`markedSignature`): Gmail's `gmail_signature`, Outlook's `#Signature` and `#ms-outlook-mobile-signature`, Apple Mail's `#AppleMailSignature`, Thunderbird's `moz-signature`, Proton's `protonmail_signature_block` |
| `repeated`  | the last lines (at least two) end one of the sender's other mails (`others`) alike                                                                                                                                                                                  |
| `separator` | what [email-reply-parser](https://github.com/crisp-oss/email-reply-parser) knows: `-- `, `__`, Outlook's line, „Sent from my iPhone“, „Von meinem iPhone gesendet“, „Regards“, „Cheers“ …                                                                           |
| `closing`   | a closing line it does not know: „Beste Grüße“, „Mit freundlichen Grüßen“, „Viele Grüße“, „LG“, „VG“, „MfG“, „Danke“, „Tschüss“, „Best“, „Thanks“ …                                                                                                                 |

A closing up to three lines above a found signature goes with it („Beste Grüße / Anna / -- “).

## What it never does

- cut all of a mail, or leave nothing below the cut;
- cut a guess (`repeated`, `separator`, `closing`) more than 14 lines from the end, or one it is
  told of (`own`, `marked`) more than 40 – `maxLines`, `maxKnownLines` in the options;
- count one line alike with another mail as a signature;
- change the words: `body` is the text above the cut as it was (indents kept), trimmed.

`markedSignature(html)` takes the first marked element only, and gives `null` for an empty or an
unclosed one – a quoted mail further down may carry its own.

## Source

This repository is a mirror of [`packages/mail-parts`](https://github.com/eigen-hq/eigen-office/tree/main/packages/mail-parts)
in [Eigen Office](https://github.com/eigen-hq/eigen-office), updated on every push there. Issues and pull
requests go there.

```sh
bun install
bun run test
bun run typecheck
```

## License

MIT
