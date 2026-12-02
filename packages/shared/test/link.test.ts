import { describe, expect, it } from 'vitest';
import { linkHasCredentials, parseShareLink, withoutCredentials } from '../src/link';
import { stockLink } from '../src/editing';

describe('parseShareLink (BER-92 link types)', () => {
  const recognised: [string, string][] = [
    ['https://example.com/decks/Keynote%20Export.pdf', 'url'],
    ['https://example.com/files/deck.odp', 'url'],
    ['https://cdn.example.com/Decks/Q4%20Strategie.ODP?v=2', 'url'],
    ['https://raw.githubusercontent.com/org/repo/main/test.odp', 'url'],
    ['https://example.com/s/deck.odp', 'url'],
  ];
  const rejected = [
    'not a url',
    // OneDrive, SharePoint, Google and Nextcloud links: Slider no longer reads files there.
    'https://cloud.example.de/s/Ab3dEf9GhJkLmNo',
    'https://example.de/nextcloud/index.php/f/4711',
    'https://cloud.example.de/apps/files/files/4711?dir=/Decks&openfile=true',
    'https://1drv.ms/p/c/abc123/EaB3kQ',
    'https://onedrive.live.com/edit?id=ABC!123&resid=ABC!123',
    'https://contoso.sharepoint.com/:p:/s/strategie/EaB3kQxyz',
    'https://contoso.sharepoint.com/sites/x/_layouts/15/Doc.aspx?sourcedoc={guid}',
    'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit',
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/view',
    'http://example.com/deck.odp', // no TLS
    'https://example.com/page.html',
    'https://example.com/deck.ppt',
    'https://example.com/?file=deck.odp', // the file name must be the path
    'https://contoso.sharepoint.com/sites/x/Shared%20Documents/Notes.docx',
    'http://cloud.intranet:8080/files/deck.odp', // no TLS, also inside a company
  ];

  it('recognises each kind of share link and rejects everything else', () => {
    for (const [url, kind] of recognised) expect(parseShareLink(url)?.kind, url).toBe(kind);
    for (const url of rejected) expect(parseShareLink(url), url).toBeNull();
    // Surrounding whitespace from copy & paste is tolerated.
    expect(parseShareLink('  https://example.com/files/deck.odp  \n')?.host).toBe('example.com');
  });

  it('refuses links with a user name or password – they would be stored and shown', () => {
    // A photo credit from someone's edit step links nowhere but https.
    expect(stockLink('javascript:alert(1)', 'pexels')).toBe('https://www.pexels.com/');
    expect(stockLink('https://unsplash.com/@a')).toBe(
      'https://unsplash.com/@a?utm_source=Slider&utm_medium=referral',
    );
    for (const url of [
      'https://user:secret@example.com/deck.odp',
      'https://user@example.com/deck.odp',
      'https://:secret@example.com/deck.odp',
      'https://robert:pw@cloud.example.de/s/Ab3dEf9GhJkLmNo',
    ]) {
      expect(parseShareLink(url), url).toBeNull();
      expect(linkHasCredentials(url), url).toBe(true);
    }
    // Ordinary links or text have none.
    expect(linkHasCredentials('https://example.com/deck.odp')).toBe(false);
    expect(linkHasCredentials('https://example.com/user:pw/deck.odp')).toBe(false);
    expect(linkHasCredentials('https://example.com/deck.odp?login=a@b')).toBe(false);
    expect(linkHasCredentials('not a url')).toBe(false);
    // A stored link is shown without them.
    expect(withoutCredentials('https://a:b@cloud.example.com/s/Ab3dEf9GhJkLmNo')).toBe(
      'https://cloud.example.com/s/Ab3dEf9GhJkLmNo',
    );
    expect(withoutCredentials('https://example.com/files/deck.odp')).toBe(
      'https://example.com/files/deck.odp',
    );
    expect(withoutCredentials('not a url')).toBe('not a url');
  });
});
