import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const MIGRATIONS_DIR = fileURLToPath(new URL('../drizzle', import.meta.url));

let clients: PGlite[] = [];
let tmps: string[] = [];
afterEach(async () => {
  for (const client of clients) await client.close();
  for (const tmp of tmps) await rm(tmp, { recursive: true, force: true });
  clients = [];
  tmps = [];
});

/** The migrations folder as it was before `tag` (journal cut before that migration). */
async function migrationsBefore(tag: string): Promise<string> {
  const tmp = await mkdtemp(path.join(tmpdir(), 'slider-migrations-'));
  tmps.push(tmp);
  await cp(MIGRATIONS_DIR, tmp, { recursive: true });
  const journalPath = path.join(tmp, 'meta', '_journal.json');
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
    entries: { tag: string }[];
  };
  const cut = journal.entries.findIndex((entry) => entry.tag === tag);
  expect(cut).toBeGreaterThan(0);
  journal.entries = journal.entries.slice(0, cut);
  await writeFile(journalPath, JSON.stringify(journal));
  return tmp;
}

/** A database migrated up to before `tag`, filled by `seed`, then migrated to the latest. */
async function upgraded(tag: string, seed: string): Promise<PGlite> {
  const client = new PGlite();
  clients.push(client);
  const db = drizzle({ client });
  await migrate(db, { migrationsFolder: await migrationsBefore(tag) });
  await client.exec(seed);
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return client;
}

describe('data migrations', () => {
  it('stand in the journal in the order they are applied, two known ones aside', async () => {
    // Drizzle applies only migrations whose `when` lies above the last one applied before the run:
    // a lower one is skipped without an error on a database that has a later one already. 0126 and
    // 0160 came in one release with everything around them (applied there); databases that took
    // their neighbours before them – development ones – miss 0160's column, which 0162 adds again.
    const { entries } = JSON.parse(
      await readFile(path.join(MIGRATIONS_DIR, 'meta', '_journal.json'), 'utf8'),
    ) as { entries: { tag: string; when: number }[] };
    const backwards = entries
      .filter((entry, i) => i > 0 && entry.when <= entries[i - 1]!.when)
      .map((entry) => entry.tag);
    expect(backwards).toEqual(['0126_reader', '0160_agent_named']);
  });

  it('drop PowerPoint decks (0206)', async () => {
    {
      // PowerPoint out: its decks go – trashed ones too – with their invites and files in Cloud;
      // a deck that has an ODP or PDF stays. Comments from a file and designs read from one go.
      const client = await upgraded(
        '0206_powerpoint_out',
        `
        INSERT INTO users (id, name, email, color) VALUES ('u1', 'Anna', 'anna@firma.de', 'red');
        INSERT INTO workspaces (id, name, slug) VALUES ('w1', 'Firma', 'firma');
        INSERT INTO cloud_nodes (id, workspace_id, kind, name) VALUES
          ('n-pptx', 'w1', 'file', 'Alt.pptx'), ('n-odp', 'w1', 'file', 'Neu.odp'),
          ('n-plain', 'w1', 'file', 'Liegt.pptx');
        INSERT INTO decks (id, owner_id, workspace_id, title, file_name, source, import_state, cloud_node_id, deleted_at) VALUES
          ('d-pptx', 'u1', 'w1', 'Alt', 'Alt.pptx', 'upload', '{}', 'n-pptx', NULL),
          ('d-trashed', 'u1', 'w1', 'Weg', 'Weg.pptx', 'url', '{}', NULL, now()),
          ('d-odp', 'u1', 'w1', 'Neu', 'Neu.pptx', 'upload', '{}', 'n-odp', NULL),
          ('d-pdf', 'u1', 'w1', 'PDF', 'PDF.pdf', 'upload', '{}', NULL, NULL),
          ('d-demo', 'u1', 'w1', 'Demo', 'Demo.odp', 'upload', '{}', NULL, NULL);
        INSERT INTO revisions (id, deck_id, number, pptx_key) VALUES
          ('r1', 'd-pptx', 1, 'decks/d-pptx/r1/source.pptx'),
          ('r2', 'd-trashed', 1, 'decks/d-trashed/r2/source.pptx'),
          ('r3', 'd-odp', 1, 'decks/d-odp/r3/source.pptx'),
          ('r4', 'd-odp', 2, 'decks/d-odp/r4/source.odp'),
          ('r5', 'd-pdf', 1, 'decks/d-pdf/r5/source.pdf'),
          ('r6', 'd-demo', 1, NULL);
        INSERT INTO workspace_invites (id, workspace_id, role, token_hash, expires_at, deck_id) VALUES
          ('i-deck', 'w1', 'viewer', 'h1', now() + interval '1 day', 'd-pptx'),
          ('i-plain', 'w1', 'member', 'h2', now() + interval '1 day', NULL),
          ('i-odp', 'w1', 'viewer', 'h3', now() + interval '1 day', 'd-odp');
        INSERT INTO slides (id, deck_id) VALUES ('s1', 'd-odp');
        INSERT INTO slide_versions (id, slide_id, revision_id, position, pptx_sld_id, image_key, thumbnail_key, aspect_ratio)
          VALUES ('v1', 's1', 'r4', 0, 256, 'a', 'b', 1.7);
        INSERT INTO comments (id, deck_id, author, body, anchor, source, parent_id) VALUES
          ('c-file', 'd-odp', '{}', 'x', '{"type":"slide"}', 'pptx', NULL),
          ('c-reply', 'd-odp', '{}', 'y', '{"type":"slide"}', 'app', 'c-file'),
          ('c-app', 'd-odp', '{}', 'z', '{"type":"slide"}', 'app', NULL);
        INSERT INTO deleted_pptx_comments (deck_id, external_id) VALUES ('d-odp', '{A}');
        INSERT INTO workspace_masters (id, workspace_id, name, format, file_key, size_bytes, aspect_ratio, layouts) VALUES
          ('m-pptx', 'w1', 'Alt', 'pptx', 'k.potx', 1, 1.7, '[]'),
          ('m-odp', 'w1', 'Neu', 'odp', 'k.otp', 1, 1.7, '[]');
      `,
      );
      const ids = async (table: string) =>
        (await client.query<{ id: string }>(`SELECT id FROM ${table} ORDER BY id`)).rows.map(
          (row) => row.id,
        );
      expect(await ids('decks')).toEqual(['d-demo', 'd-odp', 'd-pdf']);
      expect(await ids('workspace_invites')).toEqual(['i-odp', 'i-plain']);
      expect(await ids('cloud_nodes')).toEqual(['n-odp', 'n-plain']);
      expect(await ids('comments')).toEqual(['c-app']);
      expect(await ids('workspace_masters')).toEqual(['m-odp']);
      const files = await client.query<{ file_key: string | null }>(
        `SELECT file_key FROM revisions WHERE deck_id = 'd-pdf'`,
      );
      expect(files.rows).toEqual([{ file_key: 'decks/d-pdf/r5/source.pdf' }]);
      const gone = await client.query<{ name: string | null }>(
        `SELECT to_regclass('deleted_pptx_comments')::text AS name`,
      );
      expect(gone.rows).toEqual([{ name: null }]);
      const columns = await client.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE column_name LIKE 'pptx_%'`,
      );
      expect(columns.rows).toEqual([]);
    }
  });
});
