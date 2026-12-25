import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { create } from 'fontkitten';
import type { InstalledFont } from '@slider/shared';

/*
 * The fonts installed on the server („Bibliothek“ › „Fonts“): in the Docker image the system's
 * (`Dockerfile`: the office fonts and `fonts/google`), on a computer without such a folder (macOS)
 * the repo's `fonts/google`, which the image installs.
 */

const SYSTEM_FONTS = '/usr/share/fonts';
const REPO_FONTS = fileURLToPath(new URL('../../../../fonts', import.meta.url));

interface Fonts {
  list: InstalledFont[];
  /** Where each listed file lies, by its name: only these are served. */
  paths: ReadonlyMap<string, string>;
}

/** The style drawn for a family: „Name-Regular“, else „Name“, else the first there is. */
const plainOf = (files: readonly string[]) =>
  files.find((file) => /-(Regular|Book|Roman)\.[^.]+$/i.test(file)) ??
  files.find((file) => !path.basename(file).includes('-')) ??
  files[0];

async function read(): Promise<Fonts> {
  const root = existsSync(SYSTEM_FONTS) ? SYSTEM_FONTS : REPO_FONTS;
  const found = await readdir(root, { recursive: true }).catch(() => []);
  // A family's styles are files beside each other: „Lato-Bold.ttf“, „Lato-Regular.ttf“.
  const families = new Map<string, string[]>();
  for (const file of found.filter((each) => /\.(ttf|otf)$/i.test(each)).sort()) {
    const stem = file.replace(/\.[^.]+$/, '').replace(/-[^-/]*$/, '');
    families.set(stem, [...(families.get(stem) ?? []), file]);
  }
  const list: InstalledFont[] = [];
  const paths = new Map<string, string>();
  for (const files of families.values()) {
    const plain = plainOf(files);
    if (!plain) continue;
    const at = path.join(root, plain);
    try {
      const font = create(await readFile(at));
      // A collection of several has no one name.
      if (!('familyName' in font) || !font.familyName) continue;
      const file = path.basename(plain);
      list.push({ family: font.familyName, styles: files.length, file });
      paths.set(file, at);
    } catch {
      // Not readable as a font: not listed.
    }
  }
  list.sort((a, b) => a.family.localeCompare(b.family, 'de'));
  return { list, paths };
}

/** Read once: what is installed changes only with the server itself. */
let known: Promise<Fonts> | undefined;
const fonts = () => (known ??= read());

export const listInstalledFonts = async (): Promise<InstalledFont[]> => (await fonts()).list;

/** A listed font's file; `null` when it is none of them. */
export async function installedFontFile(file: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const at = (await fonts()).paths.get(file);
  return at ? new Uint8Array(await readFile(at)) : null;
}
