import { describe, expect, it } from 'vitest';
import { splitQuote } from '../src';

describe('splitQuote', () => {
  it('cuts the quote at its head, in the ways mail programs write it', () => {
    const fresh = (text: string) => splitQuote(text).fresh;
    // Gmail, German and English – also wrapped over two lines.
    expect(
      fresh(
        'Passt!\n\nAm Mo., 3. März 2026 um 10:12 Uhr schrieb Tom Becker <tom@becker.de>:\n> Geht Freitag?',
      ),
    ).toBe('Passt!');
    expect(
      fresh(
        'Passt!\n\nAm Mo., 3. März 2026 um 10:12 Uhr schrieb Tom Becker <\ntom@becker.de>:\n> Geht Freitag?',
      ),
    ).toBe('Passt!');
    expect(
      fresh('Sure.\n\nOn Mon, Mar 3, 2026 at 10:12 AM Tom <tom@becker.de> wrote:\n> Friday?'),
    ).toBe('Sure.');
    // Outlook: its block of fields, the words of the mail below without „>“.
    const outlook = splitQuote(
      'Ja, bitte.\n\nRobert\n\nVon: Tom Becker <tom@becker.de>\nGesendet: Montag, 3. März 2026 10:12\nAn: Robert\nBetreff: Druck\n\nGeht Freitag?',
    );
    expect(outlook.fresh).toBe('Ja, bitte.\n\nRobert');
    expect(outlook.quoted.startsWith('Von: Tom Becker')).toBe(true);
    expect(
      fresh('Siehe unten.\n\n-----Ursprüngliche Nachricht-----\nVon: Tom\nGeht Freitag?'),
    ).toBe('Siehe unten.');
    // Forwarded: Gmail's and Apple Mail's heads.
    expect(
      fresh(
        'Zur Info.\n\n---------- Weitergeleitete Nachricht ---------\nVon: Tom <tom@becker.de>\nText',
      ),
    ).toBe('Zur Info.');
    expect(fresh('FYI\n\nBegin forwarded message:\n\nFrom: Tom <tom@becker.de>\nText')).toBe('FYI');
    // „>“ lines that end the mail, its signature above them kept with its words.
    expect(fresh('Danke!\n\nGruß\nJan\n-- \nJan Ott\n\n> Hier die Datei.\n> Tom')).toBe(
      'Danke!\n\nGruß\nJan\n-- \nJan Ott',
    );
  });

  it('keeps what is no quote at the end, and never cuts all of it', () => {
    const none = (text: string) => splitQuote(text).quoted;
    // Answered between the quoted lines: all of it is words.
    expect(none('> Geht Freitag?\nJa.\n> Und 500 Stück?\nNein, 1000.')).toBe('');
    // Only a quote, or nothing to cut.
    expect(none('Am 3. März 2026 schrieb Tom <tom@becker.de>:\n> Geht Freitag?')).toBe('');
    expect(none('Hallo,\n\nVon: Montag an bin ich da.\nGruß')).toBe('');
    expect(splitQuote('Hallo\r\n\r\nOn Mon, Tom <t@b.de> wrote:\r\n> x').fresh).toBe('Hallo');
  });
});
