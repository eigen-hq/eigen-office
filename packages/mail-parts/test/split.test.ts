import { describe, expect, it } from 'vitest';
import { markedSignature, splitSignature } from '../src';

const lena = 'Beste Grüße\nLena Wolf\nWolf Design | Lindenstraße 4\nTel. 030 123456';

describe('splitSignature', () => {
  it('finds the signature by its signs, surest first', () => {
    // The mailbox's own signature, as it went out.
    const own = splitSignature({
      text: 'Hallo Tom,\n\ndie Daten kommen morgen.\n\nRobert Hofmann\nEigen GmbH',
      own: ['Robert Hofmann\nEigen GmbH'],
    });
    expect(own).toEqual({
      body: 'Hallo Tom,\n\ndie Daten kommen morgen.',
      signature: 'Robert Hofmann\nEigen GmbH',
      source: 'own',
    });

    // The line the HTML marks – with the closing above it.
    const marked = splitSignature({
      text: 'Hallo,\n\nanbei die Datei.\n\nViele Grüße\nAnna\n\nAnna Berg\nBerg & Co.',
      marked: 'Anna Berg',
    });
    expect(marked.source).toBe('marked');
    expect(marked.body).toBe('Hallo,\n\nanbei die Datei.');
    expect(marked.signature).toBe('Viele Grüße\nAnna\n\nAnna Berg\nBerg & Co.');

    // What ends the sender's other mails alike.
    const repeated = splitSignature({
      text: `Hallo Herr Becker,\n\nkorrigierte Datei anbei.\n\n${lena}`,
      others: [`Hallo Robert,\n\nkannst du schauen?\n\n${lena}`],
    });
    expect(repeated.source).toBe('repeated');
    expect(repeated.body).toBe('Hallo Herr Becker,\n\nkorrigierte Datei anbei.');
    expect(repeated.signature).toBe(lena);
    // Starting with its closing, nothing above goes along.
    expect(
      splitSignature({
        text: `Passt.\n\nDanke euch beiden!\n\n${lena}`,
        others: [`Ok.\n\n${lena}`],
      }).body,
    ).toBe('Passt.\n\nDanke euch beiden!');

    // A separator the reply parser knows, its closing along.
    const dash = splitSignature({ text: 'Passt so.\n\nGruß\nJan\n-- \nJan Ott\nOtt IT' });
    expect(dash.source).toBe('separator');
    expect(dash.signature).toBe('Gruß\nJan\n-- \nJan Ott\nOtt IT');
    expect(splitSignature({ text: 'Bin gleich da.\n\nVon meinem iPhone gesendet' }).signature).toBe(
      'Von meinem iPhone gesendet',
    );
    expect(splitSignature({ text: 'Sounds good.\n\nKind regards,\nMia' }).body).toBe(
      'Sounds good.',
    );

    // A German closing the parser does not know.
    const closing = splitSignature({
      text: 'Hallo,\n\ndanke dir!\n\nMit freundlichen Grüßen\nPaul Krüger',
    });
    expect(closing).toEqual({
      body: 'Hallo,\n\ndanke dir!',
      signature: 'Mit freundlichen Grüßen\nPaul Krüger',
      source: 'closing',
    });
  });

  it('cuts nothing when in doubt', () => {
    const none = (text: string, more = {}) => splitSignature({ text, ...more }).signature;
    // No sign at all.
    expect(none('Hallo,\n\nkurze Frage: passt Freitag?')).toBe('');
    // Never all of it.
    expect(none('Beste Grüße')).toBe('');
    expect(none('Gruß\nTom', { others: ['Gruß\nTom'] })).toBe('');
    // Not the mailbox's signature, nor the marked line, when they are not at its end or not there.
    expect(none('Hallo,\n\nRobert Hofmann kommt auch.\n\nok?', { own: ['Robert Hofmann'] })).toBe(
      '',
    );
    expect(none('Hallo,\n\nanbei.', { marked: 'Anna Berg' })).toBe('');
    // A closing far from the end is words, not a signature.
    const long = ['Danke', ...Array.from({ length: 20 }, (_, i) => `Punkt ${i + 1} der Liste.`)];
    expect(none(['Hallo,', ...long].join('\n'))).toBe('');
    // One line alike with another mail is not enough.
    expect(none('Hallo,\n\nja.\n\nTom', { others: ['Hallo,\n\nnein.\n\nTom'] })).toBe('');
    // The words keep their indents.
    expect(splitSignature({ text: 'Preise:\n  500: 1.180 €\n\nLG\nTom' }).body).toBe(
      'Preise:\n  500: 1.180 €',
    );
  });
});

describe('markedSignature', () => {
  it("reads the first line of the mail program's own marked signature", () => {
    expect(
      markedSignature(
        '<div>Hallo</div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><div>Anna&nbsp;Berg</div><div>Berg &amp; Co.</div></div>',
      ),
    ).toBe('Anna Berg');
    expect(
      markedSignature('<p>Hi</p><div id="Signature"><p><b>Jan Ott</b><br>Ott IT</p></div>'),
    ).toBe('Jan Ott');
    expect(markedSignature("<div id='AppleMailSignature'>Von meinem iPhone</div>")).toBe(
      'Von meinem iPhone',
    );
    expect(markedSignature('<pre class="moz-signature x">-- \nTom</pre>')).toBe('--');
    // Nested elements of its own name, an empty one, none, a cut one.
    expect(
      markedSignature(
        '<div class="gmail_signature"><div><div></div></div><div>Mia</div></div><div>Zitat</div>',
      ),
    ).toBe('Mia');
    expect(markedSignature('<div id="Signature"></div><p>Von: Tom</p>')).toBeNull();
    expect(markedSignature('<div class="signature">Tom</div>')).toBeNull();
    expect(markedSignature('<div class="gmail_signature">Tom')).toBeNull();
  });
});
