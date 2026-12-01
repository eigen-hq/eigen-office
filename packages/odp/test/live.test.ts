import { readFileSync } from 'node:fs';
import {
  FIELD_CHAR,
  textAreaInset,
  type LiveRun,
  type LiveTextStyle,
  type RichParagraph,
} from '@slider/shared';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { listLabels, listOf } from '@slider/shared/live-text';
import { OdpDocument, OdpError, placedBox } from '../src';
import { OdpArchive } from '../src/archive';
import { darkColor } from '../src/live-write';

const DEMO = new Uint8Array(readFileSync(new URL('./fixtures/demo.odp', import.meta.url)));

const open = async () => {
  const document = await OdpDocument.open(DEMO);
  document.ensureIds();
  return document;
};

const roundtrip = async (document: OdpDocument) => OdpDocument.open(await document.toBytes());

const byName = (document: OdpDocument, slide: number, name: string) => {
  const found = document.slides()[slide]?.elements.find((element) => element.name === name);
  if (!found) throw new Error(`no ${name} on slide ${slide}`);
  return found;
};

/** The fill each shape named `name` gets from its paragraph style, which Impress draws. */
const textStyleFills = async (bytes: Uint8Array, name: string) => {
  const content = await (await OdpArchive.open(bytes)).readText('content.xml');
  return [...content.matchAll(new RegExp(`<draw:[^>]* draw:name="${name}"[^>]*>`, 'g'))].map(
    ([shape]) => {
      const style = / draw:text-style-name="([^"]*)"/.exec(shape)?.[1];
      const props = new RegExp(
        `<style:style [^>]*style:name="${style}"[^>]*>.*?<loext:graphic-properties([^>]*)>`,
      ).exec(content)?.[1];
      return {
        fill: / draw:fill="([^"]*)"/.exec(props ?? '')?.[1],
        color: / draw:fill-color="([^"]*)"/.exec(props ?? '')?.[1],
      };
    },
  );
};

const style = (over: Partial<LiveTextStyle> = {}): LiveTextStyle => ({
  font: 'Calibri',
  size: 20,
  color: '#112233',
  bold: false,
  italic: false,
  underline: false,
  ...over,
});
const run = (text: string, over: Partial<LiveTextStyle> = {}): LiveRun => ({
  ...style(over),
  text,
});

describe('live elements', () => {
  it('draws text frames and boxes live, resolving placeholder looks, and types in any shape with text, its fields too', async () => {
    const document = await open();
    const live = document
      .slides()
      .map((slide) => slide.elements.map((element) => [element.name, element.live !== null]));
    expect(live[2]).toEqual([
      ['Title 1', true],
      ['Tabelle Umsatz', false],
      ['Hinweis', true],
    ]);
    expect(live[3]).toEqual([
      ['Title 1', true],
      ['Roadmap Visual', false],
      ['Meilensteine', false],
    ]);
    // Resolves the look of placeholder text through its styles.
    {
      const document = await open();
      const title = byName(document, 0, 'Title 1').live!;
      expect(title.verticalAlign).toBe('bottom');
      expect(title.fill).toBeNull();
      expect(title.paragraphs[0]).toMatchObject({
        align: 'center',
        fontIndependent: true,
        lineSpacing: { type: 'proportional', value: 0.9 },
        runs: [{ text: 'Q4 Strategie 2026', font: 'Calibri Light', size: 60, color: '#000000' }],
      });
      const agenda = byName(document, 1, 'Content 2').live!;
      expect(agenda.paragraphs).toHaveLength(4);
      expect(agenda.paragraphs[0]).toMatchObject({
        level: 1,
        spaceBefore: expect.closeTo(10, 1),
        marginLeft: 18,
        bullet: { char: '•', font: 'Arial', size: 28, at: 0, width: 18 },
      });
      const hint = byName(document, 2, 'Hinweis').live!;
      expect(hint).toMatchObject({ fill: '#f1f5f9', stroke: null, verticalAlign: 'middle' });
      expect(hint.paragraphs[0]?.runs[0]).toMatchObject({ italic: true, color: '#334155' });
    }
    // A shape's automatic style and its automatic `draw:text-style-name` give its text nothing –
    // but the font-independent line spacing – as in Impress; a common style gives it all.
    {
      const zip = await JSZip.loadAsync(DEMO);
      const content = (await zip.file('content.xml')!.async('string'))
        .replace(
          /(<style:style style:name="gr3"[^>]*>.*?)(<\/style:style>)/,
          '$1<style:text-properties fo:font-family="Courier New"/>$2',
        )
        .replace(
          /(<style:style style:name="P12"[^>]*>.*?)(<\/style:style>)/,
          '$1<style:text-properties fo:font-family="Courier New"/>$2',
        );
      zip.file('content.xml', content);
      const hint = async () => {
        const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
        document.ensureIds();
        return byName(document, 2, 'Hinweis').live!.paragraphs[0]!;
      };
      expect(await hint()).toMatchObject({ fontIndependent: true });
      expect((await hint()).runs[0]?.font).not.toBe('Courier New');
      const styles = (await zip.file('styles.xml')!.async('string')).replace(
        '</office:styles>',
        '<style:style style:name="Mono" style:family="graphic" style:parent-style-name="standard"><style:text-properties fo:font-family="Courier New"/></style:style></office:styles>',
      );
      zip.file('styles.xml', styles);
      zip.file('content.xml', content.replace(/(style:name="gr3"[^>]*)standard"/, '$1Mono"'));
      expect((await hint()).runs[0]?.font).toBe('Courier New');
    }
    // Text of automatic colour over no fill of its own: white over a dark background – the
    // slide's own, a gradient's by its first and last colours halved – as Impress draws it.
    {
      const document = await open();
      document.addOwnStyles(
        '<style:style style:name="dpDark" style:family="drawing-page"><style:drawing-page-properties draw:background-size="full" draw:fill="solid" draw:fill-color="#101010"/></style:style>' +
          '<style:style style:name="dpFade" style:family="drawing-page"><style:drawing-page-properties draw:background-size="full" draw:fill="gradient" draw:fill-gradient-name="Fade"/></style:style>' +
          '<draw:gradient draw:name="Fade" draw:style="linear" draw:start-color="#ffffff" draw:end-color="#000000" draw:angle="0"/>',
      );
      const plain = (page: string, style: string) =>
        `<draw:page xml:id="${page}" draw:name="${page}" draw:style-name="${style}" draw:master-page-name="${document.masterPages()[0]!.name}"><draw:frame xml:id="${page}t" draw:layer="layout" svg:x="1cm" svg:y="1cm" svg:width="10cm" svg:height="2cm"><draw:text-box><text:p>Auto</text:p></draw:text-box></draw:frame></draw:page>`;
      document.insertSlide(0, plain('dark', 'dpDark'), { trusted: true });
      document.insertSlide(1, plain('fade', 'dpFade'), { trusted: true });
      const color = (slide: number) =>
        document.slides()[slide]!.elements[0]!.live!.paragraphs[0]!.runs[0]!.color;
      expect([color(0), color(1)]).toEqual(['#ffffff', '#ffffff']);
    }
    // Where no style sets the text's distance from the box – the file's „standard“ neither –:
    // none, placeholders and frames alike (Impress's item default, probed; a placeholder's
    // text otherwise jumped when typing began).
    {
      const zip = await JSZip.loadAsync(DEMO);
      for (const name of ['content.xml', 'styles.xml']) {
        const xml = await zip.file(name)!.async('string');
        zip.file(name, xml.replace(/ fo:padding(-\w+)?="[^"]*"/g, ''));
      }
      const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      document.ensureIds();
      expect(byName(document, 0, 'Title 1').live!.padding).toEqual({
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
      });
      expect(byName(document, 2, 'Hinweis').live!.padding).toEqual({
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
      });
    }
    // A shape of no style – or of an automatic one of no parent – drawn as „standard“ (a text
    // frame filled too), one under a common style of no parent on the default style and
    // Impress's item defaults alone; the text at the top; a picture without area or line. A line
    // width of its automatic style moves its text in by half its change over „standard“'s on
    // each side that style pads not (Impress's #i25616#).
    {
      const zip = await JSZip.loadAsync(DEMO);
      const styles = await zip.file('styles.xml')!.async('string');
      zip.file(
        'styles.xml',
        styles.replace(
          '</office:styles>',
          '<style:style style:name="r4plain" style:family="graphic"/>' +
            '<style:style style:name="r4bare" style:family="graphic"><style:graphic-properties svg:stroke-color="#000000"/></style:style></office:styles>',
        ),
      );
      const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
      document.ensureIds();
      document.addStyles(
        '<style:style style:name="r11wide" style:family="graphic"><style:graphic-properties svg:stroke-width="0.35cm" fo:padding-left="0.5cm"/></style:style>',
      );
      const box = (y: number) => `svg:x="1cm" svg:y="${y}cm" svg:width="6cm" svg:height="2cm"`;
      document.insertSlide(
        document.slides().length,
        `<draw:page xml:id="defaults" draw:name="defaults" draw:master-page-name="Title_20_and_20_Content">` +
          `<draw:frame draw:name="F" ${box(1)}><draw:text-box><text:p>F</text:p></draw:text-box></draw:frame>` +
          `<draw:rect draw:name="R" ${box(4)}><text:p>R</text:p></draw:rect>` +
          `<draw:frame draw:name="P" draw:style-name="r4plain" ${box(7)}><draw:text-box><text:p>P</text:p></draw:text-box></draw:frame>` +
          `<draw:rect draw:name="B" draw:style-name="r4bare" ${box(10)}><text:p>B</text:p></draw:rect>` +
          `<draw:rect draw:name="W" draw:style-name="r11wide" ${box(16)}><text:p>W</text:p></draw:rect>` +
          `<draw:frame draw:name="I" ${box(13)}><draw:image xlink:href="Pictures/1000000000000140000000B4BC9E3B02.png"/></draw:frame>` +
          `</draw:page>`,
        { trusted: true },
      );
      const at = document.slides().length - 1;
      const live = (name: string) => byName(document, at, name).live!;
      for (const name of ['F', 'R'])
        expect(live(name)).toMatchObject({
          fill: '#18a303',
          stroke: { color: '#127a02' },
          verticalAlign: 'top',
          padding: { top: expect.closeTo(3.54, 2), left: expect.closeTo(7.09, 2) },
        });
      expect(live('P')).toMatchObject({
        fill: '#729fcf',
        stroke: { color: '#3465a4', width: 0 },
        verticalAlign: 'top',
        padding: { top: 0, left: 0 },
      });
      expect(live('B')).toMatchObject({ fill: '#729fcf', stroke: { color: '#000000' } });
      expect(live('W').padding).toEqual({
        top: expect.closeTo(7.0, 2),
        bottom: expect.closeTo(7.0, 2),
        left: expect.closeTo(14.17, 2),
        right: expect.closeTo(10.545, 3),
      });
      expect(byName(document, at, 'I').paint?.outline).toBe('picture');
    }
    // Types in any shape with text, its fields too.
    {
      const document = await open();
      // Under the picture or not: only the typed text is drawn over it, the slide stays as it is.
      const roadmap = byName(document, 3, 'Roadmap Visual');
      document.apply([
        { type: 'setBox', elementId: byName(document, 3, 'Title 1').id, box: roadmap.bbox },
      ]);
      expect(byName(document, 3, 'Title 1').live).not.toBeNull();
      // A field is a run of its own, one character (`FIELD_CHAR`) typed around, showing what
      // Impress draws: the slide's number and count, nothing for the author's name not fixed
      // (the probed Impress knows no user) nor the title, the file's text for the rest.
      const frame = (name: string, inner: string) =>
        `<draw:frame draw:name="${name}" svg:x="2cm" svg:y="2cm" svg:width="10cm" svg:height="3cm"><draw:text-box>${inner}</draw:text-box></draw:frame>`;
      const quiet = '<text:author-name text:fixed="false">Anna</text:author-name>';
      const link =
        '<text:a xlink:type="simple" xlink:href="https://example.com/?a=1&amp;b=2"><text:span>Link</text:span></text:a>';
      document.insertSlide(
        document.slides().length,
        `<draw:page draw:name="fields" draw:master-page-name="Title_20_and_20_Content">${[
          frame('quiet', `<text:p>vor <text:span>${quiet}</text:span></text:p><text:p>B</text:p>`),
          frame(
            'fixed',
            '<text:p><text:author-name text:fixed="true">Anna</text:author-name></text:p>',
          ),
          frame('titled', '<text:p>Zu <text:title>Deck</text:title>!</text:p>'),
          frame(
            'counted',
            `<text:p><text:page-number>9</text:page-number>/<text:page-count>1</text:page-count> ${link} <text:date text:fixed="true">02.01.20</text:date><text:variable-get text:name="v">x</text:variable-get>\uFFFC</text:p>`,
          ),
          // A field the editor could not carry as it is (an address too long for it) leaves its
          // frame a stand-in: typed, it would be lost.
          frame(
            'foreign',
            `<text:p><text:a xlink:href="https://example.com/${'a'.repeat(2_100)}">Hier</text:a></text:p>`,
          ),
        ].join('')}</draw:page>`,
      );
      const fields = document.slides().length - 1;
      const shown = (name: string) =>
        byName(document, fields, name).live?.paragraphs.map((p) =>
          p.runs
            .map((r) => (r.field ? `[${r.field.shown}]` : r.link ? `<${r.text}>` : r.text))
            .join(''),
        );
      expect([shown('quiet'), shown('fixed'), shown('titled'), shown('counted')]).toEqual([
        ['vor []', 'B'],
        ['[Anna]'],
        ['Zu []!'],
        [`[${fields + 1}]/[${fields + 1}] <Link> [02.01.20][x]`],
      ]);
      expect(byName(document, fields, 'foreign').live).toBeNull();
      const typed = byName(document, fields, 'quiet');
      const author = typed.live!.paragraphs[0]!.runs[1]!;
      const linked = byName(document, fields, 'counted').live!.paragraphs[0]!.runs[4]!;
      // A link is no field: its text typed like any, the link a property of its runs.
      expect([author.text, author.field?.tag, linked.text, linked.link]).toEqual([
        FIELD_CHAR,
        'text:author-name',
        'Link',
        { href: 'https://example.com/?a=1&b=2', attributes: { 'xlink:type': 'simple' } },
      ]);
      const content = async (doc: OdpDocument) =>
        (await OdpArchive.open(await doc.toBytes())).readText('content.xml');
      const authors = async (doc: OdpDocument) =>
        (await content(doc)).match(/<text:author-name[^>]*>[^<]*<\/text:author-name>/g);
      // Typed around, the field stays as the file had it; a link pasted in and typed on at its
      // end is written around its runs again, with its address.
      document.apply([
        {
          type: 'setRichText',
          elementId: typed.id,
          paragraphs: [
            {
              align: 'left',
              runs: [run('Davor '), author, run(' danach '), { ...linked, text: 'Linkziel' }],
            },
            { align: 'left', runs: [run('B')] },
          ],
        },
      ]);
      const once = await roundtrip(document);
      const again = byName(once, fields, 'quiet').live!.paragraphs[0]!.runs;
      expect(again.map((r) => r.field?.tag ?? (r.link ? `<${r.text}>` : r.text))).toEqual([
        'Davor ',
        'text:author-name',
        ' danach ',
        '<Linkziel>',
      ]);
      expect(await content(once)).toMatch(
        /<text:a xlink:type="simple" xlink:href="https:\/\/example\.com\/\?a=1&amp;b=2"><text:span [^>]*>Linkziel<\/text:span><\/text:a>/,
      );
      expect(await authors(once)).toEqual([
        quiet,
        '<text:author-name text:fixed="true">Anna</text:author-name>',
      ]);
      expect(
        (await content(once)).split('xlink:href="https://example.com/?a=1&amp;b=2"'),
      ).toHaveLength(3);
      // Deleted, it is gone; a field Slider does not write is refused.
      once.apply([
        {
          type: 'setRichText',
          elementId: typed.id,
          paragraphs: [{ align: 'left', runs: [run('Davor danach')] }],
        },
      ]);
      expect(await authors(once)).toHaveLength(1);
      expect(() =>
        once.apply([
          {
            type: 'setRichText',
            elementId: typed.id,
            paragraphs: [
              {
                align: 'left',
                runs: [{ ...author, field: { ...author.field!, tag: 'text:script' } }],
              },
            ],
          },
        ]),
      ).toThrow(OdpError);
      // Plain text (`setText`): a paragraph whose text stays keeps its fields, one changed is
      // the text given.
      const plain = byName(once, fields, 'fixed');
      once.apply([{ type: 'setText', elementId: plain.id, paragraphs: ['Anna', 'neu'] }]);
      expect(await authors(once)).toHaveLength(1);
      once.apply([{ type: 'setText', elementId: plain.id, paragraphs: ['Bert'] }]);
      expect(await authors(once)).toBeNull();
      expect(byName(once, fields, 'quiet').paint).toBeDefined();
    }
    // Without wrap, as Impress lays it out: a block by the box's anchor – „Blocksatz“
    // filling the box and running out on its shape's paragraph side (its graphic style's) –, a text
    // frame growing in width (a frame wraps whatever `fo:wrap-option` says), a `draw:rect` and a
    // `draw:polygon` always (its text typed in its box, drawn by the browser).
    // Not what Impress grows otherwise: a shape growing in height grows in width too, a frame
    // drawn grown. Typed text keeps it.
    {
      const document = await open();
      const graphic = (name: string, props: string, paragraph = '') =>
        `<style:style style:name="${name}" style:family="graphic"><style:graphic-properties draw:stroke="none" ${props.includes('draw:fill=') ? '' : 'draw:fill="none" '}${props}/>${paragraph}</style:style>`;
      document.addStyles(
        [
          graphic('nw-block', 'fo:wrap-option="no-wrap" draw:textarea-horizontal-align="justify"'),
          graphic(
            'nw-block-right',
            'fo:wrap-option="no-wrap"',
            '<style:paragraph-properties fo:text-align="end"/>',
          ),
          graphic('nw-center', 'fo:wrap-option="no-wrap" draw:textarea-horizontal-align="center"'),
          graphic('nw-frame', 'fo:wrap-option="no-wrap"'),
          graphic('nw-grows', 'draw:auto-grow-width="true" draw:textarea-horizontal-align="left"'),
          graphic('nw-grows-block', 'draw:auto-grow-width="true"'),
          graphic('nw-grows-filled', 'draw:auto-grow-width="true" draw:fill="solid"'),
          graphic('nw-tall', 'fo:wrap-option="no-wrap" draw:auto-grow-height="true"'),
          graphic('nw-rect', 'fo:wrap-option="wrap" draw:textarea-horizontal-align="center"'),
          graphic('nw-wraps', 'fo:wrap-option="wrap"'),
          graphic('nw-polygon', 'fo:wrap-option="wrap" draw:textarea-horizontal-align="center"'),
        ].join(''),
      );
      const shapes = [
        ['custom', 'nw-block'],
        ['rect', 'nw-block-right'],
        ['custom', 'nw-center'],
        ['frame', 'nw-frame'],
        ['frame', 'nw-grows'],
        ['frame', 'nw-grows-block'],
        ['frame', 'nw-grows-filled'],
        ['rect', 'nw-tall'],
        ['rect', 'nw-rect'],
        ['custom', 'nw-wraps'],
        ['polygon', 'nw-polygon'],
      ].map(([tag, name], i) => {
        const common = `draw:name="${name}" draw:style-name="${name}" svg:x="1cm" svg:y="${i * 2}cm" svg:width="4cm" svg:height="1cm"`;
        const text = '<text:p>Eine Zeile, breiter als die Box</text:p>';
        return tag === 'frame'
          ? `<draw:frame ${common}><draw:text-box>${text}</draw:text-box></draw:frame>`
          : tag === 'rect'
            ? `<draw:rect ${common}>${text}</draw:rect>`
            : tag === 'polygon'
              ? `<draw:polygon ${common} svg:viewBox="0 0 4000 1000" draw:points="0,0 4000,0 4000,1000 0,1000">${text}</draw:polygon>`
              : `<draw:custom-shape ${common}>${text}<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/></draw:custom-shape>`;
      });
      document.insertSlide(
        document.slides().length,
        `<draw:page draw:name="nowrap" draw:master-page-name="Title_20_and_20_Content">${shapes.join('')}</draw:page>`,
      );
      const slide = document.slides().at(-1)!;
      expect(slide.elements.map((element) => [element.name, element.live?.noWrap])).toEqual([
        ['nw-block', { fill: true, align: 'left' }],
        ['nw-block-right', { fill: true, align: 'right' }],
        ['nw-center', { fill: false, align: 'center' }],
        ['nw-frame', undefined],
        ['nw-grows', { fill: false, align: 'left' }],
        ['nw-grows-block', { fill: true, align: 'center' }],
        ['nw-grows-filled', undefined],
        ['nw-tall', undefined],
        ['nw-rect', { fill: false, align: 'center' }],
        ['nw-wraps', undefined],
        ['nw-polygon', { fill: false, align: 'center' }],
      ]);
      expect(slide.elements[6]!.live).toBeNull();
      expect(
        document
          .census()
          .filter((entry) => entry.page === `Folie ${slide.index + 1}`)
          .map((entry) => entry.liveWhy),
      ).toEqual([
        null,
        null,
        null,
        null,
        null,
        null,
        'grows in width, filled or outlined',
        'no wrap, grows',
        null,
        null,
        null,
      ]);
      const typed = slide.elements.filter((element) =>
        ['nw-center', 'nw-grows', 'nw-rect', 'nw-polygon'].includes(element.name),
      );
      document.apply(
        typed.map((element) => ({
          type: 'setRichText' as const,
          elementId: element.id,
          paragraphs: [{ align: 'right' as const, runs: [run('Getippt, breiter als die Box')] }],
        })),
      );
      const again = (await roundtrip(document)).slides().at(-1)!.elements;
      expect(
        typed.map((element) => {
          const live = again.find((other) => other.id === element.id)!.live!;
          return [live.noWrap, live.paragraphs[0]!.runs[0]!.text];
        }),
      ).toEqual(typed.map((element) => [element.live!.noWrap, 'Getippt, breiter als die Box']));
      expect(again.find((element) => element.name === 'nw-polygon')!.paint?.outline).toBe('path');
      // Not typable, drawn by the browser from the file (`paint.text`, R9): its text as read.
      expect(slide.elements[6]!.paint?.text?.paragraphs[0]!.runs[0]!.text).toBe(
        'Eine Zeile, breiter als die Box',
      );
    }
    // Text the editor cannot set painted as near as the browser comes to Impress: raised and
    // smaller, small capitals, struck twice, outlined, embossed, stretched; ruby over its base;
    // Wingdings as the characters it shows; lines further apart; numbers counted anew; a
    // picture as bullet; a paragraph numbered on its own; stretched to its box. The census names the reason, drawn by the browser.
    document.addStyles(
      [
        ['pt-sup', 'style:text-position="super 58%"'],
        ['pt-caps', 'fo:font-variant="small-caps"'],
        ['pt-twice', 'style:text-line-through-style="solid" style:text-line-through-type="double"'],
        ['pt-out', 'style:text-outline="true" style:font-relief="embossed" style:text-scale="50%"'],
        ['pt-wing', 'style:font-name="Wingdings" fo:font-family="Wingdings"'],
      ]
        .map(
          ([name, props]) =>
            `<style:style style:name="${name}" style:family="text"><style:text-properties ${props}/></style:style>`,
        )
        .join('') +
        '<style:style style:name="pt-lead" style:family="paragraph"><style:paragraph-properties style:line-spacing="0.5cm"/></style:style>' +
        '<style:style style:name="pt-fit" style:family="graphic"><style:graphic-properties draw:fit-to-size="true"/></style:style>' +
        '<text:list-style style:name="pt-num"><text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."/></text:list-style>' +
        '<text:list-style style:name="pt-pic"><text:list-level-style-image text:level="1" xlink:href="Pictures/1000000000000140000000B4BC9E3B02.png"/></text:list-style>',
    );
    const span = (style: string, text: string) =>
      `<text:span text:style-name="${style}">${text}</text:span>`;
    const box = (name: string, inner: string, style = '') =>
      `<draw:frame draw:name="${name}" ${style} svg:x="1cm" svg:y="1cm" svg:width="8cm" svg:height="3cm"><draw:text-box>${inner}</draw:text-box></draw:frame>`;
    document.insertSlide(
      document.slides().length,
      `<draw:page draw:name="painted" draw:master-page-name="Title_20_and_20_Content">${[
        box(
          'pt-letters',
          `<text:p text:style-name="pt-lead">E=mc${span('pt-sup', '2')} ${span('pt-caps', 'Caps')} ${span('pt-twice', 'zwei')} ${span('pt-out', 'hohl')}<text:ruby><text:ruby-base>漢字</text:ruby-base><text:ruby-text>かんじ</text:ruby-text></text:ruby>${span('pt-wing', '\u00d8\uf0fc')}</text:p>`,
        ),
        box(
          'pt-lists',
          '<text:list text:style-name="pt-num"><text:list-item><text:p>eins</text:p></text:list-item><text:list-item text:start-value="5"><text:p>fünf</text:p></text:list-item><text:list-item><text:p>sechs</text:p></text:list-item></text:list><text:list text:style-name="pt-pic"><text:list-item><text:p>Bild</text:p></text:list-item></text:list><text:numbered-paragraph text:level="2"><text:p>für sich</text:p></text:numbered-paragraph>',
        ),
        box('pt-fit', '<text:p>gestreckt</text:p>', 'draw:style-name="pt-fit"'),
      ].join('')}</draw:page>`,
    );
    const painted = document.slides().at(-1)!;
    expect(painted.elements.map((element) => element.live)).toEqual([null, null, null]);
    const [letters, lists, fitted] = painted.elements.map((element) => element.paint!.text!);
    const runs = letters!.paragraphs[0]!.runs;
    const runOf = (text: string) => runs.find((one) => one.text === text);
    expect(letters!.paragraphs[0]!.leading).toBeCloseTo(14.17, 1);
    expect(runOf('2')?.position).toEqual({ shift: 0.33, scale: 0.58 });
    expect([runOf('Caps')?.smallCaps, runOf('zwei')?.strikeKind]).toEqual([true, 'double']);
    expect(runOf('hohl')).toMatchObject({ outline: true, relief: 'embossed', scale: 0.5 });
    expect(runOf('漢字')?.ruby).toBe('かんじ');
    expect(runOf('➢✓')).toBeDefined();
    expect(lists!.paragraphs.map((paragraph) => paragraph.bullet?.restart)).toEqual([
      undefined,
      5,
      undefined,
      undefined,
      undefined,
    ]);
    // A paragraph numbered on its own: at its level, in the shape's list style.
    expect(lists!.paragraphs[4]).toMatchObject({
      marginLeft: expect.closeTo(34.02, 1),
      bullet: { char: '●', at: expect.closeTo(17.01, 1) },
    });
    expect(lists!.paragraphs[3]!.bullet?.picture).toBe(
      'Pictures/1000000000000140000000B4BC9E3B02.png',
    );
    expect(fitted).toMatchObject({ stretch: true });
    const why = document
      .census()
      .filter((entry) => entry.page === `Folie ${painted.index + 1}`)
      .map((entry) => [entry.drawnBy, entry.liveWhy]);
    expect(why).toEqual([
      ['browser', 'leading'],
      ['browser', 'numbering restart'],
      ['browser', 'fit to size'],
    ]);
    // A master's decoration alike: painted on the slides that show it, drawn by the browser.
    const zip = await JSZip.loadAsync(await document.toBytes());
    const masterXml = await zip.file('styles.xml')!.async('string');
    const masterAt =
      masterXml.indexOf('>', masterXml.indexOf('style:name="Title_20_and_20_Content"')) + 1;
    zip.file(
      'styles.xml',
      masterXml.slice(0, masterAt) +
        box(
          'pt-master',
          '<text:p>Rand<text:ruby><text:ruby-base>漢</text:ruby-base><text:ruby-text>かん</text:ruby-text></text:ruby></text:p>',
        ) +
        masterXml.slice(masterAt),
    );
    const mastered = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
    const part = mastered
      .slides()
      .flatMap((one) => one.masterElements ?? [])
      .find((one) => one.name === 'pt-master');
    expect([part?.live, part?.paint?.text?.paragraphs[0]!.runs[1]?.ruby]).toEqual([null, 'かん']);
    expect(
      mastered
        .census()
        .filter((entry) => entry.master && entry.liveWhy === 'inline text:ruby')
        .map((entry) => entry.drawnBy),
    ).toEqual(Array(6).fill('browser'));
    // Table lines Impress draws as two (a groove's outer half darker) or as dashes and dots.
    document.addStyles(
      ['3pt groove #0000ff', '1.5pt dash-dot #ff0000', '3pt double-thin #008000']
        .map(
          (border, i) =>
            `<style:style style:name="pt-cell${i}" style:family="table-cell"><style:paragraph-properties fo:border="${border}"/></style:style>`,
        )
        .join(''),
    );
    const lined = document.insertSlide(
      document.slides().length,
      `<draw:page draw:name="lines" draw:master-page-name="Title_20_and_20_Content"><draw:frame svg:x="1cm" svg:y="1cm" svg:width="9cm" svg:height="2cm"><table:table><table:table-column table:number-columns-repeated="3"/><table:table-row>${[0, 1, 2].map((i) => `<table:table-cell table:style-name="pt-cell${i}"><text:p>${i}</text:p></table:table-cell>`).join('')}</table:table-row></table:table></draw:frame></draw:page>`,
    );
    const [groove, dashDot, thin] = document
      .slides()
      .find((one) => one.pageId === lined)!
      .elements[0]!.paint!.table!.rows[0]!.cells.map((cell) => cell.border.top);
    expect(groove).toMatchObject({
      shade: 'outer',
      double: [expect.any(Number), 0, expect.any(Number)],
    });
    expect(dashDot?.dash).toBe('dashDot');
    expect(thin?.double?.[1]).toBeGreaterThan(5 * thin!.double![0]);
  });
});

describe('writing live elements', () => {
  it('writes formatted text that reads back the same, keeping bullets and sharing equal styles', async () => {
    const document = await open();
    const title = byName(document, 1, 'Title 1');
    const paragraphs: RichParagraph[] = [
      {
        align: 'center',
        runs: [run('Agenda '), run('neu', { bold: true, color: '#c2410c', font: 'Arial' })],
      },
      { align: 'right', runs: [run('zweite Zeile\nmit Umbruch', { italic: true, size: 30 })] },
      { align: 'left', runs: [run('gesperrt', { caps: 'uppercase', letterSpacing: 2 })] },
      // See-through letters; the next run does not take the paragraph's (the first run's) opacity.
      { align: 'left', runs: [run('halb', { opacity: 0.5 }), run(' voll')] },
    ];
    document.apply([{ type: 'setRichText', elementId: title.id, paragraphs }]);
    const again = await roundtrip(document);
    const live = byName(again, 1, 'Title 1').live!;
    expect(live.paragraphs.map((paragraph) => paragraph.align)).toEqual([
      'center',
      'right',
      'left',
      'left',
    ]);
    expect(live.paragraphs.map((paragraph) => paragraph.runs)).toEqual(
      paragraphs.map((paragraph) => paragraph.runs),
    );
    // The paragraph keeps its spacing; its own text style is the first run's.
    expect(live.paragraphs[0]?.lineSpacing).toEqual({ type: 'proportional', value: 0.9 });
    expect(live.paragraphs[1]?.mark).toEqual(style({ italic: true, size: 30 }));
    expect(byName(again, 1, 'Title 1').paragraphs).toEqual([
      'Agenda neu',
      'zweite Zeile\nmit Umbruch',
      'gesperrt',
      'halb voll',
    ]);
    // Keeps bullets and list items when the text gets more paragraphs.
    {
      const document = await open();
      const content = byName(document, 1, 'Content 2');
      document.apply([
        {
          type: 'setRichText',
          elementId: content.id,
          paragraphs: ['Eins', 'Zwei', 'Drei', 'Vier', 'Fünf'].map((text) => ({
            align: 'left' as const,
            runs: [run(text, { size: 28 })],
          })),
        },
      ]);
      const live = byName(await roundtrip(document), 1, 'Content 2').live!;
      expect(live.paragraphs).toHaveLength(5);
      expect(live.paragraphs.every((paragraph) => paragraph.bullet?.char === '•')).toBe(true);
    }
    // Puts paragraphs in lists – the shape's own bullets, else lists of its own – and out again,
    // numbers counting per level, with strike, Impress's letter shadow and line spacing.
    {
      const document = await open();
      const content = byName(document, 1, 'Content 2');
      const line = (text: string, list: RichParagraph['list'], over = {}): RichParagraph => ({
        align: 'left',
        runs: [run(text, over)],
        list,
        lineSpacing: { type: 'proportional', value: 1.5 },
      });
      document.apply([
        {
          type: 'setRichText',
          elementId: content.id,
          paragraphs: [
            line('Punkt', { kind: 'bullet', level: 1 }),
            line('ohne', null),
            line('eins', { kind: 'number', level: 1 }),
            line('zwei', { kind: 'number', level: 1 }, { strike: true }),
            line('zwei a', { kind: 'number', level: 2 }, { shadow: true }),
            line('drei', { kind: 'number', level: 1 }),
          ],
        },
      ]);
      const live = byName(await roundtrip(document), 1, 'Content 2').live!;
      expect(listLabels(live.paragraphs)).toEqual(['•', null, '1.', '2.', '1.', '3.']);
      expect(live.paragraphs[0]?.bullet).toMatchObject({ font: 'Arial', width: 18 });
      expect(live.paragraphs[4]?.bullet).toMatchObject({ at: 27, width: 27, size: 20 });
      expect(live.paragraphs[3]?.runs[0]).toMatchObject({ text: 'zwei', strike: true });
      expect([live.paragraphs[3]?.runs[0]?.shadow, live.paragraphs[4]?.runs[0]?.shadow]).toEqual([
        undefined,
        true,
      ]);
      expect(live.paragraphs.every((p) => p.lineSpacing.value === 1.5)).toBe(true);

      // A bullet or numbering picked: that level drawn with it where the list sits – a shape in
      // Inter, as large as the text –, the others as they were; written again as read, nothing
      // changes; the bullet it had comes back (⌘Z).
      const again = await roundtrip(document);
      const read = (doc: typeof again) =>
        byName(doc, 1, 'Content 2').live!.paragraphs.map((paragraph) => ({
          align: paragraph.align,
          runs: paragraph.runs,
          list: listOf(paragraph),
        }));
      const was = read(again);
      expect(was.map((p) => p.list)).toEqual([
        { kind: 'bullet', level: 1, char: '•' },
        null,
        { kind: 'number', level: 1, number: '1' },
        { kind: 'number', level: 1, number: '1' },
        { kind: 'number', level: 2, number: '1' },
        { kind: 'number', level: 1, number: '1' },
      ]);
      const picked = was.map((p, i) =>
        i === 0
          ? { ...p, list: { kind: 'bullet' as const, level: 1, char: '✓' } }
          : i === 4
            ? { ...p, list: { kind: 'number' as const, level: 2, number: 'a' as const } }
            : p,
      );
      again.apply([{ type: 'setRichText', elementId: content.id, paragraphs: picked }]);
      const signed = await roundtrip(again);
      const shown = byName(signed, 1, 'Content 2').live!.paragraphs;
      expect(listLabels(shown)).toEqual(['✓', null, '1.', '2.', 'a.', '3.']);
      expect(shown[0]?.bullet).toMatchObject({ font: 'Inter', size: 20, width: 18 });
      expect(shown[4]?.bullet).toMatchObject({ at: 27, width: 27 });
      const same = read(signed);
      signed.apply([{ type: 'setRichText', elementId: content.id, paragraphs: same }]);
      expect(read(await roundtrip(signed))).toEqual(same);
      signed.apply([{ type: 'setRichText', elementId: content.id, paragraphs: was }]);
      const back = byName(await roundtrip(signed), 1, 'Content 2').live!.paragraphs;
      expect(listLabels(back)).toEqual(['•', null, '1.', '2.', '1.', '3.']);
      expect(back[0]?.bullet).toMatchObject({ font: 'Arial', width: 18 });
    }
    // Shares equal styles instead of writing them again.
    {
      const document = await open();
      const title = byName(document, 1, 'Title 1');
      const write = () =>
        document.apply([
          {
            type: 'setRichText',
            elementId: title.id,
            paragraphs: [{ align: 'left', runs: [run('A', { bold: true }), run('B')] }],
          },
        ]);
      write();
      const once = (await document.toBytes()).byteLength;
      write();
      write();
      expect((await document.toBytes()).byteLength).toBe(once);
    }
  });

  it('sets fill, border and alignment in a style of its own, adds boxes with the editor’s ids and refuses what is not live', async () => {
    const document = await open();
    const hint = byName(document, 2, 'Hinweis');
    document.apply([
      {
        type: 'setShapeStyle',
        elementId: hint.id,
        fill: '#ABCDEF',
        stroke: { color: '#000000', width: 2 },
        verticalAlign: 'top',
      },
    ]);
    const live = byName(await roundtrip(document), 2, 'Hinweis').live!;
    expect(live.fill).toBe('#abcdef');
    expect(live.stroke?.color).toBe('#000000');
    expect(live.stroke?.width).toBe(2);
    expect(live.verticalAlign).toBe('top');
    // Written in points: 1 pt reads back as 1, not 0.99 (0.035 cm).
    document.apply([
      { type: 'setShapeStyle', elementId: hint.id, stroke: { color: '#000000', width: 1 } },
    ]);
    expect(byName(await roundtrip(document), 2, 'Hinweis').live!.stroke?.width).toBe(1);
    // Impress draws the fill its paragraph style carries (PowerPoint imports): that one too.
    expect(await textStyleFills(await document.toBytes(), 'Hinweis')).toEqual([
      { fill: 'solid', color: '#abcdef' },
    ]);
    document.apply([{ type: 'setShapeStyle', elementId: hint.id, fill: null, stroke: null }]);
    expect(byName(document, 2, 'Hinweis').live).toMatchObject({ fill: null, stroke: null });
    // Adds text boxes and boxes with the editor’s ids.
    {
      const document = await open();
      document.apply([
        {
          type: 'addElement',
          pageId: document.pageIds()[0]!,
          elementId: 'sltest-box',
          kind: 'rect',
          box: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 },
          fill: '#ff0000',
          stroke: null,
          paragraphs: [{ align: 'center', runs: [run('Box')] }],
        },
        {
          type: 'addElement',
          pageId: document.pageIds()[0]!,
          elementId: 'sltest-hexagon',
          kind: 'rect',
          shape: 'hexagon',
          box: { x: 0.5, y: 0.1, w: 0.2, h: 0.3 },
          fill: '#ff0000',
          stroke: null,
          paragraphs: [{ align: 'center', runs: [run('Sechseck')] }],
        },
        {
          type: 'addElement',
          pageId: document.pageIds()[0]!,
          elementId: 'sltest-text',
          kind: 'text',
          box: { x: 0.1, y: 0.5, w: 0.3, h: 0.3 },
          fill: null,
          stroke: null,
          paragraphs: [{ align: 'right', runs: [run('Unten rechts')] }],
        },
        // A plain text box sits at the bottom of its box too (the 3 × 3 grid of the text tab).
        { type: 'setShapeStyle', elementId: 'sltest-text', verticalAlign: 'bottom' },
      ]);
      const elements = (await roundtrip(document)).slides()[0]!.elements;
      expect(elements.find((element) => element.id === 'sltest-text')!.live).toMatchObject({
        verticalAlign: 'bottom',
        autoGrow: true,
        fill: null,
        stroke: null,
      });
      const added = elements.find((element) => element.id === 'sltest-box')!;
      expect(added).toMatchObject({ kind: 'shape', name: 'Rechteck 1', paragraphs: ['Box'] });
      expect(added.bbox.x).toBeCloseTo(0.1, 3);
      expect(added.live).toMatchObject({
        fill: '#ff0000',
        verticalAlign: 'middle',
        autoGrow: false,
      });
      // A rectangle lays its text out in its box, a hexagon in its middle – as Impress does.
      expect(added.live!.textArea).toBeUndefined();
      const hexagon = elements.find((element) => element.id === 'sltest-hexagon')!.live!;
      const inset = (5400 * 100) / 234 + 1700;
      expect(hexagon.textArea).toEqual({
        left: expect.closeTo(inset / 21600, 5),
        top: expect.closeTo(inset / 21600, 5),
        right: expect.closeTo(inset / 21600, 5),
        bottom: expect.closeTo(inset / 21600, 5),
      });
      // As Impress writes geometry out: equations; a rounded rectangle wider than high keeps
      // its corners (stretch point), so its sides' insets are smaller.
      const roundRect = textAreaInset(
        {
          type: 'round-rectangle',
          viewBox: '0 0 21600 21600',
          modifiers: '3600',
          textAreas: '?f3 ?f4 ?f5 ?f6',
          stretchX: '10800',
          stretchY: '10800',
          equations: {
            f0: '45',
            f1: '$0 *sin(?f0 *(pi/180))',
            f2: '?f1 *3163/7636',
            f3: 'left+?f2 ',
            f4: 'top+?f2 ',
            f5: 'right-?f2 ',
            f6: 'bottom-?f2 ',
          },
        },
        5.5,
        3.713,
      )!;
      expect(roundRect.top).toBeCloseTo(0.04882, 4);
      expect(roundRect.left).toBeCloseTo(0.04882 / (5.5 / 3.713), 4);
      // From PowerPoint: in the box's own 1/100 mm.
      const ooxml = textAreaInset(
        {
          type: 'ooxml-hexagon',
          viewBox: '0 0 0 0',
          textAreas: '?f1 ?f2 ?f3 ?f4',
          equations: {
            f0: 'min(logwidth,logheight)/6',
            f1: '?f0',
            f2: '?f0',
            f3: 'logwidth-?f0',
            f4: 'logheight-?f0',
          },
        },
        6,
        3,
      )!;
      expect(ooxml).toMatchObject({
        left: expect.closeTo(1 / 12, 5),
        top: expect.closeTo(1 / 6, 5),
      });
      // Unreadable: the whole box, as before.
      expect(
        textAreaInset({ textAreas: '?f0 0 21600 21600', equations: { f0: 'gamma(2)' } }, 1, 1),
      ).toBeNull();
      expect(() =>
        document.apply([
          {
            type: 'addElement',
            pageId: document.pageIds()[0]!,
            elementId: 'sltest-box',
            kind: 'text',
            box: { x: 0, y: 0, w: 0.1, h: 0.1 },
            fill: null,
            stroke: null,
            paragraphs: [],
          },
        ]),
      ).toThrow(OdpError);
    }
    // Lines: across the frame as drawn, an arrow head Impress's own; moved, flattened,
    // turned and copied by their ends; restyled, the heads sized with the line.
    {
      const document = await open();
      const pageId = document.pageIds()[0]!;
      document.apply([
        {
          type: 'addElement',
          pageId,
          elementId: 'sltest-arrow',
          kind: 'line',
          box: { x: 0.1, y: 0.2, w: 0.4, h: 0.3 },
          flip: { x: true, y: false },
          heads: 'end',
          fill: null,
          stroke: { color: '#112233', width: 3, dash: 'dash' },
          paragraphs: [],
        },
      ]);
      const bytes = await document.toBytes();
      const archive = await OdpArchive.open(bytes);
      expect(await archive.readText('styles.xml')).toContain(
        '<draw:marker draw:name="Arrow" svg:viewBox="0 0 20 30" svg:d="M10 0l-10 30h20z"/>',
      );
      // Three times as wide as the line (9 pt), as PowerPoint's medium head.
      expect(await archive.readText('content.xml')).toMatch(
        /draw:marker-end="Arrow" draw:marker-end-width="0.318cm" draw:marker-end-center="false"/,
      );
      const arrow = (await OdpDocument.open(bytes))
        .slides()[0]!
        .elements.find((element) => element.id === 'sltest-arrow')!;
      expect(arrow).toMatchObject({
        kind: 'line',
        name: 'Pfeil 1',
        movable: true,
        live: null,
        flip: { x: true, y: false },
        line: { heads: 'end' },
        look: { fill: null, fills: [], stroke: { color: '#112233', width: 3, dash: 'dash' } },
        paint: { outline: 'line' },
      });
      expect(arrow.bbox.w).toBeCloseTo(0.4, 3);
      // Laid flat (a level line) and turned upright by its centre: its ends follow.
      document.apply([
        {
          type: 'setBox',
          elementId: 'sltest-arrow',
          box: { x: 0.2, y: 0.5, w: 0.3, h: 0 },
          flip: { x: false, y: false },
        },
      ]);
      const flat = document.slides()[0]!.elements.find((item) => item.id === 'sltest-arrow')!;
      expect(flat.bbox).toMatchObject({ x: expect.closeTo(0.2, 3), h: 0 });
      expect(flat.flip).toEqual({ x: false, y: false });
      document.apply([
        { type: 'setBox', elementId: 'sltest-arrow', box: flat.bbox, rotation: 90 },
        { type: 'setShapeStyle', elementId: 'sltest-arrow', heads: 'both' },
        {
          type: 'copyElement',
          elementId: 'sltest-arrow',
          pageId,
          newElementId: 'sltest-arrow-copy',
          box: { x: 0.6, y: 0.1, w: 0, h: 0.3 },
        },
      ]);
      const upright = document.slides()[0]!.elements.find((item) => item.id === 'sltest-arrow')!;
      expect(upright.bbox.w).toBeCloseTo(0, 3);
      expect(upright.bbox.x + upright.bbox.w / 2).toBeCloseTo(0.35, 3);
      // Turned clockwise: its start, on the left, comes on top.
      expect(upright.flip).toEqual({ x: false, y: false });
      expect(upright.rotation).toBe(0);
      expect(upright.line).toEqual({ heads: 'both' });
      const copy = document.slides()[0]!.elements.find((item) => item.id === 'sltest-arrow-copy')!;
      expect(copy).toMatchObject({
        kind: 'line',
        line: { heads: 'both' },
        paint: { outline: 'line' },
      });
      expect(copy.bbox.x).toBeCloseTo(0.6, 3);
      // Thinner: its heads with it, still drawn by the browser.
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: 'sltest-arrow',
          stroke: { color: '#ff0000', width: 1 },
        },
      ]);
      expect(
        await (await OdpArchive.open(await document.toBytes())).readText('content.xml'),
      ).toMatch(/draw:marker-start-width="0.21cm"/);
      expect(
        document.slides()[0]!.elements.find((item) => item.id === 'sltest-arrow')!.paint,
      ).toEqual({ outline: 'line', radius: 0 });
      // Heads are a line's only.
      expect(() =>
        document.apply([
          { type: 'setShapeStyle', elementId: byName(document, 2, 'Hinweis').id, heads: 'end' },
        ]),
      ).toThrow(OdpError);
    }
    // Refuses formatted text on what is not live.
    {
      const document = await open();
      const table = byName(document, 2, 'Tabelle Umsatz');
      expect(() =>
        document.apply([
          {
            type: 'setRichText',
            elementId: table.id,
            paragraphs: [{ align: 'left', runs: [run('x')] }],
          },
        ]),
      ).toThrow(OdpError);
    }
  });
});

describe('the picture typed over', () => {
  it('draws the picture typed over without the text, the same while only the text changes – refusing what cannot be typed in', async () => {
    const document = await open();
    const hint = byName(document, 2, 'Hinweis');
    const blank = document.blankText(hint.id);
    expect(blank?.pageIndex).toBe(2);
    const after = (await roundtrip(document)).slides()[2]?.elements;
    expect(after?.map((element) => element.name)).toEqual(['Title 1', 'Tabelle Umsatz', 'Hinweis']);
    const left = after?.find((element) => element.name === 'Hinweis');
    expect(left?.paragraphs?.join('')).toBe('');
    expect(left?.live).toMatchObject({ fill: '#f1f5f9', autoGrow: false });

    // Draws the same picture while only the text changes.
    const fingerprint = async (change: (document: OdpDocument) => void) => {
      const document = await open();
      change(document);
      return document.blankText(byName(document, 2, 'Title 1').id)?.fingerprint;
    };
    const before = await fingerprint(() => {});
    const typed = await fingerprint((document) =>
      document.apply([
        {
          type: 'setRichText',
          elementId: byName(document, 2, 'Title 1').id,
          paragraphs: [{ align: 'left', runs: [run('Neu')] }],
        },
      ]),
    );
    const moved = await fingerprint((document) => {
      const table = byName(document, 2, 'Tabelle Umsatz');
      document.apply([{ type: 'setBox', elementId: table.id, box: { ...table.bbox, x: 0.01 } }]);
    });
    expect(typed).toBe(before);
    expect(moved).not.toBe(before);
    // Refuses what cannot be typed in.
    {
      const document = await open();
      expect(document.blankText(byName(document, 2, 'Tabelle Umsatz').id)).toBeNull();
    }
    // A text of automatic colour drawn alone takes it as over the slide (`settleAutoColor`):
    // white over a dark ground, else black (Impress's `Color::IsDark`).
    expect(['#729fcf', '#1f2937', '#f1c02d', '#000080'].map(darkColor)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    // Typed live the same over its own area: white on a dark one.
    {
      const document = await open();
      document.addStyles(
        '<style:style style:name="dark-auto" style:family="graphic"><style:graphic-properties draw:fill="solid" draw:fill-color="#1f2937"/><style:text-properties style:use-window-font-color="true"/></style:style>',
      );
      document.insertSlide(
        0,
        '<draw:page draw:name="auto" draw:master-page-name="Title_20_and_20_Content"><draw:custom-shape draw:name="Dunkel" draw:style-name="dark-auto" svg:width="6cm" svg:height="2cm" svg:x="1cm" svg:y="1cm"><text:p>Weiß</text:p><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 Z N"/></draw:custom-shape></draw:page>',
      );
      expect(byName(document, 0, 'Dunkel').live?.paragraphs[0]?.runs[0]?.color).toBe('#ffffff');
    }
  });
});

describe('the file prepared for drawing some pages (toDrawingBytes)', () => {
  it('keeps every page but empties those not drawn, and drops what nothing shows', async () => {
    const document = await open();
    const before = document.slides();
    const pictures = (bytes: Uint8Array) =>
      OdpArchive.open(bytes).then((archive) =>
        archive.paths().filter((path) => path.startsWith('Pictures/')),
      );
    const allPictures = await pictures(await document.toBytes());
    const copy = await OdpDocument.open(await document.toDrawingBytes([1], () => null));
    const after = copy.slides();
    expect(after).toHaveLength(before.length);
    expect(after[1]!.elements.map((element) => element.name)).toEqual(
      before[1]!.elements.map((element) => element.name),
    );
    for (const [index, slide] of after.entries()) {
      if (index !== 1) expect(slide.elements).toEqual([]);
    }
    expect((await pictures(await copy.toBytes())).length).toBeLessThan(allPictures.length);
  });
});

describe('fonts for the render pool', () => {
  it('names each font by its substitute, in declarations and styles', async () => {
    const document = await open();
    const replaced = document.replaceFonts((family) =>
      family === 'Calibri Light' ? 'Carlito' : null,
    );
    expect(replaced).toBeGreaterThan(0);
    const reread = await roundtrip(document);
    expect(byName(reread, 0, 'Title 1').live!.paragraphs[0]!.runs[0]!.font).toBe('Carlito');
    // Fonts without a substitute stay.
    expect(byName(reread, 1, 'Content 2').live!.paragraphs[0]!.runs[0]!.font).toBe(
      byName(document, 1, 'Content 2').live!.paragraphs[0]!.runs[0]!.font,
    );
  });
});

describe('layers of a slide', () => {
  it('draws the slide without its elements, then each alone on white and black – off the page and tilted ones whole and flat, parts named by what they show', async () => {
    const document = await open();
    const count = document.slides().length;
    const elements = document.slides()[2]!.elements;
    const layers = await (await open()).toLayerBytes(2, () => null);
    expect(layers.elementIds).toEqual(elements.map((element) => element.id));
    expect(layers.pages).toEqual(Array.from({ length: 1 + 2 * elements.length }, (_, i) => 3 + i));
    const copy = await OdpDocument.open(layers.bytes);
    const slides = copy.slides();
    expect(slides).toHaveLength(count + 2 * elements.length);
    expect(slides[2]!.elements).toEqual([]);
    elements.forEach((element, i) => {
      for (const at of [3 + 2 * i, 4 + 2 * i]) {
        expect(slides[at]!.elements.map((item) => item.name)).toEqual([element.name]);
      }
    });
    for (const [index, slide] of slides.entries()) {
      if (index < 2 || index > 2 + 2 * elements.length) expect(slide.elements).toEqual([]);
    }
    // The elements alone sit on an empty master of their own.
    const styles = await (await OdpArchive.open(layers.bytes)).readText('styles.xml');
    expect(styles).toMatch(
      /<style:master-page [^>]*style:name="slLayers"[^>]*\/>|style:name="slLayers"[^>]*><\/style:master-page>/,
    );
    // Each drawn with its middle on the page's: moved – even reaching off the page – it is
    // drawn whole and not again, its picture's box taken back to where it lies.
    {
      const document = await open();
      const title = byName(document, 2, 'Title 1');
      const before = await (await open()).toLayerBytes(2, () => null);
      document.apply([{ type: 'setBox', elementId: title.id, box: { ...title.bbox, x: -0.3 } }]);
      const layers = await document.toLayerBytes(2, () => null);
      const at = layers.elementIds.indexOf(title.id);
      expect(layers.layers).toEqual(before.layers);
      const centred = 0.5 - title.bbox.w / 2;
      expect(layers.placements[at]?.shift.x).toBeCloseTo(centred + 0.3);
      expect(layers.placements[at]?.shift.y).toBeCloseTo(before.placements[at]?.shift.y ?? NaN);
      // On its own pages it lies in the page's middle.
      const copy = await OdpDocument.open(layers.bytes);
      const alone = copy.slides()[3 + 2 * at]!.elements[0]!;
      expect(alone.bbox.x).toBeCloseTo(centred);
      expect(placedBox(alone.bbox, layers.placements[at]!).x).toBeCloseTo(-0.3);
      expect(layers.placements[at]?.scale).toEqual({ x: 1, y: 1 });
      // A group goes there with its parts (it drew where it lay, placed as if moved).
      const grouped = await (await open()).toLayerBytes(3, () => null);
      const group = byName(await open(), 3, 'Meilensteine');
      const g = grouped.elementIds.indexOf(group.id);
      const alongside = (await OdpDocument.open(grouped.bytes)).slides()[4 + 2 * g]!.elements[0]!;
      const back = placedBox(alongside.bbox, grouped.placements[g]!);
      expect(back.x).toBeCloseTo(group.bbox.x);
      expect(back.y).toBeCloseTo(group.bbox.y);
    }
    // One larger than the page (off its top and bottom): drawn smaller to fit, not cut – its box
    // comes back where it lies. One holding text keeps its size (smaller, it would wrap anew).
    {
      const document = await open();
      const picture = byName(document, 3, 'Roadmap Visual');
      const title = byName(document, 3, 'Title 1');
      const box = { x: 0.1, y: -0.05, w: 0.5, h: 1.2 };
      document.apply([
        { type: 'setBox', elementId: picture.id, box },
        { type: 'setBox', elementId: title.id, box },
      ]);
      const layers = await document.toLayerBytes(3, () => null);
      expect(layers.placements[layers.elementIds.indexOf(title.id)]?.scale).toEqual({ x: 1, y: 1 });
      const at = layers.elementIds.indexOf(picture.id);
      const placement = layers.placements[at]!;
      const { scale } = placement;
      expect(scale.x).toBe(1);
      expect(scale.y).toBeCloseTo(1 / 1.2);
      const alone = (await OdpDocument.open(layers.bytes)).slides()[4 + 2 * at]!.elements[0]!;
      expect(alone.bbox.y).toBeCloseTo(0);
      expect(alone.bbox.y + alone.bbox.h).toBeCloseTo(1);
      // Back where it lies (scale · p + shift = drawn).
      const back = placedBox(alone.bbox, placement);
      expect(back.x).toBeCloseTo(box.x);
      expect(back.y).toBeCloseTo(box.y);
      expect(back.h).toBeCloseTo(box.h);
    }
    // Draws a tilted element flat and alone, its picture in no part.
    {
      const document = await open();
      const hint = byName(document, 2, 'Hinweis');
      const png = new Uint8Array(readFileSync(new URL('./fixtures/demo.odp', import.meta.url)));
      document.apply(
        [
          {
            type: 'setTilt',
            elementId: hint.id,
            tilt: { x: 0, y: 30 },
            picture: { imageId: 'tilted', box: hint.bbox },
          },
        ],
        new Map([['tilted', { bytes: png, mediaType: 'image/png', width: 10, height: 10 }]]),
      );
      const layers = await document.toLayerBytes(2, () => null);
      expect(layers.elementIds).toContain(hint.id);
      const content = await (await OdpArchive.open(layers.bytes)).readText('content.xml');
      expect(content).not.toContain('Hinweis (3D)');
      expect(content).not.toContain('draw:display="none"');
    }

    // Names each part by what it shows – the same in another order, another once changed.
    const parts = async (change?: 'move' | 'box' | 'size') => {
      const document = await open();
      const title = byName(document, 2, 'Title 1');
      if (change === 'move') {
        document.apply([{ type: 'moveElement', elementId: title.id, to: 1 }]);
      }
      if (change === 'box') {
        document.apply([
          { type: 'setBox', elementId: title.id, box: { ...title.bbox, x: title.bbox.x + 0.05 } },
        ]);
      }
      if (change === 'size') {
        document.apply([
          { type: 'setBox', elementId: title.id, box: { ...title.bbox, w: title.bbox.w - 0.05 } },
        ]);
      }
      const drawing = await document.toLayerBytes(2, () => null);
      const byId = new Map(drawing.elementIds.map((id, at) => [id, drawing.layers[at]]));
      return { background: drawing.background, byId, title: title.id };
    };
    const before = await parts();
    expect((await parts()).byId).toEqual(before.byId);
    const moved = await parts('move');
    expect(moved.background).toBe(before.background);
    expect(moved.byId).toEqual(before.byId);
    // Moved on the slide: drawn as it was (where it lies is no part of its picture).
    expect((await parts('box')).byId).toEqual(before.byId);
    // Composed (the per-element editor): what the browser draws whole is not drawn – no layer,
    // no pages; a text typed live is left out of its element's picture.
    {
      const document = await open();
      const hint = byName(document, 2, 'Hinweis');
      const title = byName(document, 2, 'Title 1');
      expect(title.paint).toBeDefined();
      // A shadow the browser casts (`shadowPlace`), a soft edge too (`effects.tsx`).
      const shadow = { x: 2, y: 2, blur: 4, color: '#000000', opacity: 0.4 };
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: hint.id,
          effects: { shadow, blur: null, glow: null, backdrop: null },
        },
      ]);
      expect(byName(document, 2, 'Hinweis').paint).toBeDefined();
      document.apply([
        {
          type: 'setShapeStyle',
          elementId: hint.id,
          effects: {
            shadow: null,
            blur: 4,
            glow: null,
            backdrop: null,
          },
        },
      ]);
      expect(byName(document, 2, 'Hinweis').paint).toBeDefined();
      const drawing = await document.toLayerBytes(2, () => null, { compose: true });
      const drawn = drawing.layers.filter((layer) => layer !== null);
      expect(drawing.layers[drawing.elementIds.indexOf(title.id)]).toBeNull();
      // The master's background alone, then each element drawn (its master shows no shape).
      expect(drawing.masterShapes).toBeNull();
      expect(drawing.masterParts).toBe(0);
      expect(drawing.masterGround).toEqual(expect.any(String));
      expect(drawing.pages).toHaveLength(1 + 1 + 2 * drawn.length);
      const content = await (await OdpArchive.open(drawing.bytes)).readText('content.xml');
      expect(content).not.toContain('Planwerte');
      expect(content).toContain('presentation:background-objects-visible="false"');
      // The same for another slide of its master: drawn once.
      const other = await (await open()).toLayerBytes(1, () => null, { compose: true });
      expect(other.masterGround).toBe(drawing.masterGround);
      expect((await (await open()).toLayerBytes(2, () => null)).masterGround).toBeNull();
    }
    const boxed = await parts('size');
    expect(boxed.background).toBe(before.background);
    expect(boxed.byId.get(before.title)).not.toBe(before.byId.get(before.title));
    for (const [id, part] of before.byId) {
      if (id !== before.title) expect(boxed.byId.get(id)).toBe(part);
    }

    // Composed, the master's shapes are parts of their own (`masterElements`) under the slide's
    // elements: one the browser draws without a picture, one it does not draw (a dimension line
    // without its end), alone on a
    // master of its own (white and black), named the same whatever the slide's background and
    // wherever its elements lie; the slide's own page its ground alone.
    const zip = await JSZip.loadAsync(DEMO);
    const masterXml = await zip.file('styles.xml')!.async('string');
    const decoration =
      '<draw:rect svg:x="1cm" svg:y="1cm" svg:width="3cm" svg:height="1cm"/>' +
      '<draw:measure draw:style-name="soft-measure" svg:x1="1cm" svg:y1="3cm" svg:x2="6cm"/>';
    zip.file(
      'styles.xml',
      masterXml
        .replace(
          /(<style:master-page style:name="Title_20_and_20_Content"[^>]*>)/,
          `$1${decoration}`,
        )
        .replace(
          '</office:styles>',
          '<style:style style:name="soft-measure" style:family="graphic"><style:graphic-properties draw:shadow="visible" loext:shadow-blur="0.2cm"/></style:style></office:styles>',
        ),
    );
    const decorated = await zip.generateAsync({ type: 'uint8array' });
    const masterParts = async (change?: 'background' | 'box') => {
      const document = await OdpDocument.open(decorated);
      document.ensureIds();
      const slide = document.slides()[2]!;
      const title = byName(document, 2, 'Title 1');
      if (change === 'background') {
        document.apply([
          {
            type: 'setSlideBackground',
            pageId: slide.pageId!,
            fills: [
              {
                type: 'gradient',
                kind: 'linear',
                angle: 135,
                stops: [
                  { color: '#112233', at: 0 },
                  { color: '#ddeeff', at: 1 },
                ],
                opacity: 1,
                visible: true,
              },
            ],
          },
        ]);
      }
      if (change === 'box') {
        document.apply([
          { type: 'setBox', elementId: title.id, box: { ...title.bbox, x: title.bbox.x + 0.05 } },
        ]);
      }
      return { slide, drawing: await document.toLayerBytes(2, () => null, { compose: true }) };
    };
    const { slide: shown, drawing: plain } = await masterParts();
    expect(shown.masterElements.map((element) => [element.kind, !!element.paint])).toEqual([
      ['shape', true],
      ['other', false],
    ]);
    expect(shown.masterDrawn).toBe(true);
    expect(plain.masterParts).toBe(2);
    expect(plain.elementIds.slice(0, 2)).toEqual(shown.masterElements.map((element) => element.id));
    expect(plain.layers[0]).toBeNull();
    expect(plain.layers[1]).toEqual(expect.any(String));
    // The slide's page, the master's background, the dimension line's two, then the elements'.
    expect(plain.pages.slice(1, 4)).toEqual([4, 5, 6]);
    const drawnStyles = await (await OdpArchive.open(plain.bytes)).readText('styles.xml');
    expect(drawnStyles).toMatch(/<style:master-page style:name="[^"]*Part"[^>]*><draw:measure/);
    const changed = await masterParts('background');
    expect(changed.drawing.layers[1]).toBe(plain.layers[1]);
    expect(changed.drawing.background).not.toBe(plain.background);
    expect((await masterParts('box')).drawing.layers[1]).toBe(plain.layers[1]);
    // Not composed: none.
    expect((await (await open()).toLayerBytes(2, () => null)).masterShapes).toBeNull();
  });
});

describe('looks and an element left out', () => {
  it('offers fill and border for shapes and text frames only and leaves an element out of its slide', async () => {
    const document = await open();
    expect(byName(document, 1, 'Title 1').look).not.toBeNull();
    const table = byName(document, 2, 'Tabelle Umsatz');
    expect(table.look).toBeNull();
    expect(() =>
      document.apply([{ type: 'setShapeStyle', elementId: table.id, fill: '#ffffff' }]),
    ).toThrow(OdpError);

    // Leaves an element out of its slide, and what lies over it.
    {
      const document = await open();
      const title = byName(document, 2, 'Title 1');
      expect(document.blankElement(title.id)).toMatchObject({ pageIndex: 2 });
      expect(document.slides()[2]!.elements).toEqual([]);
      const other = await open();
      other.blankElement(byName(other, 2, 'Hinweis').id);
      expect(other.slides()[2]!.elements.map((element) => element.name)).toEqual([
        'Title 1',
        'Tabelle Umsatz',
      ]);
    }
  });
});

describe('the file prepared for drawing (toDrawingBytes, toLayerBytes)', () => {
  /** The demo deck with a Basic macro that runs when it is opened, and a Python one. */
  const withMacros = async () => {
    const zip = await JSZip.loadAsync(DEMO);
    const content = (await zip.file('content.xml')!.async('string')).replace(
      /(<office:document-content[^>]*>)/,
      '$1<office:scripts><office:event-listeners><script:event-listener script:language="ooo:script" script:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.Module1.Main?language=Basic&amp;location=document" xlink:type="simple"/></office:event-listeners></office:scripts>',
    );
    zip.file('content.xml', content);
    zip.file('Basic/script-lc.xml', '<library:libraries/>');
    zip.file('Basic/Standard/Module1.xml', '<script:module>Sub Main\nEnd Sub</script:module>');
    zip.file('Scripts/python/run.py', 'def main(*args):\n    pass\n');
    const document = await OdpDocument.open(await zip.generateAsync({ type: 'uint8array' }));
    document.ensureIds();
    return document;
  };
  const executable = async (bytes: Uint8Array) => {
    const archive = await OdpArchive.open(bytes);
    const content = await archive.readText('content.xml');
    return {
      files: archive.paths().filter((path) => /^(Basic|Scripts|Configurations2)\//.test(path)),
      events: /event-listener|office:scripts/.test(content),
    };
  };

  it('holds no macro and no event, whatever the deck has', async () => {
    const page = await (await withMacros()).toDrawingBytes([0], () => null);
    expect(await executable(page)).toEqual({ files: [], events: false });
    // Nor a slide taken apart (the composed editor's layers).
    const layers = await (await withMacros()).toLayerBytes(2, () => null, { compose: true });
    expect(await executable(layers.bytes)).toEqual({ files: [], events: false });
  });
});
