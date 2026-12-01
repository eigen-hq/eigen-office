import { asc, eq } from 'drizzle-orm';
import { vi } from 'vitest';
import type { ParsedShareLink } from '@slider/shared';
import { comments, decks, revisions } from '../src/db/schema';
import {
  DeckFileError,
  textHash,
  type OpenDeck,
  type ParsedPresentation,
  type ParsedSlide,
} from '../src/import/parsed';
import { createDeckFromFile } from '../src/services/decks';
import type { RemoteFile, SourceAdapter } from '../src/sources/source-adapter';
import type { TestContext } from './helpers';

/** `%PDF-1.7` and a line break: what a file needs to be taken as a deck as it is. */
const HEADER = [...new TextEncoder().encode('%PDF-1.7\n')];

/**
 * Fake deck bytes: a PDF's header plus a version name the versioned reader stub looks up. No
 * PDF reader gets to see more than the header – its pages fail and the previews stand in.
 */
export const deckBytes = (version: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array([...HEADER, ...new TextEncoder().encode(version)]);

const versionOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(HEADER.length));

export interface SlideDef {
  sldId: number;
  title: string;
  /** Body text; defaults to a sentence derived from the title. */
  body?: string;
  layout?: string;
}

export function slide(def: SlideDef, index: number): ParsedSlide {
  const body = def.body ?? `Inhalt zu ${def.title} mit Details und Zahlen`;
  const shapes = [
    { id: '2', text: def.title, placeholder: 'title', y: 0.05 },
    { id: '3', text: body, placeholder: 'body', y: 0.3 },
  ].map((shape) => ({
    id: shape.id,
    name: shape.placeholder,
    kind: 'text' as const,
    bbox: { x: 0.1, y: shape.y, w: 0.8, h: 0.2 },
    text: shape.text,
    paragraphs: [],
    imagePath: null,
    fill: null,
    placeholder: shape.placeholder,
  }));
  return {
    sldId: def.sldId,
    index,
    path: `content.xml#slide${index + 1}`,
    hidden: false,
    guides: [],
    contentHash: '',
    creationId: null,
    groups: [],
    title: def.title,
    layoutName: def.layout ?? 'Titel und Inhalt',
    textHash: textHash(shapes.map((shape) => shape.text).join('\n')),
    shapes,
    background: null,
  };
}

export const presentation = (slides: SlideDef[]): ParsedPresentation => ({
  size: { cx: 12_192_000, cy: 6_858_000 },
  slides: slides.map(slide),
  author: null,
});

/** Six slides with sldIds 256…261. */
export const BASE_SLIDES: SlideDef[] = [
  { sldId: 256, title: 'Q4 Strategie', body: 'Vertriebsplanung Führungskreis' },
  { sldId: 257, title: 'Agenda', body: 'Rückblick Umsatz Roadmap nächste Schritte' },
  { sldId: 258, title: 'Umsatz nach Region', body: 'DACH Nordeuropa Südeuropa Gesamt' },
  { sldId: 259, title: 'Produkt-Roadmap', body: 'Beta Rollout Verfügbarkeit Meilensteine' },
  { sldId: 260, title: 'Risiken', body: 'Budget Personal Lieferketten Wettbewerb' },
  { sldId: 261, title: 'Vielen Dank', body: 'Fragen und Diskussion' },
];

/**
 * A reader stub that serves a different presentation per {@link deckBytes} version. Versions
 * starting with `corrupt` throw like a broken file. `gate` lets a test hold an import.
 */
export function versionedDeck(versions: Record<string, ParsedPresentation>) {
  const gates = new Map<string, Promise<void>>();
  const open: OpenDeck = async (bytes) => {
    const version = versionOf(bytes);
    await gates.get(version);
    if (version.startsWith('corrupt')) throw new DeckFileError('corrupt', 'broken');
    const parsed = versions[version];
    if (!parsed) throw new Error(`Unknown test version ${version}`);
    return {
      presentation: parsed,
      renderSlideSvg: async (s: ParsedSlide) =>
        `<svg xmlns="http://www.w3.org/2000/svg"><text>${s.shapes.map((sh) => sh.text).join('|')}</text></svg>`,
    };
  };
  return {
    open,
    versions,
    /** Holds imports of `version` until the returned function is called. */
    gate(version: string): () => void {
      let release = () => {};
      gates.set(
        version,
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        gates.delete(version);
        release();
      };
    },
  };
}

/** A file behind a plain link: token and bytes are set by the test; calls are recorded. */
export class FakeSource implements SourceAdapter {
  token = 'c1';
  bytes: Uint8Array = deckBytes('v1');
  error: Error | null = null;

  readonly resolve = vi.fn(async (link: ParsedShareLink): Promise<RemoteFile> => {
    throw new Error(`resolve not expected in sync tests (${link.url.href})`);
  });

  readonly getChangeToken = vi.fn(async (_file: RemoteFile): Promise<string> => {
    if (this.error) throw this.error;
    return this.token;
  });

  readonly download = vi.fn(async (_file: RemoteFile): Promise<Uint8Array> => {
    if (this.error) throw this.error;
    return this.bytes;
  });

  /** Who worked on the file, as the source tells; an error stands for a refused history. */
  contributors: string[] | Error = [];

  readonly listContributors = vi.fn(async (_file: RemoteFile): Promise<string[]> => {
    if (this.contributors instanceof Error) throw this.contributors;
    return this.contributors;
  });
}

/** A ready linked deck made through the real import pipeline from `source`'s current state. */
export async function createLinkDeck(ctx: TestContext, source: FakeSource): Promise<string> {
  const deck = await createDeckFromFile(ctx.deps, ctx, {
    fileName: 'Q4 Strategie.pdf',
    bytes: source.bytes,
    source: 'url',
    sourceUrl: 'https://example.com/decks/Q4.pdf',
    sourceRef: 'https://example.com/decks/Q4.pdf',
    changeToken: source.token,
  });
  await ctx.deps.queue.idle();
  return deck.id;
}

export async function revisionRows(ctx: TestContext, deckId: string) {
  return ctx.deps.db
    .select()
    .from(revisions)
    .where(eq(revisions.deckId, deckId))
    .orderBy(asc(revisions.number));
}

export async function deckRow(ctx: TestContext, deckId: string) {
  const [row] = await ctx.deps.db.select().from(decks).where(eq(decks.id, deckId));
  if (!row) throw new Error(`Deck ${deckId} missing`);
  return row;
}

export async function commentRows(ctx: TestContext, deckId: string) {
  return ctx.deps.db
    .select()
    .from(comments)
    .where(eq(comments.deckId, deckId))
    .orderBy(asc(comments.createdAt), asc(comments.id));
}
