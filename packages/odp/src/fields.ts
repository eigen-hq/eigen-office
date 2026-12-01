import { fieldKey, liveFieldSchema, type LiveField } from '@slider/shared';
import type { StyleIndex } from './styles';
import { paragraphText } from './text';
import {
  attr,
  attributeNames,
  childrenOf,
  cloneNode,
  element,
  tagOf,
  textNode,
  textOf,
  type XmlNode,
} from './xml';

/*
 * Text fields in live text (`live.ts`): a slide's number, the date, the author, … – each a
 * run of its own (`LiveField`) the editor types around, written back as the file had it
 * (`fieldNode`). What one shows is what Impress draws for it (probed with a plain Impress,
 * 2026-12-01, slide 2 of 7 named „probe“): the slide's number, the count, the slide's name, the
 * date and time of the day where they are not fixed, nothing for the author's name not fixed
 * (Slider's profile knows no user), the title, a sheet's name and a user field; what the file holds
 * for the rest (fixed dates, a fixed author, the file's name – Impress drew the server's
 * own path there). Writer's fields Impress does not know (subject, chapter, sender, variables,
 * sequences, references to bookmarks and notes) made that Impress fail on the whole deck: what the
 * file holds, as the program that wrote it showed it.
 */

/**
 * The elements read as fields: ODF's text fields and a page break where the text flows. A link
 * (`text:a`) is none: its text is typed (`LiveRun.link`).
 */
const FIELD_TAGS = new Set([
  'text:page-number',
  'text:page-continuation',
  'text:page-count',
  'text:page-name',
  'text:page-variable-get',
  'text:page-variable-set',
  'text:date',
  'text:time',
  'text:author-name',
  'text:author-initials',
  'text:title',
  'text:subject',
  'text:description',
  'text:keywords',
  'text:file-name',
  'text:template-name',
  'text:sheet-name',
  'text:chapter',
  'text:sender-firstname',
  'text:sender-lastname',
  'text:sender-initials',
  'text:sender-title',
  'text:sender-position',
  'text:sender-email',
  'text:sender-phone-private',
  'text:sender-fax',
  'text:sender-company',
  'text:sender-phone-work',
  'text:sender-street',
  'text:sender-city',
  'text:sender-postal-code',
  'text:sender-country',
  'text:sender-state-or-province',
  'text:user-defined',
  'text:user-field-get',
  'text:user-field-input',
  'text:variable-get',
  'text:variable-set',
  'text:variable-input',
  'text:sequence',
  'text:expression',
  'text:text-input',
  'text:placeholder',
  'text:drop-down',
  'text:conditional-text',
  'text:bookmark-ref',
  'text:reference-ref',
  'text:sequence-ref',
  'text:note-ref',
  'text:initial-creator',
  'text:creation-date',
  'text:creation-time',
  'text:creator',
  'text:modification-date',
  'text:modification-time',
  'text:print-date',
  'text:print-time',
  'text:printed-by',
  'text:editing-cycles',
  'text:editing-duration',
  'text:character-count',
  'text:word-count',
  'text:paragraph-count',
  'text:table-count',
  'text:image-count',
  'text:object-count',
  'text:database-display',
  'text:database-name',
  'text:measure',
  'text:soft-page-break',
  'presentation:header',
  'presentation:footer',
  'presentation:date-time',
]);

/** What a slide's fields are filled with: the slide and its master's header, footer and date. */
export interface FieldPage {
  /** The slide's number (1 first) and how many there are. */
  number: number;
  count: number;
  /** The slide's name (`draw:name`). */
  name: string;
  /** Its header, footer or date declaration (`presentation:use-…-name`), `undefined`: none. */
  decl: (kind: 'header' | 'footer' | 'date-time') => FieldDecl | undefined;
  /** When it is read: the date and time of the day. */
  now: Date;
  /** The language dates are written in without one of their own (the file's default). */
  lang: string;
}

/** A header, footer or date declaration: its text, or – `current` – the date of the day. */
export interface FieldDecl {
  text: string;
  current: boolean;
  /**
   * How the date of the day is written (`style:data-style-name`, content.xml's automatic
   * styles – resolved there, as a master's shape reads its own styles from styles.xml).
   */
  format?: XmlNode;
}

/** What a field shows, `null` where it is no field (another inline element). */
export function fieldOf(
  index: StyleIndex,
  node: XmlNode,
  page: FieldPage | undefined,
): LiveField | null {
  const tag = tagOf(node);
  if (!tag || !FIELD_TAGS.has(tag)) return null;
  const content = paragraphText(node);
  const field = {
    tag,
    attributes: attributesOf(node),
    content,
    shown: shownBy(index, node, tag, content, page),
  };
  // One the editor could not write back as it is (an attribute of another namespace, too long).
  return liveFieldSchema.safeParse(field).success ? field : null;
}

const attributesOf = (node: XmlNode): Record<string, string> =>
  Object.fromEntries(attributeNames(node).map((name) => [name, attr(node, name) ?? '']));

function shownBy(
  index: StyleIndex,
  node: XmlNode,
  tag: string,
  content: string,
  page: FieldPage | undefined,
): string {
  const fixed = attr(node, 'text:fixed') === 'true';
  switch (tag) {
    case 'text:page-number':
      return page ? String(page.number) : content;
    case 'text:page-count':
      return page ? String(page.count) : content;
    case 'text:page-name':
      return page ? page.name : content;
    case 'text:date':
    case 'text:time':
      if (fixed || !page) return content;
      return (
        formatWhen(
          page.now,
          index.dataStyle(attr(node, 'style:data-style-name')),
          tag === 'text:date' ? 'date' : 'time',
          page.lang,
        ) ?? content
      );
    case 'presentation:header':
    case 'presentation:footer':
    case 'presentation:date-time': {
      if (!page) return content;
      const decl = page.decl(tag.slice('presentation:'.length) as 'header');
      if (!decl?.current) return decl?.text ?? '';
      return formatWhen(page.now, decl.format, 'date', page.lang) ?? '';
    }
    case 'text:author-name':
    case 'text:author-initials':
      return attr(node, 'text:fixed') === 'false' ? '' : content;
    case 'text:title':
    case 'text:sheet-name':
    case 'text:user-defined':
    case 'text:soft-page-break':
      return '';
    default:
      return content;
  }
}

/** The language a deck's texts are in without one of their own (its default style's), else German. */
export function documentLanguage(index: StyleIndex): string {
  for (const family of ['graphic', 'paragraph']) {
    const style = index.defaultStyle(family);
    const props = style ? index.propertiesOf(style, 'text') : {};
    const language = props['fo:language'];
    if (language && language !== 'zxx' && language !== 'none') {
      const country = props['fo:country'];
      return country && country !== 'none' ? `${language}-${country}` : language;
    }
  }
  return 'de-DE';
}

/** The language a data style names (`number:language`, `number:country`), else `fallback`. */
function localeOf(style: XmlNode | undefined, fallback: string): string {
  const language = style && attr(style, 'number:language');
  if (!language) return fallback;
  const country = attr(style, 'number:country');
  return country ? `${language}-${country}` : language;
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A date or time as its data style writes it (`number:date-style`, `number:time-style`) – without
 * one as Impress's default does: the language's short date, the time with seconds. `null`
 * where the style holds what is not read here.
 */
export function formatWhen(
  now: Date,
  given: XmlNode | undefined,
  kind: 'date' | 'time',
  lang: string,
): string | null {
  const style = impressFormat(given, kind);
  let locale = localeOf(style, lang);
  try {
    new Intl.DateTimeFormat(locale);
  } catch {
    locale = 'en-US';
  }
  const named = (options: Intl.DateTimeFormatOptions, type: Intl.DateTimeFormatPartTypes) =>
    new Intl.DateTimeFormat(locale, options).formatToParts(now).find((part) => part.type === type)
      ?.value ?? '';
  if (!style) {
    return kind === 'date'
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'short' }).format(now)
      : new Intl.DateTimeFormat(locale, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(now);
  }
  const children = childrenOf(style).filter((child) => tagOf(child));
  const twelve = children.some((child) => tagOf(child) === 'number:am-pm');
  let out = '';
  for (const child of children) {
    const long = attr(child, 'number:style') === 'long';
    switch (tagOf(child)) {
      case 'number:text':
        out += childrenOf(child)
          .map((part) => textOf(part) ?? '')
          .join('');
        break;
      case 'number:day':
        out += long ? pad(now.getDate()) : String(now.getDate());
        break;
      case 'number:month':
        out +=
          attr(child, 'number:textual') === 'true'
            ? named({ month: long ? 'long' : 'short' }, 'month')
            : long
              ? pad(now.getMonth() + 1)
              : String(now.getMonth() + 1);
        break;
      case 'number:year':
        out += long ? String(now.getFullYear()) : pad(now.getFullYear() % 100);
        break;
      case 'number:day-of-week':
        out += named({ weekday: long ? 'long' : 'short' }, 'weekday');
        break;
      case 'number:hours': {
        const hours = twelve ? now.getHours() % 12 || 12 : now.getHours();
        out += long ? pad(hours) : String(hours);
        break;
      }
      case 'number:minutes':
        out += long ? pad(now.getMinutes()) : String(now.getMinutes());
        break;
      case 'number:seconds':
        out += long ? pad(now.getSeconds()) : String(now.getSeconds());
        break;
      case 'number:am-pm':
        out += named({ hour: 'numeric', hour12: true }, 'dayPeriod');
        break;
      default:
        return null;
    }
  }
  return out;
}

/**
 * The date and time formats Impress knows (xmloff `XMLNumberStyles.cxx`: its fixed data styles,
 * by their parts in turn, texts as written): a data style of any other parts it reads as none –
 * the language's short date, its time – and so its „standard“ ones (`auto`: written in automatic
 * order, `number:automatic-order`).
 */
const IMPRESS_FORMATS: Record<'date' | 'time', { auto: boolean; parts: string[] }[]> = {
  date: [
    { auto: true, parts: ['day-long', '.', 'month-long', '.', 'year-long'] },
    { auto: true, parts: ['dow-long', ', ', 'day', '. ', 'month-long-text', ' ', 'year-long'] },
    { auto: false, parts: ['day-long', '.', 'month-long', '.', 'year'] },
    { auto: false, parts: ['day-long', '.', 'month-long', '.', 'year-long'] },
    { auto: false, parts: ['day', '. ', 'month-text', ' ', 'year-long'] },
    { auto: false, parts: ['day', '. ', 'month-long-text', ' ', 'year-long'] },
    { auto: false, parts: ['dow', ', ', 'day', '. ', 'month-long-text', ' ', 'year-long'] },
    { auto: false, parts: ['dow-long', ', ', 'day', '. ', 'month-long-text', ' ', 'year-long'] },
  ],
  time: [
    { auto: true, parts: ['hours', ':', 'minutes', ':', 'seconds', 'am-pm'] },
    { auto: false, parts: ['hours', ':', 'minutes'] },
    { auto: false, parts: ['hours', ':', 'minutes', ':', 'seconds'] },
    { auto: false, parts: ['hours', ':', 'minutes', ':', 'seconds-02'] },
    { auto: false, parts: ['hours', ':', 'minutes', 'am-pm'] },
    { auto: false, parts: ['hours', ':', 'minutes', ':', 'seconds', 'am-pm'] },
    { auto: false, parts: ['hours', ':', 'minutes', ':', 'seconds-02', 'am-pm'] },
  ],
};

/** The texts between a date's or time's parts Impress reads – any other it leaves out. */
const IMPRESS_TEXTS = new Set(['.', ' ', ', ', '. ', ':']);

/** One part of a data style as {@link IMPRESS_FORMATS} names it, `null`: one Impress leaves out. */
function impressPart(part: XmlNode): string | null {
  const name = (tagOf(part) ?? '').replace('number:', '');
  const long = attr(part, 'number:style') === 'long';
  const textual = attr(part, 'number:textual') === 'true';
  switch (name) {
    case 'text': {
      const text = childrenOf(part)
        .map((child) => textOf(child) ?? '')
        .join('');
      return IMPRESS_TEXTS.has(text) ? text : null;
    }
    case 'month':
      return long || textual ? `month${long ? '-long' : ''}${textual ? '-text' : ''}` : null;
    case 'day':
    case 'year':
      return textual ? null : `${name}${long ? '-long' : ''}`;
    case 'day-of-week':
      return `dow${long ? '-long' : ''}`;
    case 'seconds':
      return attr(part, 'number:decimal-places') === '2' ? 'seconds-02' : long ? null : name;
    case 'hours':
    case 'minutes':
    case 'am-pm':
      return long ? null : name;
    default:
      return null;
  }
}

/**
 * A data style as Impress shows it: itself where it is one of the formats Impress knows (but a
 * „standard“ one), `undefined` – the language's own – otherwise (probed: a `D.M.YYYY` style drawn
 * as the short date „01.12.26“).
 */
function impressFormat(style: XmlNode | undefined, kind: 'date' | 'time'): XmlNode | undefined {
  if (!style) return undefined;
  const parts = childrenOf(style)
    .filter((child) => tagOf(child))
    .map(impressPart)
    .filter((part): part is string => part !== null)
    .join('|');
  const auto = attr(style, 'number:automatic-order') === 'true';
  const known = IMPRESS_FORMATS[kind].find(
    (format) => format.auto === auto && format.parts.join('|') === parts,
  );
  return known && !known.auto ? style : undefined;
}

/**
 * The fields of a text (`container`) by their key, to write each back as the file had it rather
 * than made anew from what the editor holds of it.
 */
export function fieldsIn(container: XmlNode): Map<string, XmlNode> {
  const found = new Map<string, XmlNode>();
  const walk = (node: XmlNode) => {
    for (const child of childrenOf(node)) {
      const tag = tagOf(child);
      if (!tag) continue;
      if (!FIELD_TAGS.has(tag)) {
        walk(child);
        continue;
      }
      const key = fieldKey({ tag, attributes: attributesOf(child), content: paragraphText(child) });
      if (!found.has(key)) found.set(key, child);
    }
  };
  walk(container);
  return found;
}

/**
 * The element a field is written as: a copy of the text's own (`known`, by `fieldsIn`), else one
 * made from it – a field of another text pasted here. `null`: no field this writes (a tag not
 * read as one).
 */
export function fieldNode(field: LiveField, known: ReadonlyMap<string, XmlNode>): XmlNode | null {
  if (!FIELD_TAGS.has(field.tag) || !liveFieldSchema.safeParse(field).success) return null;
  const own = known.get(fieldKey(field));
  if (own) return cloneNode(own);
  return element(field.tag, field.attributes, field.content ? [textNode(field.content)] : []);
}
