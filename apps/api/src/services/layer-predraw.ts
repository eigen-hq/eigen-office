import { eq } from 'drizzle-orm';
import { decks } from '../db/schema';
import type { AppDeps } from '../deps';
import { runInBackground } from '../background-work';
import { ConversionAborted } from '../import/libreoffice';
import { drawLayersAhead } from './edit-backgrounds';
import { blocker, currentRevision, slideIdsOf } from './edits/target';

/*
 * Slides' parts drawn ahead for readers (Prüfen, the slide show – `GET …/view/slides/:id/layers`
 * only reads what is stored): after an edit its slides, after an import every slide, and a slide a
 * reader found parts of missing (composed – or each element alone, the slide show's morph and
 * entrances: the reader's miss says which). One slide at a time, in the pool's last line (`idle`): the
 * editors' and the imports' drawings always go first. Each slide once per step (revision and edit
 * step); asked for again while waiting, it is not queued twice. Done, the deck's viewers hear of
 * it (`layers`) and ask again.
 */

/** Which slides of a deck: all, by id, or by place (the step's slides, as it drew them). */
export type PredrawSlides = 'all' | { ids: readonly string[] } | { indices: readonly number[] };

interface Ask {
  deckId: string;
  slides: PredrawSlides;
  /** The composed parts (Prüfen), else each element alone (the morph). */
  compose: boolean;
}

/**
 * What waits and what was drawn ahead – the server's (`AppDeps.predraw`); without one nothing is
 * drawn ahead (tests count LibreOffice's drawings).
 */
export class LayerPredraw {
  /** Off: nothing is drawn ahead (tests counting LibreOffice's drawings switch it on to see it). */
  constructor(public on = true) {}
  readonly waiting: Ask[] = [];
  /** What waits, by deck and slide (or `#all`, `#<index>`): asked again, not queued twice. */
  readonly queued = new Set<string>();
  /** Slides drawn ahead (or found complete), by revision, step and slide – the most recent last. */
  readonly done = new Set<string>();
  running = false;
}

type Line = LayerPredraw;

/** How many slides a server remembers as drawn ahead. */
const DONE_KEPT = 4000;

const keysOf = ({ deckId, slides, compose }: Ask): string[] =>
  (slides === 'all'
    ? [`${deckId}\n#all`]
    : 'ids' in slides
      ? slides.ids.map((id) => `${deckId}\n${id}`)
      : slides.indices.map((index) => `${deckId}\n#${index}`)
  ).map((key) => (compose ? key : `${key}\napart`));

/**
 * Has the server draw these slides' parts ahead, in the background – a no-op without LibreOffice
 * (the deck then shows its pictures anyway).
 */
export function predrawLayers(
  deps: AppDeps,
  deckId: string,
  slides: PredrawSlides,
  compose = true,
): void {
  const line = deps.predraw;
  if (!line?.on || !deps.rendering?.renderers.libreOfficePdf?.pages) return;
  const ask: Ask = { deckId, slides, compose };
  const keys = keysOf(ask).filter((key) => !line.queued.has(key));
  if (keys.length === 0) return;
  for (const key of keys) line.queued.add(key);
  line.waiting.push(ask);
  if (line.running) return;
  line.running = true;
  const running = line;
  runInBackground(deps, async () => {
    try {
      for (let next = running.waiting.shift(); next; next = running.waiting.shift()) {
        for (const key of keysOf(next)) running.queued.delete(key);
        await drawDeck(deps, running, next);
      }
    } finally {
      running.running = false;
    }
  });
}

/** One ask: the deck's slides it names, one after the other. */
async function drawDeck(
  deps: AppDeps,
  line: Line,
  { deckId, slides, compose }: Ask,
): Promise<void> {
  try {
    const [deck] = await deps.db.select().from(decks).where(eq(decks.id, deckId));
    if (!deck) return;
    const revision = await currentRevision(deps.db, deck);
    if (!revision || (await blocker(deps, deck, revision))) return;
    const all = await slideIdsOf(deps.db, revision.id);
    const ids =
      slides === 'all'
        ? all
        : 'ids' in slides
          ? slides.ids.filter((id) => all.includes(id))
          : slides.indices.flatMap((index) => (all[index] ? [all[index]] : []));
    for (const slideId of ids) {
      const step = `${revision.id}:${revision.editSeq}:${slideId}${compose ? '' : ':apart'}`;
      if (line.done.has(step)) continue;
      line.done.add(step);
      if (line.done.size > DONE_KEPT) line.done.delete(line.done.values().next().value as string);
      // Moved on meanwhile (another step, another revision): the next ask draws that one.
      const [now] = await deps.db
        .select({ revisionId: decks.currentRevisionId })
        .from(decks)
        .where(eq(decks.id, deckId));
      if (now?.revisionId !== revision.id) return;
      try {
        if (await drawLayersAhead(deps, { deck, revision }, slideId, compose)) {
          deps.live?.layersDrawn(deckId, slideId);
        }
      } catch (error) {
        if (error instanceof ConversionAborted) return;
        deps.log.warn(`Deck ${deckId}: slide ${slideId} not drawn ahead`, error);
      }
    }
  } catch (error) {
    deps.log.warn(`Deck ${deckId}: slides not drawn ahead`, error);
  }
}
