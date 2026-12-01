/**
 * The decks Phase 0 measures (docs/plan-eigenes-format.md): Slider's templates, LibreOffice's own
 * templates (another maker's ODP), the ODP test fixtures and the ODP decks of the local database
 * (newest revision, read from a fresh copy – never the live one). Used by `census.ts`, `golden.ts`
 * and `cross-browser.ts`.
 *
 * `CORPUS_ONLY=templates,fixtures,…` narrows it; `CORPUS_DB=<dir>` reads an existing copy.
 */
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type CorpusGroup = 'templates' | 'libreoffice' | 'fixtures' | 'decks';
export type CorpusFile = { group: CorpusGroup; name: string; bytes: Uint8Array };

const root = path.resolve(import.meta.dirname, '../../..');
const LIBREOFFICE_TEMPLATES =
  '/Applications/LibreOffice.app/Contents/Resources/template/common/presnt';

async function filesIn(dir: string, ext: RegExp, group: CorpusGroup): Promise<CorpusFile[]> {
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter((name) => ext.test(name)).sort();
  return Promise.all(
    names.map(async (name) => ({
      group,
      name: name.replace(ext, ''),
      bytes: new Uint8Array(await readFile(path.join(dir, name))),
    })),
  );
}

/** The ODP decks of the local database, newest revision each (deleted ones and PDFs left out). */
async function databaseDecks(): Promise<CorpusFile[]> {
  const dataDir = path.join(root, 'apps/api/.data');
  if (!existsSync(path.join(dataDir, 'db'))) return [];
  let dbDir = process.env.CORPUS_DB;
  let copy: string | undefined;
  if (!dbDir) {
    copy = await mkdtemp(path.join(os.tmpdir(), 'slider-corpus-'));
    dbDir = path.join(copy, 'db');
    await cp(path.join(dataDir, 'db'), dbDir, { recursive: true });
  }
  const { PGlite } = await import('../../api/node_modules/@electric-sql/pglite');
  const { loadDataKey } = await import('../../api/src/crypto/data-key');
  const { openBlob } = await import('../../api/src/storage/encrypted-blob-storage');
  const { openText } = await import('../../api/src/crypto/content-crypto');
  const db = new PGlite(dbDir);
  // `file_key` once the PowerPoint schema patch is in (plan-gates, Aufräumen B), `pptx_key` before.
  const named = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_name = 'revisions' and column_name in ('file_key', 'pptx_key')`,
  );
  const column = named.rows.some((row) => row.column_name === 'file_key') ? 'file_key' : 'pptx_key';
  const rows = await db.query<{ key: string; title: string }>(`
    select r.${column} as key, d.title from decks d
    join lateral (
      select ${column} from revisions where deck_id = d.id order by number desc limit 1
    ) r on true
    where r.${column} like '%.odp' and d.deleted_at is null
    order by d.title`);
  await db.close();
  if (copy) await rm(copy, { recursive: true, force: true });
  const key = loadDataKey(process.env, dataDir).key;
  const title = (sealed: string, index: number) => {
    try {
      return openText(sealed, 'decks.title', key).slice(0, 40) || `Deck ${index + 1}`;
    } catch {
      return `Deck ${index + 1}`;
    }
  };
  const decks: CorpusFile[] = [];
  const seen = new Map<string, number>();
  for (const [index, row] of rows.rows.entries()) {
    const file = path.join(dataDir, 'blobs', row.key);
    if (!existsSync(file)) continue;
    const bytes = openBlob(new Uint8Array(await readFile(file)), key, row.key);
    // Titles repeat („Neue Präsentation“): the second and later get a number.
    const name = title(row.title, index);
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    decks.push({ group: 'decks', name: count > 1 ? `${name} ${count}` : name, bytes });
  }
  return decks;
}

export async function loadCorpus(): Promise<CorpusFile[]> {
  const only = process.env.CORPUS_ONLY?.split(',');
  const wanted = (group: CorpusGroup) => !only || only.includes(group);
  return [
    ...(wanted('templates')
      ? await filesIn(path.join(root, 'packages/templates/library'), /\.otp$/, 'templates')
      : []),
    ...(wanted('libreoffice') ? await filesIn(LIBREOFFICE_TEMPLATES, /\.otp$/, 'libreoffice') : []),
    ...(wanted('fixtures')
      ? await filesIn(path.join(root, 'packages/odp/test/fixtures'), /\.odp$/, 'fixtures')
      : []),
    ...(wanted('decks') ? await databaseDecks() : []),
  ];
}
