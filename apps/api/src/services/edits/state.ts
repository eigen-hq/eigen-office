import type { DeckEditState, DeckNotes, DeckViewState, Viewer } from '@slider/shared';
import { drawnPicture, OdpDocument } from '@slider/odp';
import { requireDeckAccess } from '../../auth/access';
import type { AppDeps } from '../../deps';
import { deckFonts } from '../../import/libreoffice';
import { isOdpKey } from '../../import/odp-deck';
import { notFound } from '../../http/errors';
import { cutOutSource } from '../cut-outs';
import { photoSource } from '../stock-photos';
import { workspaceAiConnection, workspaceImageConnection } from '../integration-keys';
import { takesImageReferences } from '../ai-providers';
import { libreOfficeFor } from '../browser-slides';
import { eigenAvailable, eigenFileOf, eigenPdf } from '../eigen-slides';
import { drawingFonts, workspaceFontsOf } from '../workspace-fonts';
import { templateFile } from '../workspace-masters';
import { fileSlides } from './file-slides';
import { loadEditImage } from './images';
import {
  blocker,
  currentRevision,
  editTarget,
  readFile,
  slideIdsOf,
  viewTarget,
  type EditTarget,
} from './target';

/** What the editor needs of a deck: whether it can be edited, its step, and its slides' elements. */
export async function getEditState(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
): Promise<DeckEditState> {
  const deck = await requireDeckAccess(deps, viewer, deckId, 'edit');
  const revision = await currentRevision(deps.db, deck);
  const reason = await blocker(deps, deck, revision);
  if (reason || !revision) {
    return {
      editable: false,
      reason,
      seq: 0,
      aiAvailable: false,
      aiReason: null,
      stockPhotos: false,
      imageGeneration: false,
      imageReferences: false,
      cutOut: false,
      mail: false,
      photoSource: null,
      fonts: [],
      pageSize: { width: 28, height: 15.75 },
      slides: [],
    };
  }
  const [file, slideIds, ai, fonts, photos, images] = await Promise.all([
    fileSlides(deps, revision.pptxKey),
    slideIdsOf(deps.db, revision.id),
    workspaceAiConnection(deps, deck.workspaceId),
    workspaceFontsOf(deps, deck.workspaceId),
    photoSource(deps, deck.workspaceId),
    workspaceImageConnection(deps, deck.workspaceId),
  ]);
  return {
    editable: true,
    reason: null,
    seq: revision.editSeq,
    aiAvailable: ai.connection !== null,
    aiReason: ai.connection ? null : ai.error,
    stockPhotos: photos !== null,
    photoSource: photos?.provider ?? null,
    imageGeneration: images.connection !== null,
    imageReferences: !!images.connection && takesImageReferences(images.connection),
    cutOut: cutOutSource(deps) !== null,
    mail: deps.mailer.configured,
    fonts,
    pageSize: file.pageSize,
    slides: editSlides(file, slideIds),
  };
}

/** The file's slides as the editor and Prüfen draw them, tied to the viewer's by `slideId`. */
function editSlides(
  file: Awaited<ReturnType<typeof fileSlides>>,
  slideIds: readonly string[],
): DeckEditState['slides'] {
  return file.slides.flatMap((slide) => {
    const slideId = slideIds[slide.index];
    return slideId
      ? [
          {
            slideId,
            pageId: slide.pageId as string,
            index: slide.index,
            name: slide.name,
            hidden: slide.hidden,
            background: slide.background,
            ownBackground: slide.ownBackground,
            backgroundFills: slide.backgroundFills,
            transition: slide.transition,
            notes: slide.notes,
            ...(slide.notesRich && { notesRich: slide.notesRich }),
            variantOf: slide.variantOf,
            grid: slide.grid,
            layoutGrid: slide.layoutGrid,
            elements: slide.elements,
            masterElements: slide.masterElements,
            masterFills: slide.masterFills,
          },
        ]
      : [];
  });
}

/**
 * The deck's model for everyone who may open it (`GET /decks/:id/view`): what the editor draws a
 * slide from, without what editing presumes (`editable`, AI, photos, cut-outs, mail). Hidden
 * slides, variants and notes come along – `GET /decks/:id/slides` and `/notes` give them to the
 * same people. No model to draw: a 409 ({@link viewTarget}).
 */
export async function getViewState(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
): Promise<DeckViewState> {
  const { deck, revision } = await viewTarget(deps, viewer, deckId);
  const [file, slideIds, fonts] = await Promise.all([
    fileSlides(deps, revision.pptxKey),
    slideIdsOf(deps.db, revision.id),
    workspaceFontsOf(deps, deck.workspaceId),
  ]);
  return {
    seq: revision.editSeq,
    fonts,
    pageSize: file.pageSize,
    slides: editSlides(file, slideIds),
  };
}

/**
 * The speaker notes alone, for anyone who may view the deck (the presenter view reads them) –
 * nothing else of the edit state. None while the deck is not an ODP or still being processed.
 */
export async function getDeckNotes(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
): Promise<DeckNotes> {
  const deck = await requireDeckAccess(deps, viewer, deckId, 'view');
  const revision = await currentRevision(deps.db, deck);
  if (
    !revision ||
    deck.importState.status !== 'ready' ||
    revision.status !== 'ready' ||
    !isOdpKey(revision.pptxKey)
  ) {
    return { slides: [] };
  }
  const [file, slideIds] = await Promise.all([
    fileSlides(deps, revision.pptxKey),
    slideIdsOf(deps.db, revision.id),
  ]);
  return {
    slides: file.slides.flatMap((slide) => {
      const slideId = slideIds[slide.index];
      return slideId
        ? [{ slideId, notes: slide.notes, ...(slide.notesRich && { notesRich: slide.notesRich }) }]
        : [];
    }),
  };
}

/** The deck's file as it is now (download), with its name. */
export async function editedFile(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
): Promise<{ bytes: Uint8Array; fileName: string; template: boolean }> {
  const { deck, revision } = await editTarget(deps, viewer, deckId);
  const bytes = await readFile(deps, revision.pptxKey);
  // A template being designed goes out as the template it is, as the library keeps it.
  if (deck.isTemplate) {
    const file = await templateFile(bytes, deck.templateDesign ?? undefined);
    return { bytes: file, fileName: `${fileBase(deck)}.otp`, template: true };
  }
  return { bytes, fileName: `${fileBase(deck)}.odp`, template: false };
}

/** A template being designed is named by its title: its file keeps the name it started with. */
export const fileBase = (deck: {
  fileName: string | null;
  title: string | null;
  isTemplate: boolean;
}) =>
  deck.isTemplate && deck.title?.trim()
    ? deck.title.trim()
    : (deck.fileName ?? deck.title ?? 'Präsentation').replace(/\.[^./]+$/, '');

/**
 * The file as it is now as a PDF – hidden slides left out –, drawn by the server Chrome (text as
 * text, the slides as Prüfen composes them), else by LibreOffice in the workspace's fonts.
 */
export async function editedPdf(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const target = await editTarget(deps, viewer, deckId);
  const { deck, revision } = target;
  const fileName = `${fileBase(deck)}.pdf`;
  // The server Chrome's, where it draws every slide shown whole (hidden ones left out, as
  // LibreOffice leaves them out).
  if (eigenAvailable(deps)) {
    const file = await eigenFileOf(deps, revision);
    const shown = file.slides.filter((slide) => !slide.hidden).map((slide) => slide.index);
    const bytes = await eigenPdf(deps, target, file, shown);
    if (bytes) return { bytes, fileName };
  }
  const odp = await readFile(deps, revision.pptxKey);
  // Without LibreOffice the server Chrome draws every slide – one that failed: a 503, to try again.
  const toPdf = libreOfficeFor(deps);
  const fonts = await (await drawingFonts(deps, deck.workspaceId)).faces(await deckFonts(odp));
  return { bytes: await toPdf(odp, { fonts }), fileName };
}

/**
 * A picture of the deck's file (`Pictures/…`) – one a fill layer shows, which the editor draws
 * the layers from anew.
 */
export async function filePicture(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  path: string,
): Promise<{ bytes: Uint8Array; mediaType: string }> {
  return pictureIn(deps, await editTarget(deps, viewer, deckId), path);
}

/**
 * The same for everyone who may open the deck (Prüfen draws picture fills from it too). Only the
 * file's own pictures: a committed model names no other (`fills.ts` reads `Pictures/…` alone);
 * what is uploaded for the editor and not in the file yet (`uploadedPicture`) stays the editor's.
 */
export async function viewFilePicture(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  path: string,
): Promise<{ bytes: Uint8Array; mediaType: string }> {
  return pictureIn(deps, await viewTarget(deps, viewer, deckId), path);
}

async function pictureIn(
  deps: AppDeps,
  { revision }: EditTarget,
  path: string,
): Promise<{ bytes: Uint8Array; mediaType: string }> {
  // Only the zip: a picture is asked for per layer, the whole file need not be read for it.
  const bytes = await OdpDocument.pictureOf(await readFile(deps, revision.pptxKey), path);
  // An SVG stretched over its frame as LibreOffice draws it (`drawnPicture`).
  const picture = bytes && drawnPicture(bytes, path);
  if (!picture) throw notFound('Dieses Bild hat die Präsentation nicht.');
  return picture;
}

/**
 * A picture uploaded for the editor, by its id – what a fill's layers are drawn from in the
 * browser before the file has it (a stock photo just fetched).
 */
export async function uploadedPicture(
  deps: AppDeps,
  viewer: Viewer,
  deckId: string,
  imageId: string,
): Promise<{ bytes: Uint8Array; mediaType: string }> {
  await editTarget(deps, viewer, deckId);
  const image = await loadEditImage(deps, deckId, imageId);
  if (!image) throw notFound('Das Bild ist nicht mehr da.');
  return { bytes: image.bytes, mediaType: image.mediaType };
}
