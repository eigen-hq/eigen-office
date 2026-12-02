import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { OdpDocument, blankOdp, isOdpBytes } from '../src';
import { buildPart, parsePart, spaceRun } from '../src/xml';

describe('blankOdp', () => {
  it('is a different ODP each time with one empty 16:9 slide the editor can work on', async () => {
    const bytes = await blankOdp(new Date('2026-10-27T10:00:00Z'));
    expect(isOdpBytes(bytes)).toBe(true);
    // A run of spaces is as long as the file says – up to a cap, or a few bytes become gigabytes.
    expect([undefined, '3', '0', 'x', '400000000'].map((count) => spaceRun(count).length)).toEqual([
      1, 3, 1, 1, 10_000,
    ]);
    // A CDATA section stays text when the part is written again – never markup of its own.
    expect(buildPart(parsePart('<a>x<![CDATA[<b href="y">&]]>z</a>', 'content.xml'))).toBe(
      '<a>x&lt;b href="y"&gt;&amp;z</a>',
    );
    const document = await OdpDocument.open(bytes);
    expect(document.pageSize()).toEqual({ width: 28, height: 15.75 });
    const slides = document.slides();
    expect(slides).toHaveLength(1);
    expect(slides[0]).toMatchObject({ hidden: false, elements: [] });
    // Of its master it shows a background of one colour – the browser draws that; a footer
    // without text and a title are not drawn, a shape of the master is (`masterElements`, by the
    // browser where it can) – a number frame the slide switches off not, a page number in a text
    // of the master filled for the slide –, a master's gradient here a stand-in.
    expect(slides[0]).toMatchObject({ masterDrawn: false, masterColor: '#ffffff' });
    const blankStyles = await (await JSZip.loadAsync(bytes)).file('styles.xml')!.async('string');
    const withMaster = async (master: (xml: string) => string) => {
      const zip = await JSZip.loadAsync(bytes);
      zip.file('styles.xml', master(blankStyles));
      return (await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }))).slides()[0];
    };
    const shapes = (xml: string) => (part: string) =>
      part.replace('draw:style-name="Mdp1"/>', `draw:style-name="Mdp1">${xml}</style:master-page>`);
    const box = 'svg:x="1cm" svg:y="1cm" svg:width="4cm" svg:height="1cm"';
    expect(
      await withMaster(
        shapes(
          `<draw:frame presentation:class="footer" ${box}><draw:text-box/></draw:frame>` +
            `<draw:frame presentation:class="title" ${box}><draw:text-box/></draw:frame>`,
        ),
      ),
    ).toMatchObject({ masterDrawn: false, masterColor: '#ffffff', masterElements: [] });
    const decorated = await withMaster(
      shapes(
        `<draw:rect ${box}/>` +
          `<draw:frame presentation:class="page-number" ${box}><draw:text-box><text:p><text:page-number/></text:p></draw:text-box></draw:frame>` +
          `<draw:frame ${box}><draw:text-box><text:p>Seite <text:page-number/></text:p></draw:text-box></draw:frame>`,
      ),
    );
    expect(decorated).toMatchObject({
      masterDrawn: false,
      masterFills: [{ type: 'solid', color: '#ffffff' }],
      masterElements: [
        { kind: 'shape', paint: expect.anything() },
        { role: null, paragraphs: ['Seite 1'], paint: expect.anything() },
      ],
    });
    // A field frame's automatic text style holds, as Impress draws it – any other shape's not
    // (probed on Blue Curve's page number). The date of the day drawn as its declaration writes
    // it (a data style of content.xml under a master's shape, one Impress knows).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 4, 10));
    const numbered = await (async () => {
      const zip = await JSZip.loadAsync(bytes);
      const end =
        '<style:style style:name="MPend" style:family="paragraph"><style:paragraph-properties fo:text-align="end"/></style:style>';
      const frame = (extra: string, text: string) =>
        `<draw:frame ${extra} draw:text-style-name="MPend" ${box}><draw:text-box><text:p>${text}<text:page-number/></text:p></draw:text-box></draw:frame>`;
      zip.file(
        'styles.xml',
        shapes(
          frame('presentation:class="page-number"', '') +
            frame('', 'Seite ') +
            `<draw:frame presentation:class="date-time" ${box}><draw:text-box><text:p><presentation:date-time/></text:p></draw:text-box></draw:frame>`,
        )(blankStyles.replace('</office:automatic-styles>', `${end}$&`)),
      );
      const content = await zip.file('content.xml')!.async('string');
      zip.file(
        'content.xml',
        content
          .replace('display-page-number="false"', 'display-page-number="true"')
          .replace('display-date-time="false"', 'display-date-time="true"')
          .replace(
            '</office:automatic-styles>',
            '<number:date-style style:name="D1"><number:day number:style="long"/><number:text>.</number:text><number:month number:style="long"/><number:text>.</number:text><number:year number:style="long"/></number:date-style>$&',
          )
          .replace(
            '<draw:page ',
            '<presentation:date-time-decl presentation:name="dtd1" presentation:source="current" style:data-style-name="D1"/>$&presentation:use-date-time-name="dtd1" ',
          ),
      );
      return (await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }))).slides()[0];
    })();
    vi.useRealTimers();
    expect(
      numbered!.masterElements.map((element) => [
        element.live?.paragraphs[0]?.align,
        !!element.paint,
      ]),
    ).toEqual([
      ['right', true],
      ['left', true],
      ['left', true],
    ]);
    expect(numbered!.masterElements[2]!.live?.paragraphs[0]?.runs[0]?.field?.shown).toBe(
      '04.03.2026',
    );
    // A master's shape mirrored once and turned stands at the negated turn (Impress mirrors
    // after turning); one mirrored both ways as turned; an empty pill growing without wrap as in
    // the file (Impress grows none without text); boxes casting shadows – all drawn by the
    // browser.
    const triangle = (mirror: string, at: number) =>
      `<draw:custom-shape svg:width="3cm" svg:height="2cm" draw:transform="rotate (0.5235987756) translate (${at}cm 4cm)"><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" ${mirror} draw:type="non-primitive" draw:enhanced-path="M 0 0 L 21600 10800 0 21600 L 5400 10800 Z N"/></draw:custom-shape>`;
    const mirrored = await withMaster((xml) =>
      shapes(
        triangle('draw:mirror-vertical="true"', 2) +
          triangle('draw:mirror-horizontal="true" draw:mirror-vertical="true"', 8) +
          `<draw:custom-shape draw:style-name="pill" ${box}><text:p/><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="round-rectangle" draw:modifiers="10800"/></draw:custom-shape>` +
          `<draw:custom-shape draw:style-name="cast" ${box}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle"/></draw:custom-shape><draw:custom-shape draw:style-name="cast-once" ${box}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle"/></draw:custom-shape><draw:rect draw:style-name="cast" ${box}/><draw:custom-shape draw:style-name="cast" ${box}><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="ellipse"/></draw:custom-shape>`,
      )(xml)
        .replace(
          '</office:automatic-styles>',
          '<style:style style:name="pill" style:family="graphic"><style:graphic-properties fo:wrap-option="no-wrap" draw:auto-grow-height="true"/></style:style>' +
            '<style:style style:name="cast-once" style:family="graphic" style:parent-style-name="quiet"><style:graphic-properties draw:shadow="visible"/></style:style>$&',
        )
        .replace(
          '</office:styles>',
          '<style:style style:name="cast" style:family="graphic"><style:graphic-properties draw:shadow="visible" draw:shadow-offset-x="0.1cm" draw:shadow-offset-y="-0.1cm"/></style:style>' +
            '<style:style style:name="quiet" style:family="graphic"><style:graphic-properties draw:shadow="hidden" draw:shadow-offset-x="0.1cm" draw:shadow-offset-y="-0.1cm"/></style:style>$&',
        ),
    );
    expect(mirrored!.masterElements.map((element) => [element.rotation, !!element.paint])).toEqual([
      [30, true],
      [330, true],
      [0, true],
      [0, true],
      [0, true],
      [0, true],
      [0, true],
    ]);
    // A custom rectangle's shadow its common styles cast Impress casts twice (at its offset and
    // twice that): opaque, one twice as far; cast in its automatic style alone, by a rect or by a
    // custom ellipse, once.
    expect(
      mirrored!.masterElements.slice(3).map((element) => element.look?.effects.shadow?.y),
    ).toEqual([-5.67, -2.835, -2.835, -2.835]);
    // Made-up ids of their own, never the slide's elements'.
    expect(decorated!.masterElements.map((element) => element.id)).toEqual([
      expect.stringMatching(/^m[0-9a-f]{8}-0$/),
      expect.stringMatching(/^m[0-9a-f]{8}-2$/),
    ]);
    // A gradient naming none: Impress's own, its line colour to white (`areaGradient`).
    expect(
      await withMaster((xml) =>
        xml.replace('draw:fill="solid" draw:fill-color="#ffffff"', 'draw:fill="gradient"'),
      ),
    ).toMatchObject({
      masterDrawn: false,
      masterColor: null,
      masterFills: [
        {
          type: 'gradient',
          kind: 'linear',
          angle: 180,
          stops: [
            { at: 0, color: '#3465a4' },
            { at: 1, color: '#ffffff' },
          ],
        },
      ],
    });
    // A picture fill naming a picture the file does not define: Impress draws nothing.
    expect(
      await withMaster((xml) =>
        xml.replace(
          'draw:fill="solid" draw:fill-color="#ffffff"',
          'draw:fill="bitmap" draw:fill-image-name="nowhere" style:repeat="stretch"',
        ),
      ),
    ).toMatchObject({ masterDrawn: false, masterFills: [] });
    // Its own background: one colour the browser draws, a hatch a stand-in.
    const ownGround = async (fill: string) => {
      const zip = await JSZip.loadAsync(bytes);
      const content = await zip.file('content.xml')!.async('string');
      zip.file('content.xml', content.replace('presentation:display-header="false"', `${fill} $&`));
      return (await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }))).slides()[0];
    };
    expect(slides[0]).toMatchObject({ groundDrawn: false });
    expect(await ownGround('draw:fill="solid" draw:fill-color="#123456"')).toMatchObject({
      ownBackground: true,
      groundDrawn: false,
    });
    expect(await ownGround('draw:fill="hatch"')).toMatchObject({ groundDrawn: true });
    document.ensureIds();
    expect(isOdpBytes(await document.toBytes())).toBe(true);

    // Picture links are declared – an undeclared `xlink:href` is no picture to Impress – and
    // a deck written before without it gets it on its next edit.
    const contentOf = async (odp: Uint8Array) =>
      (await (await JSZip.loadAsync(odp)).file('content.xml')!.async('string')).slice(0, 2000);
    expect(await contentOf(bytes)).toContain('xmlns:xlink=');
    const old = await JSZip.loadAsync(bytes);
    const xml = await old.file('content.xml')!.async('string');
    old.file('content.xml', xml.replace(/ xmlns:xlink="[^"]*"/, ''));
    const healed = await OdpDocument.open(await old.generateAsync({ type: 'uint8array' }));
    expect(healed.ensureIds()).toBeGreaterThan(0);
    expect(await contentOf(await healed.toBytes())).toContain('xmlns:xlink=');

    // Its font reads as Impress draws it: frames without a parent style take „standard“
    // (Inter here, Impress's own Liberation Sans in decks written before it was there), and
    // a font name content.xml does not declare means nothing to Impress. Its letters are
    // kerned; a deck that says nothing of kerning is not (Impress's default, `kerning`).
    const fontsOf = async (odp: Uint8Array) => {
      const zip = await JSZip.loadAsync(odp);
      const xml = await zip.file('content.xml')!.async('string');
      zip.file(
        'content.xml',
        xml
          .replace(
            '</office:automatic-styles>',
            '<style:style style:name="T1" style:family="text"><style:text-properties style:font-name="Inter"/></style:style><style:style style:name="g" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none"/></style:style></office:automatic-styles>',
          )
          .replace(
            /(<draw:page [^>]*?)\/>/,
            '$1><draw:frame draw:style-name="g" draw:name="A" svg:x="1cm" svg:y="1cm" svg:width="20cm" svg:height="3cm"><draw:text-box><text:p><text:span>plain</text:span><text:span text:style-name="T1"> named</text:span></text:p></draw:text-box></draw:frame></draw:page>',
          ),
      );
      const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      const runs = document.slides()[0]!.elements[0]!.live!.paragraphs[0]!.runs;
      return [...new Set(runs.map((run) => run.font + (run.kerning === false ? ' unkerned' : '')))];
    };
    expect(await fontsOf(bytes)).toEqual(['Inter']);
    const before = await JSZip.loadAsync(bytes);
    const styles = await before.file('styles.xml')!.async('string');
    before.file(
      'styles.xml',
      styles
        .replace(/<style:style style:name="standard"[\s\S]*?<\/style:style>/, '')
        .replaceAll(' style:letter-kerning="true"', ''),
    );
    expect(await fontsOf(await before.generateAsync({ type: 'uint8array' }))).toEqual([
      'Liberation Sans unkerned',
    ]);

    // Is a different file each time.
    const a = await blankOdp(new Date('2026-10-27T10:00:00Z'));
    const b = await blankOdp(new Date('2026-10-27T10:00:01Z'));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);

    // A text box put in declares the `loext:` its text styles use (`loext:opacity`) – else the
    // AI's next styles copied from them are refused („Unknown namespace in loext:opacity“).
    const added = await OdpDocument.open(a);
    added.ensureIds();
    added.apply([
      {
        type: 'addElement',
        pageId: added.slides()[0]!.pageId!,
        elementId: 'sl-text1',
        kind: 'text',
        box: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 },
        fill: null,
        stroke: null,
        paragraphs: [
          {
            runs: [
              {
                text: 'Hallo',
                font: 'Inter',
                size: 20,
                color: '#112233',
                bold: false,
                italic: false,
                underline: false,
              },
            ],
            align: 'left',
          },
        ],
      },
      // A table too: `table:` declared, else Impress drops the frame (the blank deck has none).
      {
        type: 'addTable',
        pageId: added.slides()[0]!.pageId!,
        elementId: 'sl-table1',
        box: { x: 0.1, y: 0.4, w: 0.6, h: 0.3 },
        rows: 3,
        cols: 3,
        header: true,
        headerFill: '#2563eb',
        headerColor: '#ffffff',
        fill: null,
        line: { color: '#112233', width: 1 },
        text: {
          font: 'Inter',
          size: 18,
          color: '#112233',
          bold: false,
          italic: false,
          underline: false,
        },
      },
    ]);
    const content = await (
      await JSZip.loadAsync(await added.toBytes())
    )
      .file('content.xml')!
      .async('string');
    expect(content).toContain('loext:opacity');
    expect(content).toContain('xmlns:loext=');
    expect(content).toContain('xmlns:table=');
    // Such styles made on a copy and carried into the deck itself (the AI's change made with the
    // editor's operations): taken there too, the namespace declared.
    const deck = await OdpDocument.open(b);
    deck.addOwnStyles(
      '<style:style style:name="slT1" style:family="text"><style:text-properties fo:color="#112233" loext:opacity="100%"/></style:style>',
    );
    const own = await (
      await JSZip.loadAsync(await deck.toBytes())
    )
      .file('content.xml')!
      .async('string');
    expect(own).toContain('xmlns:loext=');
  });
});
