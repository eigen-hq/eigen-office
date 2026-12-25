import { createCanvas, loadImage } from '@napi-rs/canvas';
import { and, eq } from 'drizzle-orm';
import {
  CLOUD_INLINE_IMAGES,
  cloudExtension,
  inkStrokeLines,
  isWriterMarkdown,
} from '@slider/shared';
import { withoutInlineTags } from '@slider/shared/page';
import { runInBackground } from '../../background-work';
import { OdtDocument } from '@slider/odt';
import {
  cloudNodes,
  cloudVersions,
  type CloudNodeRow,
  type CloudVersionRow,
} from '../../db/schema';
import { imageSize } from '../../import/any-file';
import { runPdfTask } from '../../import/pdf-jobs';
import { blobKeys } from '../../storage/blob-storage';
import type { CloudDeps } from './context';

/**
 * What a file looks like without loading it: a small picture for its tile (pictures and PDFs),
 * made once per version, after the upload or when first asked for, and kept beside it. Office
 * files have none: their tile shows their icon (an office file's PDF drawn by an older server
 * is still shown).
 */

const THUMBNAIL_WIDTH = 480;
/** Larger files get no small picture: they would have to be held whole to draw one. */
const MAX_IMAGE_BYTES = 48 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 96 * 1024 * 1024;
/** A picture claiming more pixels than this is not decoded (a small file can unpack to GBs). */
const MAX_PIXELS = 120_000_000;

async function imageThumbnail(
  bytes: Uint8Array,
  most = THUMBNAIL_WIDTH,
): Promise<Uint8Array | null> {
  const size = imageSize(bytes);
  if (size && size.width * size.height > MAX_PIXELS) return null;
  try {
    const image = await loadImage(Buffer.from(bytes));
    if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) return null;
    const scale = Math.min(1, most / image.width);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return new Uint8Array(await canvas.encode('jpeg', 85));
  } catch {
    return null;
  }
}

/**
 * A file outside Cloud (a mail's attachment) drawn small, `width` px wide: a picture scaled down,
 * a PDF's first page – else, or too large to hold, none.
 */
export async function filePreview(
  bytes: Uint8Array,
  kind: 'image' | 'pdf',
  width: number,
): Promise<Uint8Array | null> {
  if (kind === 'image')
    return bytes.byteLength <= MAX_IMAGE_BYTES ? imageThumbnail(bytes, width) : null;
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) return null;
  return runPdfTask({ kind: 'page', bytes, page: 1, width }, { background: true });
}

/** A page's front matter (an icon): kept beside the page, no word of it – as `splitUnits`. */
const FRONT_MATTER = /^---\r?\n(?:.*\r?\n){0,58}?---(?:\r?\n|$)/;

/**
 * Whether the version is still kept: one gone meanwhile (a page saved again replaces its last
 * version) gets nothing written beside it – nothing would delete that.
 */
async function stillKept(deps: CloudDeps, versionId: string): Promise<boolean> {
  const [kept] = await deps.db
    .select({ id: cloudVersions.id })
    .from(cloudVersions)
    .where(eq(cloudVersions.id, versionId));
  return Boolean(kept);
}

/** Versions remembered per run, forgotten all at once past this many (looked at again then). */
const MAX_REMEMBERED = 5000;
function remember(versions: Set<string>, version: string): void {
  if (versions.size >= MAX_REMEMBERED) versions.clear();
  versions.add(version);
}

/** The key of the version's PDF drawn by an older server; `null` when there is none. */
function previewPdfKey(node: CloudNodeRow, version: CloudVersionRow): string | null {
  return version.preview === 'ready'
    ? blobKeys.cloudPreview(node.workspaceId, node.id, version.id)
    : null;
}

// ── Pages ───────────────────────────────────────────────────────────────────

/** The width a page is drawn at for the preview – sharp on a doubled screen at reading size. */
export const PAGE_WIDTH = 1600;
/** PDFs just read, kept a moment: the pages of one file are asked for one after another. */
const recentPdfs = new Map<string, { bytes: Uint8Array; at: number }>();
const RECENT_PDFS = 3;
const RECENT_PDF_MS = 2 * 60_000;

/** The version as a PDF: itself, or the one drawn of an office file; `null` when there is none. */
async function pdfOf(
  deps: CloudDeps,
  node: CloudNodeRow,
  version: CloudVersionRow,
): Promise<Uint8Array | null> {
  if (version.sizeBytes > MAX_DOCUMENT_BYTES) return null;
  const key =
    cloudExtension(node.name) === 'pdf' ? version.storageKey : previewPdfKey(node, version);
  if (!key) return null;
  const now = Date.now();
  for (const [each, entry] of recentPdfs) {
    if (now - entry.at > RECENT_PDF_MS) recentPdfs.delete(each);
  }
  const kept = recentPdfs.get(key);
  if (kept) {
    kept.at = now;
    return kept.bytes;
  }
  const bytes = await deps.storage.get(key);
  if (!bytes) return null;
  recentPdfs.set(key, { bytes, at: now });
  while (recentPdfs.size > RECENT_PDFS) {
    const oldest = [...recentPdfs].sort((a, b) => a[1].at - b[1].at)[0];
    if (!oldest) break;
    recentPdfs.delete(oldest[0]);
  }
  return bytes;
}

/**
 * The version's text, page by page (a PDF's, or an office file's as drawn – a text document's
 * straight from the file, in parts); `null` when it cannot be read that way. For connected
 * apps (`services/cloud-tools.ts`) and the search.
 */
export async function pageTexts(
  deps: CloudDeps,
  node: CloudNodeRow,
  version: CloudVersionRow,
): Promise<string[] | null> {
  if (cloudExtension(node.name) === 'odt') {
    if (version.sizeBytes > MAX_DOCUMENT_BYTES) return null;
    const bytes = await deps.storage.get(version.storageKey);
    return bytes ? documentTexts(bytes) : null;
  }
  const pdf = await pdfOf(deps, node, version);
  if (!pdf) return null;
  try {
    return (await runPdfTask({ kind: 'text', bytes: pdf })).pages;
  } catch (error) {
    deps.log.warn(`Could not read the text of cloud file ${node.id}`, error);
    return null;
  }
}

/** Files that are their own text. */
const PLAIN_TEXT = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'xml', 'html', 'log', 'yml']);
const MAX_PLAIN_BYTES = 2 * 1024 * 1024;
/** Characters of a file's text kept for the search. */
const MAX_KEPT_TEXT = 400_000;

/**
 * What the version says, as one text, for the search in what files say: read once and kept
 * beside it (empty for a file without text). `read: false` only looks it up – `undefined` when
 * it is not read yet.
 */
export async function searchText(
  deps: CloudDeps,
  node: CloudNodeRow,
  version: CloudVersionRow,
  read: boolean,
): Promise<string | undefined> {
  const key = blobKeys.cloudText(node.workspaceId, node.id, version.id);
  const known = await deps.storage.get(key);
  if (known) return new TextDecoder().decode(known);
  if (!read) return undefined;
  let text = '';
  if (PLAIN_TEXT.has(cloudExtension(node.name))) {
    const bytes =
      version.sizeBytes <= MAX_PLAIN_BYTES ? await deps.storage.get(version.storageKey) : null;
    if (bytes) text = new TextDecoder().decode(bytes);
    // A page's drawings are strokes, not words.
    if (isWriterMarkdown(node.name)) {
      text = text.replace(FRONT_MATTER, '');
      const lines = withoutInlineTags(text).split('\n');
      const strokes = inkStrokeLines(lines);
      text = lines.filter((_, index) => !strokes.has(index)).join('\n');
    }
  } else text = ((await pageTexts(deps, node, version)) ?? []).join('\n');
  text = text.replace(/\s+/g, ' ').trim().slice(0, MAX_KEPT_TEXT);
  await deps.storage.put(key, new TextEncoder().encode(text));
  return text;
}

/** How many pages the version has as a PDF; `null` when it cannot be shown as pages. */
export async function pageCount(
  deps: CloudDeps,
  node: CloudNodeRow,
  version: CloudVersionRow,
): Promise<number | null> {
  const key = blobKeys.cloudPages(node.workspaceId, node.id, version.id);
  const known = await deps.storage.get(key);
  if (known) {
    try {
      return (JSON.parse(new TextDecoder().decode(known)) as { pages: number }).pages;
    } catch {
      // Unreadable: counted again below.
    }
  }
  const pdf = await pdfOf(deps, node, version);
  if (!pdf) return null;
  try {
    const { pageCount: pages } = await runPdfTask({ kind: 'text', bytes: pdf });
    await deps.storage.put(key, new TextEncoder().encode(JSON.stringify({ pages })));
    return pages;
  } catch (error) {
    deps.log.warn(`Could not count the pages of cloud file ${node.id}`, error);
    return null;
  }
}

/** One page as a JPEG, drawn once and kept; `null` when there is no such page. */
export async function pagePicture(
  deps: CloudDeps,
  node: CloudNodeRow,
  version: CloudVersionRow,
  page: number,
): Promise<Uint8Array | null> {
  const key = blobKeys.cloudPage(node.workspaceId, node.id, version.id, page);
  const drawn = await deps.storage.get(key);
  if (drawn) return drawn;
  const pdf = await pdfOf(deps, node, version);
  if (!pdf) return null;
  try {
    const picture = await runPdfTask(
      { kind: 'page', bytes: pdf, page, width: PAGE_WIDTH },
      { interactive: true },
    );
    await deps.storage.put(key, picture);
    return picture;
  } catch (error) {
    deps.log.warn(`Could not draw page ${page} of cloud file ${node.id}`, error);
    return null;
  }
}

/** Makes the small picture of the file's current version; says on the row whether there is one. */
export async function makeThumbnail(deps: CloudDeps, nodeId: string): Promise<boolean> {
  const [node] = await deps.db.select().from(cloudNodes).where(eq(cloudNodes.id, nodeId));
  if (!node || node.kind !== 'file' || !node.currentVersionId) return false;
  const [version] = await deps.db
    .select()
    .from(cloudVersions)
    .where(eq(cloudVersions.id, node.currentVersionId));
  if (!version) return false;
  const extension = cloudExtension(node.name);
  let picture: Uint8Array | null = null;
  try {
    if (CLOUD_INLINE_IMAGES.has(extension) || extension === 'svg') {
      if (version.sizeBytes <= MAX_IMAGE_BYTES) {
        const bytes = await deps.storage.get(version.storageKey);
        picture = bytes ? await imageThumbnail(bytes) : null;
      }
    } else if (version.sizeBytes <= MAX_DOCUMENT_BYTES) {
      const pdf = extension === 'pdf' ? await deps.storage.get(version.storageKey) : null;
      if (pdf) {
        picture = await runPdfTask(
          { kind: 'page', bytes: pdf, page: 1, width: THUMBNAIL_WIDTH },
          { background: true },
        );
      }
    }
  } catch (error) {
    deps.log.warn(`Could not draw a small picture of cloud file ${node.id}`, error);
  }
  if (picture && !(await stillKept(deps, version.id))) return false;
  if (picture) {
    await deps.storage.put(blobKeys.cloudThumbnail(node.workspaceId, node.id, version.id), picture);
  }
  // Only while this is still the current version: a newer one draws its own.
  await deps.db
    .update(cloudNodes)
    .set({ thumbnail: picture ? 'ready' : 'failed' })
    .where(and(eq(cloudNodes.id, node.id), eq(cloudNodes.currentVersionId, version.id)));
  return Boolean(picture);
}

/** Files whose small picture is being drawn right now. */
const drawing = new Set<string>();
/** Versions {@link healThumbnails} asked a picture for already (once each per run). */
const healed = new Set<string>();
/**
 * Small pictures {@link healThumbnails} draws right now: each reads its file whole, so a large old
 * folder listed the first time is drawn a few at a time, with its next lists.
 */
let healing = 0;
const MAX_HEALS = 2;
/** A file changed this recently is left to its next list: a Writer document typed in saves anew. */
const SETTLED_MS = 60_000;

/** After an upload, when nobody waits for it. Its failures are logged, never thrown. */
export function scheduleThumbnail(deps: CloudDeps, nodeId: string): void {
  drawing.add(nodeId);
  runInBackground(deps, async () => {
    await makeThumbnail(deps, nodeId)
      .catch((error: unknown) =>
        deps.log.warn(`Small picture of cloud file ${nodeId} failed`, error),
      )
      .finally(() => drawing.delete(nodeId));
  });
}

/**
 * Listed files still without a small picture and none on its way get one: one from before
 * pictures were drawn. The lists show it with their next refresh.
 */
export function healThumbnails(deps: CloudDeps, rows: readonly CloudNodeRow[]): void {
  for (const row of rows) {
    const version = row.currentVersionId;
    if (row.kind !== 'file' || !version || row.deletedAt) continue;
    if (row.thumbnail !== 'none' || drawing.has(row.id) || healed.has(version)) continue;
    if (healing >= MAX_HEALS) continue;
    if (deps.clock.now().getTime() - row.updatedAt.getTime() < SETTLED_MS) continue;
    remember(healed, version);
    healing++;
    drawing.add(row.id);
    runInBackground(deps, async () => {
      await makeThumbnail(deps, row.id)
        .catch((error: unknown) =>
          deps.log.warn(`Small picture of cloud file ${row.id} failed`, error),
        )
        .finally(() => {
          drawing.delete(row.id);
          healing--;
        });
    });
  }
}

/** Characters of a document's text a part holds at most (`read_file` reads part by part). */
const PART_CHARS = 8_000;

/**
 * A text document's words straight from the file – head, paragraphs (tables' too), foot – in
 * parts of whole paragraphs, for the search and `read_file`; `null` for a file it cannot read.
 */
async function documentTexts(bytes: Uint8Array): Promise<string[] | null> {
  let document: OdtDocument;
  try {
    document = await OdtDocument.open(bytes);
  } catch {
    return null;
  }
  const page = document.page();
  const lines = [page.header ?? '', ...document.text().split('\n'), page.footer ?? ''].filter(
    (line) => line.trim() !== '',
  );
  const parts: string[] = [];
  let part = '';
  for (const line of lines) {
    if (part && part.length + line.length + 1 > PART_CHARS) {
      parts.push(part);
      part = '';
    }
    part = part ? `${part}\n${line}` : line;
  }
  if (part) parts.push(part);
  // An empty document is one empty part, as a PDF of it is one empty page.
  return parts.length > 0 ? parts : [''];
}
