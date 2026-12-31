import { describe, expect, it } from 'vitest';
import { parseIcsEvents } from '../src/services/calendar/ical';
import { caldavSource, CONFLICT } from '../src/services/calendar/remote';
import type { LookupAll } from '../src/sources/safe-fetch';

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:weekly-1',
  'SUMMARY:Jour fixe\\, Team',
  'DESCRIPTION:Erste Zeile\\nZweite \\; Zeile mit einem sehr langen Text\\, der',
  '  umgebrochen wird',
  'LOCATION:Raum 1',
  'DTSTART;TZID=Europe/Berlin:20261012T090000',
  'DTEND;TZID=Europe/Berlin:20261012T100000',
  'RRULE:FREQ=WEEKLY;COUNT=6',
  'EXDATE;TZID=Europe/Berlin:20261102T090000',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Erinnerung',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:weekly-1',
  'RECURRENCE-ID;TZID=Europe/Berlin:20261109T090000',
  'SUMMARY:Verschoben',
  'DTSTART;TZID="W. Europe Standard Time":20261110T140000',
  'DURATION:PT90M',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:weekly-1',
  'RECURRENCE-ID:20261116T080000Z',
  'STATUS:CANCELLED',
  'DTSTART;TZID=Europe/Berlin:20261116T090000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:allday-1',
  'SUMMARY:Messe',
  'DTSTART;VALUE=DATE:20261103',
  'DTEND;VALUE=DATE:20261105',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:monthly-1',
  'SUMMARY:Monatsabschluss',
  'DTSTART:20261030T100000Z',
  'DTEND:20261030T110000Z',
  'RRULE:FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20261231T235959Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:floating-1',
  'SUMMARY:Ohne Zone',
  'DTSTART:20261020T100000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:birthday-1',
  'SUMMARY:Geburtstag',
  'DTSTART;VALUE=DATE:20151105',
  'RRULE:FREQ=YEARLY',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gone-1',
  'SUMMARY:Abgesagt',
  'STATUS:CANCELLED',
  'DTSTART:20261021T100000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const lookup: LookupAll = async () => [{ address: '203.0.113.10' }];

const xml = (body: string, status = 207) =>
  new Response(`<?xml version="1.0"?>${body}`, {
    status,
    headers: { 'Content-Type': 'application/xml' },
  });

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

describe('remote calendars', () => {
  it('expands iCal events: DST, EXDATE, overrides, whole days, monthly ordinals', () => {
    const events = parseIcsEvents(
      ICS,
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-12-01T00:00:00Z'),
    );
    const weekly = events.filter((e) => e.id.startsWith('weekly-1/'));
    // 9:00 Berlin stays 9:00 across the switch on 25 Oct; 2 Nov excluded, 9 Nov moved, 16 Nov off.
    expect(weekly.map((e) => [e.id, e.start, e.end, e.title])).toEqual([
      [
        'weekly-1/20261012T070000Z',
        '2026-10-12T07:00:00.000Z',
        '2026-10-12T08:00:00.000Z',
        'Jour fixe, Team',
      ],
      [
        'weekly-1/20261019T070000Z',
        '2026-10-19T07:00:00.000Z',
        '2026-10-19T08:00:00.000Z',
        'Jour fixe, Team',
      ],
      [
        'weekly-1/20261026T080000Z',
        '2026-10-26T08:00:00.000Z',
        '2026-10-26T09:00:00.000Z',
        'Jour fixe, Team',
      ],
      [
        'weekly-1/20261109T080000Z',
        '2026-11-10T13:00:00.000Z',
        '2026-11-10T14:30:00.000Z',
        'Verschoben',
      ],
    ]);
    expect(weekly[0]).toMatchObject({
      allDay: false,
      location: 'Raum 1',
      notes: 'Erste Zeile\nZweite ; Zeile mit einem sehr langen Text, der umgebrochen wird',
    });

    const byUid = (uid: string) => events.filter((e) => e.id.split('/')[0] === uid);
    expect(byUid('allday-1')).toEqual([
      {
        id: 'allday-1',
        title: 'Messe',
        location: '',
        notes: '',
        allDay: true,
        start: '2026-11-03',
        end: '2026-11-05',
      },
    ]);
    expect(byUid('monthly-1').map((e) => e.start)).toEqual([
      '2026-10-30T10:00:00.000Z',
      '2026-11-27T10:00:00.000Z',
    ]);
    // Floating times are Berlin's; a zero-length event is kept.
    expect(byUid('floating-1').map((e) => [e.start, e.end])).toEqual([
      ['2026-10-20T08:00:00.000Z', '2026-10-20T08:00:00.000Z'],
    ]);
    expect(byUid('birthday-1').map((e) => [e.id, e.start, e.end])).toEqual([
      ['birthday-1/20261105', '2026-11-05', '2026-11-06'],
    ]);
    expect(byUid('gone-1')).toEqual([]);
    // Sorted by start.
    expect(events.map((e) => e.id)[0]).toBe('weekly-1/20261012T070000Z');

    // A daily rule since 2015 without an end reaches a window years later, and only it.
    const daily = parseIcsEvents(
      [
        'BEGIN:VCALENDAR',
        'BEGIN:VEVENT',
        'UID:d',
        'DTSTART;TZID=Europe/Berlin:20150101T070000',
        'DTEND;TZID=Europe/Berlin:20150101T073000',
        'RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\n'),
      new Date('2026-11-01T00:00:00Z'),
      new Date('2026-11-05T00:00:00Z'),
    );
    expect(daily.map((e) => e.start)).toEqual([
      '2026-11-02T06:00:00.000Z',
      '2026-11-03T06:00:00.000Z',
      '2026-11-04T06:00:00.000Z',
    ]);
  });

  it('finds a CalDAV account from its address, lists its calendars and reads events', async () => {
    const calls: { method: string; url: string; auth: string | null; depth: string | null }[] = [];
    const ics = escapeXml(ICS);
    const WORK = 'https://dav.example.net/dav/calendars/anna/work/';
    /** A single event with an alarm, its version changing with every write. */
    let single = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:single-1',
      'DTSTAMP:20261001T000000Z',
      'SEQUENCE:2',
      'SUMMARY:Einzeln',
      'DTSTART:20261020T080000Z',
      'DTEND:20261020T090000Z',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    let singleTag = '"7"';
    /** Changed by someone else between Slider's look and its write. */
    let race: string | undefined;
    const writes: { method: string; url: string; headers: Headers; body: string }[] = [];
    const server = async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      calls.push({
        method,
        url,
        auth: headers.get('authorization'),
        depth: headers.get('depth'),
      });
      const body = typeof init?.body === 'string' ? init.body : '';
      if (!['PROPFIND', 'REPORT'].includes(method)) writes.push({ method, url, headers, body });
      // The domain's web host sends on, unasked; the server asks for the password.
      if (url === 'https://example.org/.well-known/caldav') {
        return new Response(null, {
          status: 301,
          headers: { Location: 'https://dav.example.net/dav/' },
        });
      }
      if (headers.get('authorization') !== `Basic ${btoa('anna:geheim')}`) {
        return new Response(null, {
          status: 401,
          headers: { 'WWW-Authenticate': 'Basic realm="dav"' },
        });
      }
      if (url === 'https://dav.example.net/dav/') {
        return xml(`<D:multistatus xmlns:D="DAV:"><D:response><D:href>/dav/</D:href>
          <D:propstat><D:prop><D:current-user-principal><D:href>/dav/principals/anna/</D:href>
          </D:current-user-principal></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
          <D:propstat><D:prop><cal:calendar-home-set xmlns:cal="urn:ietf:params:xml:ns:caldav"/>
          </D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response></D:multistatus>`);
      }
      if (url === 'https://dav.example.net/dav/principals/anna/') {
        return xml(`<multistatus xmlns="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav"><response>
          <href>/dav/principals/anna/</href><propstat><prop><cal:calendar-home-set>
          <href>https://dav.example.net/dav/calendars/anna/</href></cal:calendar-home-set></prop>
          <status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`);
      }
      if (url === 'https://dav.example.net/dav/calendars/anna/' && method === 'PROPFIND') {
        const entry = (href: string, props: string) =>
          `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop>
          <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
        return xml(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"
          xmlns:x1="http://apple.com/ns/ical/">
          ${entry('/dav/calendars/anna/', '<d:resourcetype><d:collection/></d:resourcetype>')}
          ${entry(
            '/dav/calendars/anna/work/',
            `<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
            <d:displayname>Arbeit &amp; Team</d:displayname>
            <x1:calendar-color>#FF8800FF</x1:calendar-color>
            <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>`,
          )}
          ${entry(
            '/dav/calendars/anna/shared/',
            `<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
            <d:displayname>Geteilt</d:displayname>
            <d:current-user-privilege-set><d:privilege><d:read/></d:privilege>
            <d:privilege><d:read-current-user-privilege-set/></d:privilege></d:current-user-privilege-set>`,
          )}
          ${entry(
            '/dav/calendars/anna/tasks/',
            `<d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
            <d:displayname>Aufgaben</d:displayname>
            <c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>`,
          )}
          </d:multistatus>`);
      }
      if (url === WORK && method === 'REPORT' && body.includes('name="UID"')) {
        const uid = /<c:text-match[^>]*>([^<]*)</.exec(body)?.[1] ?? '';
        const resource = (href: string, tag: string, data: string) =>
          `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:getetag>${tag}</d:getetag>
          <c:calendar-data>${escapeXml(data)}</c:calendar-data></d:prop>
          <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
        return xml(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
          ${'weekly-1'.includes(uid) ? resource('/dav/calendars/anna/work/a.ics', '"1"', ICS) : ''}
          ${'single-1'.includes(uid) && single ? resource('/dav/calendars/anna/work/b.ics', singleTag, single) : ''}
          </d:multistatus>`);
      }
      // One of that id there already.
      if (url === `${WORK}single-1.ics` && method === 'PUT') {
        return new Response(null, { status: 412 });
      }
      if (url === `${WORK}b.ics` && method === 'PUT') {
        if (headers.get('if-match') !== (race ?? singleTag)) {
          return new Response(null, { status: 412 });
        }
        single = body;
        singleTag = '"8"';
        return new Response(null, { status: 204, headers: { ETag: singleTag } });
      }
      if (url === `${WORK}b.ics` && method === 'DELETE') {
        single = '';
        return new Response(null, { status: 204 });
      }
      if (url.startsWith(WORK) && method === 'PUT') {
        return new Response(null, { status: 201, headers: { ETag: '"n1"' } });
      }
      if (method === 'MKCALENDAR') return new Response(null, { status: 201 });
      if (url === WORK && method === 'PROPPATCH') {
        const named = body.includes('Verboten') ? 'HTTP/1.1 403 Forbidden' : 'HTTP/1.1 200 OK';
        return xml(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/calendars/anna/work/</d:href>
          <d:propstat><d:prop><d:displayname/></d:prop><d:status>${named}</d:status></d:propstat>
          </d:response></d:multistatus>`);
      }
      if (url.endsWith('/anna/shared/') && method === 'DELETE') {
        return new Response(null, { status: 403 });
      }
      if (url === 'https://dav.example.net/dav/calendars/anna/work/' && method === 'REPORT') {
        return xml(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
          <d:response><d:href>/dav/calendars/anna/work/a.ics</d:href><d:propstat><d:prop>
          <d:getetag>"1"</d:getetag><c:calendar-data>${ics}</c:calendar-data></d:prop>
          <d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
      }
      return new Response(null, { status: 404 });
    };
    const options = {
      address: 'anna@example.org',
      username: 'anna',
      password: 'geheim',
      fetch: server as typeof fetch,
      lookup,
    };

    const source = caldavSource(options);
    expect(await source.list()).toEqual([
      {
        remoteId: 'https://dav.example.net/dav/calendars/anna/work/',
        name: 'Arbeit & Team',
        color: '#FF8800',
        rights: { events: true, rename: true, drop: 'delete' },
      },
      // Its privileges say read: shown, nothing written.
      {
        remoteId: 'https://dav.example.net/dav/calendars/anna/shared/',
        name: 'Geteilt',
        color: null,
        rights: { events: false, rename: false, drop: null },
      },
    ]);
    expect(calls.map((c) => [c.method, c.url, c.depth, c.auth !== null])).toEqual([
      ['PROPFIND', 'https://example.org/.well-known/caldav', '0', false],
      ['PROPFIND', 'https://dav.example.net/dav/', '0', false],
      ['PROPFIND', 'https://dav.example.net/dav/', '0', true],
      ['PROPFIND', 'https://dav.example.net/dav/principals/anna/', '0', true],
      ['PROPFIND', 'https://dav.example.net/dav/calendars/anna/', '1', true],
    ]);

    // A fresh source (the caller keeps only the id) learns the redirected site again first.
    calls.length = 0;
    const events = await caldavSource(options).events(
      'https://dav.example.net/dav/calendars/anna/work/',
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-12-01T00:00:00Z'),
    );
    expect(calls.at(-1)).toMatchObject({ method: 'REPORT', depth: '1' });
    expect(events.find((e) => e.id === 'weekly-1/20261109T080000Z')).toMatchObject({
      title: 'Verschoben',
      start: '2026-11-10T13:00:00.000Z',
    });
    expect(events.filter((e) => e.id.startsWith('weekly-1/'))).toHaveLength(4);
    expect(events[0]?.etag).toBe('"1"');

    // Writes: found by UID, changed with the version seen (If-Match), its alarm kept; a series'
    // occurrence is refused – Slider has no series to change it as.
    calls.length = 0;
    const writer = caldavSource(options);
    expect(await writer.get(WORK, 'single-1')).toMatchObject({
      id: 'single-1',
      title: 'Einzeln',
      start: '2026-10-20T08:00:00.000Z',
      etag: '"7"',
    });
    await expect(writer.update(WORK, 'weekly-1/20261012T070000Z', { title: 'X' })).rejects.toThrow(
      'Termine einer Serie lassen sich in diesem Kalender nur beim Anbieter ändern.',
    );
    await expect(writer.update(WORK, 'single-1', { title: 'X' }, '"6"')).rejects.toThrow(CONFLICT);
    expect(writes).toEqual([]);
    const changed = await writer.update(
      WORK,
      'single-1',
      { title: 'Neu, gleich; bald', allDay: true, start: '2026-10-21', end: '2026-10-22' },
      '"7"',
    );
    expect(changed).toMatchObject({
      id: 'single-1',
      title: 'Neu, gleich; bald',
      allDay: true,
      start: '2026-10-21',
      end: '2026-10-22',
      etag: '"8"',
    });
    expect(writes[0]).toMatchObject({ method: 'PUT', url: `${WORK}b.ics` });
    expect(writes[0]!.headers.get('if-match')).toBe('"7"');
    expect(writes[0]!.headers.get('content-type')).toContain('text/calendar');
    expect(single).toContain('SUMMARY:Neu\\, gleich\\; bald\r\n');
    expect(single).toContain('DTSTART;VALUE=DATE:20261021\r\n');
    expect(single).toContain('SEQUENCE:3\r\n');
    expect(single).toContain('BEGIN:VALARM');
    expect(single).not.toContain('20261020T080000Z');
    // Changed elsewhere between: the server's 412 says so too.
    race = '"10"';
    await expect(writer.update(WORK, 'single-1', { notes: 'x' })).rejects.toThrow(CONFLICT);
    race = undefined;
    // Made once more under an id of ours, the answer lost: the one there is answered.
    expect(
      await writer.create(WORK, {
        id: 'single-1',
        title: 'Noch einmal',
        location: '',
        notes: '',
        allDay: true,
        start: '2026-10-21',
        end: '2026-10-22',
      }),
    ).toMatchObject({ id: 'single-1', title: 'Neu, gleich; bald' });
    await writer.remove(WORK, 'single-1', '"8"');
    expect(writes.at(-1)).toMatchObject({ method: 'DELETE', url: `${WORK}b.ics` });
    expect(writes.at(-1)!.headers.get('if-match')).toBe('"8"');
    // Gone already: nothing to delete.
    writes.length = 0;
    await writer.remove(WORK, 'single-1');
    expect(writes).toEqual([]);
    const made = await writer.create(WORK, {
      title: 'Anruf',
      location: '',
      notes: '',
      allDay: false,
      start: '2026-10-22T08:00:00.000Z',
      end: '2026-10-22T08:30:00.000Z',
    });
    expect(made).toMatchObject({ title: 'Anruf', start: '2026-10-22T08:00:00.000Z', etag: '"n1"' });
    expect(writes[0]!.url).toBe(`${WORK}${made.id}.ics`);
    expect(writes[0]!.headers.get('if-none-match')).toBe('*');
    expect(writes[0]!.body).toContain(`UID:${made.id}\r\n`);
    expect(writes[0]!.body).toContain('DTSTART:20261022T080000Z\r\n');

    // Calendars: made under the home, renamed, a refusal said in German.
    writes.length = 0;
    const project = await writer.createCalendar('Projekt <A>', '#112233');
    expect(project).toMatchObject({ name: 'Projekt <A>', rights: { drop: 'delete' } });
    expect(project.remoteId).toMatch(
      /^https:\/\/dav\.example\.net\/dav\/calendars\/anna\/[\w-]+\/$/,
    );
    expect(writes[0]).toMatchObject({ method: 'MKCALENDAR', url: project.remoteId });
    expect(writes[0]!.body).toContain('<d:displayname>Projekt &lt;A&gt;</d:displayname>');
    expect(writes[0]!.body).toContain('#112233');
    await writer.updateCalendar(WORK, { name: 'Büro' });
    await expect(writer.updateCalendar(WORK, { name: 'Verboten' })).rejects.toThrow(
      'Der Kalender-Server lässt diesen Kalender nicht umbenennen.',
    );
    await expect(
      writer.deleteCalendar('https://dav.example.net/dav/calendars/anna/shared/'),
    ).rejects.toThrow('Der Kalender-Server lässt diesen Kalender nicht löschen.');

    // The password goes to no other site, nor in the clear; refusals say so without it.
    calls.length = 0;
    await expect(
      source.events('https://evil.example.com/cal/', new Date(), new Date()),
    ).rejects.toThrow('Diesen Kalender gibt es auf dem Server nicht mehr.');
    // `edu.au` is no site of its own: another university there is a stranger.
    const uni = caldavSource({
      ...options,
      url: 'https://dav.uni.edu.au/',
      fetch: (async (input: string | URL | Request) => {
        calls.push({ method: '', url: String(input), auth: null, depth: null });
        return xml('<multistatus xmlns="DAV:"><response><href>/</href></response></multistatus>');
      }) as typeof fetch,
    });
    await expect(
      uni.events('https://dav.evil.edu.au/cal/', new Date(), new Date()),
    ).rejects.toThrow('Diesen Kalender gibt es auf dem Server nicht mehr.');
    expect(calls.some((c) => c.url.includes('evil'))).toBe(false);
    expect(() => caldavSource({ ...options, url: 'http://dav.example.net/' })).toThrow(/https/);
    const wrong = caldavSource({ ...options, password: 'falsch' });
    const refused = await wrong.list().catch((error: Error) => error.message);
    expect(refused).toBe('Der Kalender-Server hat die Anmeldung abgelehnt.');
    const internal = caldavSource({
      ...options,
      url: 'https://dav.intern.example/',
      lookup: async () => [{ address: '10.0.0.5' }],
    });
    await expect(internal.list()).rejects.toThrow('internen Adresse');
  });
});
