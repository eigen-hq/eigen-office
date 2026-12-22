import { createHash } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import type { AgentAvatarStyle } from '@slider/shared';
import { agentAvatar, personAvatar } from '@slider/shared/avatars';
import type { AppDeps } from '../deps';
import { loadImage } from '../import/load-image';
import { fileUrl } from '../storage/file-urls';

/*
 * The generated avatars as pictures, for what shows no SVG and runs no page of ours: a push while
 * no tab is open (`pushNew`). The same ones the app draws (`@slider/shared/avatars`).
 */

/** Width and height of a drawn avatar. */
const SIDE = 192;

/**
 * An SVG as the canvas (Skia) reads it: `<use>` by `xlink:href` only, and no colour with its
 * opacity in it (`#ffffff8f`) – else the picture comes out as its ground alone.
 */
export const forSkia = (svg: string): string =>
  svg
    .replace(
      '<svg ',
      `<svg width="${SIDE}" height="${SIDE}" xmlns:xlink="http://www.w3.org/1999/xlink" `,
    )
    .replace(/ href="#/g, ' xlink:href="#')
    .replace(
      / (fill|stroke)="(#[\da-f]{6})([\da-f]{2})"/gi,
      (_, paint: string, colour: string, alpha: string) =>
        ` ${paint}="${colour}" ${paint}-opacity="${(parseInt(alpha, 16) / 255).toFixed(3)}"`,
    );

/** Being drawn right now, by key: several messages at once wait for the same one. */
const drawing = new Map<string, Promise<void>>();

async function draw({ storage }: Pick<AppDeps, 'storage'>, key: string, svg: string) {
  if ((await storage.size(key)) !== null) return;
  const image = await loadImage(new TextEncoder().encode(forSkia(svg)));
  const canvas = createCanvas(SIDE, SIDE);
  canvas.getContext('2d').drawImage(image, 0, 0, SIDE, SIDE);
  await storage.put(key, new Uint8Array(await canvas.encode('png')));
}

/** The avatar as a PNG behind a signed link – drawn once, kept by what it shows. */
async function linkTo(deps: Pick<AppDeps, 'storage'>, svg: string): Promise<string> {
  const key = `avatars/${createHash('sha256').update(svg).digest('hex')}.png`;
  let drawn = drawing.get(key);
  if (!drawn) {
    drawn = draw(deps, key, svg).finally(() => drawing.delete(key));
    drawing.set(key, drawn);
  }
  await drawn;
  return fileUrl(key);
}

/** The avatar of a person who chose no picture. */
export const personAvatarUrl = (deps: Pick<AppDeps, 'storage'>, name: string): Promise<string> =>
  linkTo(deps, personAvatar(name).toString());

/** An agent's picture in its workspace's style. */
export const agentAvatarUrl = (
  deps: Pick<AppDeps, 'storage'>,
  agentId: string,
  style: AgentAvatarStyle,
): Promise<string> => linkTo(deps, agentAvatar(agentId, style).toString());
