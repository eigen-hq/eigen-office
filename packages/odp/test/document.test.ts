import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { imageSize, isOdpBytes } from '../src';
import { buildPart, parsePart, spaceRun } from '../src/xml';

const DEMO = new Uint8Array(readFileSync(new URL('./fixtures/demo.odp', import.meta.url)));

function png(width: number, height: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height, 0x80);
  for (let y = 0; y < height; y += 1) rows[y * (width * 3 + 1)] = 0;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

describe('presentation files', () => {
  it('are told by their first bytes, their pictures measured by theirs, their XML read and written safely', () => {
    expect(isOdpBytes(DEMO)).toBe(true);
    expect(isOdpBytes(new TextEncoder().encode('%PDF-1.7'))).toBe(false);

    // Reads PNG, GIF, JPEG and WebP headers.
    expect(imageSize(png(64, 48))).toEqual({ mediaType: 'image/png', width: 64, height: 48 });
    const gif = new Uint8Array([...Buffer.from('GIF89a'), 10, 0, 20, 0]);
    expect(imageSize(gif)).toEqual({ mediaType: 'image/gif', width: 10, height: 20 });
    // SOI, an APP0 segment, then SOF0 with height 300, width 400.
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c,
      0x01, 0x90, 0x03, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(imageSize(jpeg)).toEqual({ mediaType: 'image/jpeg', width: 400, height: 300 });
    const webp = new Uint8Array(30);
    webp.set(Buffer.from('RIFF'), 0);
    webp.set(Buffer.from('WEBPVP8X'), 8);
    webp.set([199, 0, 0], 24); // width − 1
    webp.set([99, 0, 0], 27); // height − 1
    expect(imageSize(webp)).toEqual({ mediaType: 'image/webp', width: 200, height: 100 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();

    // A run of spaces is as long as the file says – up to a cap, or a few bytes become gigabytes.
    expect([undefined, '3', '0', 'x', '400000000'].map((count) => spaceRun(count).length)).toEqual([
      1, 3, 1, 1, 10_000,
    ]);
    // A CDATA section stays text when the part is written again – never markup of its own.
    expect(buildPart(parsePart('<a>x<![CDATA[<b href="y">&]]>z</a>', 'content.xml'))).toBe(
      '<a>x&lt;b href="y"&gt;&amp;z</a>',
    );
  });
});
