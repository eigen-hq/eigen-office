import { and, asc, eq, or } from 'drizzle-orm';
import { BackgroundWork } from '../background-work';
import { systemClock } from '../clock';
import { dataPaths, loadConfig } from '../config';
import type { AppDeps } from '../deps';
import { adoptOldEnvNames } from '../env-names';
import { consoleLogger as log } from '../logger';
import { createMailer } from '../mail/mailer';
import { encryptedStores, setUpDataKey } from '../services/content-encryption';
import { DocumentLive } from '../services/documents';
import { openBlobStores } from '../storage/stores';
import { openDatabase } from './client';
import { users, workspaceMembers, workspaces } from './schema';

/**
 * What the demo scripts (`seed-*.ts`) work with: the API's database and stores, the dev owner and
 * their workspace – the one named by `--workspace <id|name>`, else their first.
 */
export async function seedSetup() {
  const env = adoptOldEnvNames(process.env, () => {});
  const config = loadConfig(env);
  const { dbDir, blobsDir } = dataPaths(config);
  const database = await openDatabase(config.hosting?.databaseUrl ?? dbDir);
  const { db } = database;
  // What they write is sealed with the instance's data key, as the API seals it.
  const dataKey = await setUpDataKey(env, config.dataDir, config.env === 'production', db, log);
  const blobStores = await openBlobStores({
    blobsDir,
    mediaDir: config.media.dir,
    bucket: config.bucket,
    log,
  });
  const { storage, media } = encryptedStores(dataKey, blobStores);
  const deps: AppDeps = {
    config,
    db,
    storage,
    media,
    clock: systemClock,
    log,
    oidc: null,
    mailer: createMailer(config.smtp, log, config.env),
    documentLive: new DocumentLive(),
    background: new BackgroundWork(),
    ownerId: null,
  };

  const [owner] = await db.select().from(users).where(eq(users.email, config.devOwner.email));
  if (!owner) throw new Error(`No user ${config.devOwner.email} – start the API once first.`);
  const at = process.argv.indexOf('--workspace');
  const asked = at > 0 ? (process.argv[at + 1] ?? '') : null;
  const [workspace] = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(
        eq(workspaceMembers.userId, owner.id),
        ...(asked !== null ? [or(eq(workspaces.id, asked), eq(workspaces.name, asked))] : []),
      ),
    )
    .orderBy(asc(workspaceMembers.createdAt))
    .limit(1);
  if (!workspace) throw new Error(`${config.devOwner.email} is in no such workspace.`);
  return { deps, db, owner, workspace, close: () => database.close() };
}
