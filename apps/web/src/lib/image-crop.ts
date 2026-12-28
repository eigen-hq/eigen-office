import { t } from '@/lib/i18n';

/**
 * The part of a picture a square frame shows (a workspace's logo, one's own picture): `zoom` 1
 * is the whole picture in the frame (contain), `x`/`y` how far its centre lies off the frame's,
 * in frame widths. Kept so the picture never leaves the frame: smaller than it, it stays inside;
 * larger, it covers it.
 */
export interface Crop {
  zoom: number;
  x: number;
  y: number;
}

/** Zoom past filling the frame, at most. */
const MAX_OVER_COVER = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The zoom at which the picture just fills the frame (its short side across it). */
const coverZoom = (width: number, height: number) =>
  Math.max(width, height) / Math.min(width, height);

/** The zooms a picture may have: from the whole picture (or filling, `cover`) to 4× filling. */
export function zoomRange(width: number, height: number, cover: boolean) {
  const fill = coverZoom(width, height);
  return { min: cover ? fill : 1, max: fill * MAX_OVER_COVER };
}

/** The picture's width and height, in frame widths. */
function pictureSize(width: number, height: number, zoom: number) {
  const long = Math.max(width, height);
  return { width: (width / long) * zoom, height: (height / long) * zoom };
}

/** The crop to start from: filling the frame, centred. */
export const startCrop = (width: number, height: number): Crop => ({
  zoom: coverZoom(width, height),
  x: 0,
  y: 0,
});

/** How far the picture's middle may go off the frame's at `zoom`, each way (0: none). */
export function centreFree(width: number, height: number, zoom: number) {
  const size = pictureSize(width, height, zoom);
  return { x: Math.abs(size.width - 1) / 2, y: Math.abs(size.height - 1) / 2 };
}

/** `crop` kept in its zoom range, the picture inside the frame or covering it. */
export function clampCrop(width: number, height: number, crop: Crop, cover: boolean): Crop {
  const range = zoomRange(width, height, cover);
  const zoom = clamp(crop.zoom, range.min, range.max);
  const free = centreFree(width, height, zoom);
  return { zoom, x: clamp(crop.x, -free.x, free.x), y: clamp(crop.y, -free.y, free.y) };
}

/** `crop` zoomed to `zoom` about a point of the frame (off its centre, in frame widths): it stays put. */
export function zoomCrop(
  width: number,
  height: number,
  crop: Crop,
  zoom: number,
  cover: boolean,
  at = { x: 0, y: 0 },
): Crop {
  const range = zoomRange(width, height, cover);
  const next = clamp(zoom, range.min, range.max);
  const scale = next / crop.zoom;
  return clampCrop(
    width,
    height,
    { zoom: next, x: at.x - (at.x - crop.x) * scale, y: at.y - (at.y - crop.y) * scale },
    cover,
  );
}

/** Where the picture lies in a frame `side` wide: left, top, width, height. */
export function pictureBox(width: number, height: number, crop: Crop, side: number) {
  const size = pictureSize(width, height, crop.zoom);
  return {
    left: side * (0.5 + crop.x - size.width / 2),
    top: side * (0.5 + crop.y - size.height / 2),
    width: side * size.width,
    height: side * size.height,
  };
}

/** The picture covers the whole frame: nothing of it is left see-through. */
export function coversFrame(width: number, height: number, crop: Crop) {
  const size = pictureSize(width, height, crop.zoom);
  // A hair's breadth short of the frame (rounding) still covers it.
  return size.width >= 1 - 1e-6 && size.height >= 1 - 1e-6;
}

/** A picked file as a decoded picture; refused when the browser can't read it. */
export async function loadPicture(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(t('Das geht nicht als Bild – bitte ein PNG, JPEG oder WebP.'));
  }
  return image;
}

/**
 * The part `crop` shows as a square, at most `maxSide` wide (no wider than the picture has pixels
 * for it): PNG (see-through kept) or JPEG (a photo that fills it).
 */
export async function drawCrop(
  image: HTMLImageElement,
  crop: Crop,
  maxSide: number,
  type: 'image/png' | 'image/jpeg',
): Promise<Blob> {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const side = Math.max(1, Math.min(maxSide, Math.round(Math.max(width, height) / crop.zoom)));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('Das Bild ließ sich nicht zeichnen.'));
  context.imageSmoothingQuality = 'high';
  const box = pictureBox(width, height, crop, side);
  context.drawImage(image, box.left, box.top, box.width, box.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92));
  if (!blob) throw new Error(t('Das Bild ließ sich nicht zeichnen.'));
  return blob;
}
