import {
  $applyNodeReplacement,
  $createParagraphNode,
  $isTextNode,
  DecoratorNode,
  ElementNode,
  type EditorConfig,
  type RangeSelection,
  type LexicalNode,
  type NodeKey,
  type SerializedElementNode,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical';
import type { ReactNode } from 'react';
import { DiagramBlock } from '../components/DiagramBlock';
import { InkBlock } from '../components/InkBlock';
import { InkOver } from '../components/InkOver';
import { DiagramEmbed } from '../components/DiagramEmbed';
import { LiveBlock } from '../components/LiveBlock';
import { PageLinkChip } from '../components/PageLinkChip';
import { RawBlock } from '../components/RawBlock';
import { WebCardView, WebChipView } from '../components/WebLink';
import { isOverInk } from './ink';

/*
 * The page's own nodes, beside Lexical's headings, lists, quotes, code and links:
 *
 * - `PageLinkNode` – a file, folder, area or presentation named in the text, written as the
 *   agents write it (`[[file:id|Name]]`): a page under this one is such a link on a line of its own.
 * - `LiveBlockNode` – what lives elsewhere, shown here as it is now (`{{dateien}}`, …).
 * - `DiagramEmbedNode` – a diagram from Cloud, drawn: its link alone on a line (`[[file:id|X.diagram]]`).
 * - `RawBlockNode` – what the page does not edit by hand (a table, HTML, a reference): shown,
 *   kept as it stands, typed as Markdown where one opens it.
 * - `CalloutNode` – a box with a tone (`> [!NOTE]`, as GitHub writes it).
 * - `WebChipNode` – a web address in a sentence (`https://…`, `<https://…>`): its site's icon and
 *   the page's title, as Notion mentions a page.
 * - `WebCardNode` – a web address alone on its line (`https://…`): its card, Notion's bookmark.
 *   `<https://…>` alone stays a chip, `[Text](https://…)` a link in the words (Lexical's).
 */

// ── Links ───────────────────────────────────────────────────────────────────

export const PAGE_LINK_KINDS = ['file', 'folder', 'area', 'presentation'] as const;
export type PageLinkKind = (typeof PAGE_LINK_KINDS)[number];

type SerializedPageLink = Spread<
  { kind: PageLinkKind; target: string; name: string },
  SerializedLexicalNode
>;

export class PageLinkNode extends DecoratorNode<ReactNode> {
  __kind: PageLinkKind;
  __target: string;
  __name: string;

  static override getType() {
    return 'page-link';
  }

  static override clone(node: PageLinkNode) {
    return new PageLinkNode(node.__kind, node.__target, node.__name, node.__key);
  }

  static override importJSON(json: SerializedPageLink) {
    return $createPageLinkNode(json.kind, json.target, json.name);
  }

  constructor(kind: PageLinkKind, target: string, name: string, key?: NodeKey) {
    super(key);
    this.__kind = kind;
    this.__target = target;
    this.__name = name;
  }

  override exportJSON(): SerializedPageLink {
    return {
      ...super.exportJSON(),
      kind: this.__kind,
      target: this.__target,
      name: this.__name,
    };
  }

  override createDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'page-link';
    return span;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return true;
  }

  override getTextContent() {
    return this.__name;
  }

  markdown() {
    return `[[${this.__kind}:${this.__target}|${this.__name}]]`;
  }

  override decorate(): ReactNode {
    return <PageLinkChip kind={this.__kind} target={this.__target} name={this.__name} />;
  }
}

export const $createPageLinkNode = (kind: PageLinkKind, target: string, name: string) =>
  $applyNodeReplacement(new PageLinkNode(kind, target, name));
export const $isPageLinkNode = (node: LexicalNode | null | undefined): node is PageLinkNode =>
  node instanceof PageLinkNode;

// ── Web addresses ───────────────────────────────────────────────────────────

/**
 * An address written out, as GFM reads one: without what ends a sentence after it, a `)` only
 * where it closes a `(` in it (`…/Foo_(Bar)` whole, `(siehe https://x.de)` without its `)`).
 */
export const WEB_URL = String.raw`https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))*(?:[^\s<>().,;:!?\]"']|\([^\s<>()]*\))`;

const BARE_WEB_URL = new RegExp(`^${WEB_URL}$`);
/** All of it read back as the address when written bare (not `…/a.`, not `…)` unopened). */
export const isBareWebUrl = (url: string) => BARE_WEB_URL.test(url);

const WEB_URL_START = new RegExp(`^${WEB_URL}`);
/** `url` written bare with `after` behind it reads back as just `url`. */
const readsBackAs = (url: string, after: string) => WEB_URL_START.exec(url + after)?.[0] === url;

type SerializedWebChip = Spread<{ url: string; pointy: boolean }, SerializedLexicalNode>;

export class WebChipNode extends DecoratorNode<ReactNode> {
  __url: string;
  /** Written `<https://…>`: so it is written back. */
  __pointy: boolean;

  static override getType() {
    return 'page-web-chip';
  }

  static override clone(node: WebChipNode) {
    return new WebChipNode(node.__url, node.__pointy, node.__key);
  }

  static override importJSON(json: SerializedWebChip) {
    return $createWebChipNode(json.url, json.pointy);
  }

  constructor(url: string, pointy = false, key?: NodeKey) {
    super(key);
    this.__url = url;
    this.__pointy = pointy;
  }

  override exportJSON(): SerializedWebChip {
    return { ...super.exportJSON(), url: this.__url, pointy: this.__pointy };
  }

  override createDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'page-web';
    return span;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return true;
  }

  override getTextContent() {
    return this.__url;
  }

  getUrl() {
    return this.getLatest().__url;
  }

  /**
   * Written `<…>` where bare it would not read back as itself: alone on its line (a card), not
   * all of it an address bare (`…/a.`, `…)`), or words right after it (`x.de-Seite`).
   */
  markdown() {
    const alone = this.getParent()?.getChildrenSize() === 1;
    // What follows as written: only plain words are written as they read (`**.**` is not `.`).
    const next = this.getNextSibling();
    const after = !next
      ? ''
      : $isTextNode(next) && next.getFormat() === 0
        ? next.getTextContent()
        : null;
    const bare = !this.__pointy && !alone && after !== null && readsBackAs(this.__url, after);
    return bare ? this.__url : `<${this.__url}>`;
  }

  override decorate(): ReactNode {
    return <WebChipView url={this.__url} nodeKey={this.__key} />;
  }
}

export const $createWebChipNode = (url: string, pointy = false) =>
  $applyNodeReplacement(new WebChipNode(url, pointy));
export const $isWebChipNode = (node: LexicalNode | null | undefined): node is WebChipNode =>
  node instanceof WebChipNode;

type SerializedWebCard = Spread<{ url: string }, SerializedLexicalNode>;

export class WebCardNode extends DecoratorNode<ReactNode> {
  __url: string;

  static override getType() {
    return 'page-web-card';
  }

  static override clone(node: WebCardNode) {
    return new WebCardNode(node.__url, node.__key);
  }

  static override importJSON(json: SerializedWebCard) {
    return $createWebCardNode(json.url);
  }

  constructor(url: string, key?: NodeKey) {
    super(key);
    this.__url = url;
  }

  override exportJSON(): SerializedWebCard {
    return { ...super.exportJSON(), url: this.__url };
  }

  override createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'page-block';
    return div;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return false;
  }

  override getTextContent() {
    return this.__url;
  }

  getUrl() {
    return this.getLatest().__url;
  }

  /** Bare on its line; one that would not read back bare as itself (`…)`) as its chip. */
  markdown() {
    return isBareWebUrl(this.__url) ? this.__url : `<${this.__url}>`;
  }

  override decorate(): ReactNode {
    return <WebCardView url={this.__url} nodeKey={this.__key} />;
  }
}

export const $createWebCardNode = (url: string) => $applyNodeReplacement(new WebCardNode(url));
export const $isWebCardNode = (node: LexicalNode | null | undefined): node is WebCardNode =>
  node instanceof WebCardNode;

// ── Live blocks ─────────────────────────────────────────────────────────────

/** What a live block shows: the pages under this one, the files beside it, the area's … */
export const LIVE_KINDS = ['unterseiten', 'dateien', 'aufgaben', 'personen', 'termine'] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];
export const isLiveKind = (value: string): value is LiveKind =>
  (LIVE_KINDS as readonly string[]).includes(value);

type SerializedLive = Spread<{ live: LiveKind }, SerializedLexicalNode>;

export class LiveBlockNode extends DecoratorNode<ReactNode> {
  __live: LiveKind;

  static override getType() {
    return 'page-live';
  }

  static override clone(node: LiveBlockNode) {
    return new LiveBlockNode(node.__live, node.__key);
  }

  static override importJSON(json: SerializedLive) {
    return $createLiveBlockNode(json.live);
  }

  constructor(live: LiveKind, key?: NodeKey) {
    super(key);
    this.__live = live;
  }

  override exportJSON(): SerializedLive {
    return { ...super.exportJSON(), live: this.__live };
  }

  override createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'page-block';
    return div;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return false;
  }

  markdown() {
    return `{{${this.__live}}}`;
  }

  override decorate(): ReactNode {
    return <LiveBlock live={this.__live} nodeKey={this.__key} />;
  }
}

export const $createLiveBlockNode = (live: LiveKind) =>
  $applyNodeReplacement(new LiveBlockNode(live));
export const $isLiveBlockNode = (node: LexicalNode | null | undefined): node is LiveBlockNode =>
  node instanceof LiveBlockNode;

// ── Diagrams ────────────────────────────────────────────────────────────────

type SerializedDiagramEmbed = Spread<{ target: string; name: string }, SerializedLexicalNode>;

/** What a link's name may not hold (it ends the link): kept out, as Cloud never names so. */
const linkName = (name: string) => name.replace(/[\]}\n]/g, ' ').trim();

/**
 * A diagram (a Cloud file) shown on the page as it is drawn: a link to it on a line of its own,
 * `[[file:id|Name.diagram]]` – what the agents write, read as a link anywhere else.
 */
export class DiagramEmbedNode extends DecoratorNode<ReactNode> {
  __target: string;
  __name: string;

  static override getType() {
    return 'page-diagram-embed';
  }

  static override clone(node: DiagramEmbedNode) {
    return new DiagramEmbedNode(node.__target, node.__name, node.__key);
  }

  static override importJSON(json: SerializedDiagramEmbed) {
    return $createDiagramEmbedNode(json.target, json.name);
  }

  constructor(target: string, name: string, key?: NodeKey) {
    super(key);
    this.__target = target;
    this.__name = name;
  }

  override exportJSON(): SerializedDiagramEmbed {
    return { ...super.exportJSON(), target: this.__target, name: this.__name };
  }

  override createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'page-block';
    return div;
  }

  override updateDOM() {
    return false;
  }

  override isInline() {
    return false;
  }

  override getTextContent() {
    return this.__name;
  }

  markdown() {
    return `[[file:${this.__target}|${linkName(this.__name)}]]`;
  }

  override decorate(): ReactNode {
    return <DiagramEmbed id={this.__target} name={this.__name} nodeKey={this.__key} />;
  }
}

export const $createDiagramEmbedNode = (target: string, name: string) =>
  $applyNodeReplacement(new DiagramEmbedNode(target, name));
export const $isDiagramEmbedNode = (
  node: LexicalNode | null | undefined,
): node is DiagramEmbedNode => node instanceof DiagramEmbedNode;

// ── Kept as written ─────────────────────────────────────────────────────────

/**
 * `table`: drawn as a table; `diagram`: a ```mermaid flowchart, drawn; `ink`: a drawing by hand
 * (```ink, `InkBlock`); `raw`: shown as written.
 */
export type RawKind = 'table' | 'diagram' | 'ink' | 'raw';

type SerializedRaw = Spread<{ text: string; raw: RawKind }, SerializedLexicalNode>;

export class RawBlockNode extends DecoratorNode<ReactNode> {
  __text: string;
  __raw: RawKind;

  static override getType() {
    return 'page-raw';
  }

  static override clone(node: RawBlockNode) {
    return new RawBlockNode(node.__text, node.__raw, node.__key);
  }

  static override importJSON(json: SerializedRaw) {
    return $createRawBlockNode(json.text, json.raw);
  }

  constructor(text: string, raw: RawKind, key?: NodeKey) {
    super(key);
    this.__text = text;
    this.__raw = raw;
  }

  override exportJSON(): SerializedRaw {
    return { ...super.exportJSON(), text: this.__text, raw: this.__raw };
  }

  /** Ink over the text (```ink 0): no room, no caret – it lies over the block after it. */
  isOverInk() {
    const latest = this.getLatest();
    return latest.__raw === 'ink' && isOverInk(latest.__text);
  }

  override createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = this.isOverInk() ? 'page-block page-ink-over' : 'page-block';
    return div;
  }

  override updateDOM(prev: RawBlockNode) {
    return (prev.__raw === 'ink' && isOverInk(prev.__text)) !== this.isOverInk();
  }

  override isInline() {
    return false;
  }

  // Typing never takes ink over the text along: ⌫ and Entf go past it (`InkPage` joins the blocks
  // on both sides), the arrows never stop on it.
  override isIsolated() {
    return this.isOverInk();
  }

  override isKeyboardSelectable() {
    return !this.isOverInk();
  }

  getText() {
    return this.getLatest().__text;
  }

  setText(text: string) {
    this.getWritable().__text = text;
    return this;
  }

  override getTextContent() {
    return this.__text;
  }

  markdown() {
    return this.getLatest().__text;
  }

  getRaw() {
    return this.getLatest().__raw;
  }

  override decorate(): ReactNode {
    if (this.__raw === 'diagram') return <DiagramBlock text={this.__text} nodeKey={this.__key} />;
    if (this.__raw === 'ink')
      return isOverInk(this.__text) ? (
        <InkOver text={this.__text} nodeKey={this.__key} />
      ) : (
        <InkBlock text={this.__text} nodeKey={this.__key} />
      );
    return <RawBlock text={this.__text} raw={this.__raw} nodeKey={this.__key} />;
  }
}

export const $createRawBlockNode = (text: string, raw: RawKind) =>
  $applyNodeReplacement(new RawBlockNode(text, raw));
export const $isRawBlockNode = (node: LexicalNode | null | undefined): node is RawBlockNode =>
  node instanceof RawBlockNode;

// ── Callouts ────────────────────────────────────────────────────────────────

/** The tones GitHub writes (`> [!NOTE]`), each with its look. */
export const CALLOUT_TONES = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];
export const isCalloutTone = (value: string): value is CalloutTone =>
  (CALLOUT_TONES as readonly string[]).includes(value);

type SerializedCallout = Spread<{ tone: CalloutTone }, SerializedElementNode>;

export class CalloutNode extends ElementNode {
  __tone: CalloutTone;

  static override getType() {
    return 'page-callout';
  }

  static override clone(node: CalloutNode) {
    return new CalloutNode(node.__tone, node.__key);
  }

  static override importJSON(json: SerializedCallout) {
    return $createCalloutNode(json.tone).updateFromJSON(json);
  }

  constructor(tone: CalloutTone = 'NOTE', key?: NodeKey) {
    super(key);
    this.__tone = tone;
  }

  override exportJSON(): SerializedCallout {
    return { ...super.exportJSON(), tone: this.__tone };
  }

  override createDOM(config: EditorConfig): HTMLElement {
    const div = document.createElement('div');
    div.className = `page-callout page-callout--${this.__tone.toLowerCase()}`;
    const theme = config.theme.callout as string | undefined;
    if (theme) div.classList.add(...theme.split(' '));
    return div;
  }

  override updateDOM(previous: CalloutNode, dom: HTMLElement) {
    if (previous.__tone !== this.__tone) {
      dom.className = `page-callout page-callout--${this.__tone.toLowerCase()}`;
    }
    return false;
  }

  getTone() {
    return this.getLatest().__tone;
  }

  setTone(tone: CalloutTone) {
    this.getWritable().__tone = tone;
    return this;
  }

  // Enter goes on in a paragraph after it, as after a heading.
  override insertNewAfter(_selection: RangeSelection, restoreSelection = true): ElementNode {
    const paragraph = $createParagraphNode();
    this.insertAfter(paragraph, restoreSelection);
    return paragraph;
  }

  override collapseAtStart() {
    return false;
  }
}

export const $createCalloutNode = (tone: CalloutTone = 'NOTE') =>
  $applyNodeReplacement(new CalloutNode(tone));
export const $isCalloutNode = (node: LexicalNode | null | undefined): node is CalloutNode =>
  node instanceof CalloutNode;
