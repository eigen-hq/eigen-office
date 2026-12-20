import { serve } from '@hono/node-server';
import { PRODUCT_NAME } from '@slider/shared';
import { eq } from 'drizzle-orm';
import { createApp } from './app';
import { BackgroundWork } from './background-work';
import { OidcClient } from './auth/oidc';
import { systemClock } from './clock';
import { dataPaths, loadBootConfig, loadConfig } from './config';
import { openDatabase } from './db/client';
import { syncPlatformKeys } from './services/platform-keys';
import { moveAgentChats } from './db/move-agent-chats';
import { GUARDED_EXIT_CODE, holdData } from './desktop-apps';
import { users } from './db/schema';
import { configurePdfJobs, stopPdfJobs, warmPdfWorker } from './import/pdf-jobs';
import { consoleLogger as log } from './logger';
import { createMailer } from './mail/mailer';
import {
  backfillContentEncryption,
  encryptedStores,
  setUpDataKey,
} from './services/content-encryption';
import { upsertUser } from './services/users';
import { devOwnerCompany } from './services/managed-accounts';
import { findUserByEmail } from './services/accounts';
import { retireFileConnections } from './services/retired-connections';
import { backfillPageNodes } from './services/cloud/pages-backfill';
import { placeOlderDecks } from './services/deck-places';
import { backfillDeckFilesBytes } from './services/workspace-storage';
import { ensurePersonalWorkspace } from './services/workspaces';
import { openBlobStores } from './storage/stores';
import type { AppDeps } from './deps';
import { sendDueMail, syncAllMail } from './services/mail';
import { sendDueScheduled } from './services/sender-scheduled';
import { wakeSnoozedMail } from './services/mail-snooze';
import { runDueCloudAgents, runWatchingCloudAgents } from './services/cloud-agents';
import { RetentionSweeper } from './services/retention';
import { DocumentLive } from './services/documents';
import { closeOpenPages } from './routes/documents';
import { adoptOldEnvNames } from './env-names';

async function main(): Promise<void> {
  // Old SLIDER_… names count as OFFICE_… (env-names.ts) – before anything reads the environment.
  const env = adoptOldEnvNames(process.env, (message) => console.warn(message));
  // Read first: killed during the start, the supervisor must not be taken for whoever comes after.
  const supervisor = process.ppid;
  // Data folder, database and secret come from the environment only; then the settings saved on
  // the setup page fill in what the environment leaves open, and the whole is validated.
  const boot = loadBootConfig(env);
  const { dbDir, blobsDir } = dataPaths(boot);
  const clock = systemClock;
  // The desktop's service: the database bears one process only. Held from before it is opened
  // until this process is gone – a second service on the same data ends here.
  if (env['OFFICE_GUARD_PORT'] && !(await holdData(Number(env['OFFICE_GUARD_PORT'])))) {
    log.error(
      `${PRODUCT_NAME} already runs on this data (port ${env['OFFICE_GUARD_PORT']} is taken), not starting a second time.`,
    );
    process.exit(GUARDED_EXIT_CODE);
  }
  // Self-hosting: a Postgres server when DATABASE_URL is set, else PGlite in the data folder.
  const database = await openDatabase(boot.hosting?.databaseUrl ?? dbDir);
  const { db } = database;
  // Content is encrypted at rest (BER-149); a key other than the data's stops the start here.
  const dataKey = await setUpDataKey(env, boot.dataDir, boot.env === 'production', db, log);
  // Agent chats from before they were Sender conversations (migration 0185): moved once.
  await moveAgentChats(db, log);
  const config = loadConfig(env);
  // The data folder, or with S3_* set a bucket – on eigen-platform the cell's (`needs.bucket`).
  // Recordings (BER-116) apart – `MEDIA_DIR` may point at any linked folder.
  const blobStores = await openBlobStores({
    blobsDir,
    mediaDir: config.media.dir,
    bucket: config.bucket,
    log,
  });
  const { storage, media } = encryptedStores(dataKey, blobStores);

  // Without a login (dev only), every request acts as the dev owner; see `auth/viewer`.
  // An account of the address that exists keeps its name (a checkout signed in before).
  const owner = config.auth.devLogin
    ? ((await findUserByEmail(db, config.devOwner.email.toLowerCase())) ??
      (await upsertUser(db, config.devOwner)))
    : null;
  if (owner) {
    // The desktop app keeps copies of the server's workspaces (`cloud-sync`); elsewhere the dev
    // owner is in the company workspace like everyone the provider signs in.
    if (config.desktop) await ensurePersonalWorkspace(db, owner.id, clock.now());
    else await devOwnerCompany({ db, clock, log }, owner.id);
    // The desktop app's one person runs their own instance: admin of it (AI keys, settings)
    // without the setup token, which only guards a server others can reach.
    if (config.desktop) {
      await db.update(users).set({ isInstanceAdmin: true }).where(eq(users.id, owner.id));
    }
    log.info(`No login configured – every visitor acts as ${owner.email} (AUTH_DEV_LOGIN).`);
  }
  const oidc = config.auth.oidc ? new OidcClient(config.auth.oidc, clock) : null;
  const mailer = createMailer(config.smtp, log, config.env);
  if (!config.smtp && config.env === 'development') {
    log.info('No SMTP configured – invitation mails are logged here instead of sent.');
  }

  // PDFs are read in worker threads, cut off after this long (plus a second per page).
  configurePdfJobs({ timeoutMs: config.pdfTimeoutMs });
  // … one of them started ahead, so the first thumbnail finds pdf.js loaded.
  warmPdfWorker();
  const background = new BackgroundWork();
  // Google Drive, OneDrive and Nextcloud are gone: their stored grants are revoked and deleted
  // once; Microsoft's and Google's mailboxes are marked signed out (their mails stay).
  retireFileConnections({ db, secret: config.secret, log }).catch((error: unknown) =>
    log.error('Retiring the Google and Microsoft connections failed', error),
  );
  // Decks from before storage counted per workspace (BER-151) get measured once.
  backfillDeckFilesBytes({ db, storage, log }).catch((error: unknown) =>
    log.error('Measuring the storage of older decks failed', error),
  );
  // Pages from before they belonged to „Seiten“ leave the files' lists once (`cloud_nodes.app`).
  backfillPageNodes({ db, storage, log }).catch((error: unknown) =>
    log.error('Marking older pages as pages failed', error),
  );
  // Files kept in the data folder before the bucket are copied into it, in the background.
  blobStores
    .settle({ db, log })
    .catch((error: unknown) => log.error('Moving the data folder into the bucket failed', error));
  // What was stored before encryption at rest gets sealed once, in the background.
  backfillContentEncryption({ db, stores: [storage, media], log }).catch((error: unknown) =>
    log.error('Encrypting content stored before encryption at rest failed', error),
  );

  const deps: AppDeps = {
    config,
    db,
    storage,
    media,
    clock,
    log,
    oidc,
    mailer,
    documentLive: new DocumentLive(),
    background,
    ownerId: owner?.id ?? null,
  };
  // On a platform its keys are the only ones (models through its gateway), as it gives them now.
  await syncPlatformKeys(deps);
  // Presentations and their folders from before Cloud get their place there, once.
  placeOlderDecks(deps)
    .then((count) => count > 0 && log.info(`${count} older presentations got their place`))
    .catch((error: unknown) => log.error('Placing older presentations failed', error));

  const app = createApp(deps);
  // Deletion deadlines (BER-143, BER-147): unused accounts and decks, old invites, sessions.
  const sweeper = new RetentionSweeper(deps);
  sweeper.start();
  // „Agenten“: orders that repeat are taken up when their time has come – looked at twice a minute.
  let agentsDue = false;
  const agentClock = setInterval(() => {
    if (agentsDue) return;
    agentsDue = true;
    void runDueCloudAgents(deps)
      .catch((error: unknown) => log.error('Running repeated cloud agent orders failed', error))
      .finally(() => {
        agentsDue = false;
      });
  }, 30_000);
  agentClock.unref?.();
  // What they watch is looked at every few seconds: an agent that waits 20 s for quiet starts
  // then, not half a minute later (one look at a time: `runWatchingCloudAgents`).
  const watchClock = setInterval(() => {
    void runWatchingCloudAgents(deps).catch((error: unknown) =>
      log.error('Looking where cloud agents watch failed', error),
    );
  }, 5_000);
  watchClock.unref?.();
  // Mail: every mailbox is read once a minute (one round at a time: `syncAllMail`).
  let mailDue = false;
  const mailClock = setInterval(() => {
    if (mailDue) return;
    mailDue = true;
    void syncAllMail(deps)
      .catch((error: unknown) => log.error('Reading the mailboxes failed', error))
      .finally(() => {
        mailDue = false;
      });
  }, 60_000);
  mailClock.unref?.();
  // The outbox: what is due goes out (one round at a time) – a mail waits `delay` seconds there.
  let outboxDue = false;
  const outboxClock = setInterval(() => {
    if (outboxDue) return;
    outboxDue = true;
    void sendDueMail(deps)
      .catch((error: unknown) => log.error('Sending the outbox failed', error))
      .finally(() => {
        outboxDue = false;
      });
  }, 3_000);
  outboxClock.unref?.();
  // „Später senden“: messages planned for now go out (one round at a time).
  let scheduledDue = false;
  const scheduledClock = setInterval(() => {
    if (scheduledDue) return;
    scheduledDue = true;
    void sendDueScheduled(deps)
      .catch((error: unknown) => log.error('Sending planned messages failed', error))
      .finally(() => {
        scheduledDue = false;
      });
  }, 5_000);
  scheduledClock.unref?.();
  // „Später“: mails whose time has come back in the Posteingang (one round at a time).
  let wakeDue = false;
  const wakeClock = setInterval(() => {
    if (wakeDue) return;
    wakeDue = true;
    void wakeSnoozedMail(deps)
      .catch((error: unknown) => log.error('Waking mails put off failed', error))
      .finally(() => {
        wakeDue = false;
      });
  }, 15_000);
  wakeClock.unref?.();
  const server = serve(
    { fetch: app.fetch, port: config.port, ...(config.host && { hostname: config.host }) },
    (info) => {
      log.info(
        `${PRODUCT_NAME} API listening on http://${config.host ?? 'localhost'}:${info.port} (data: ${config.dataDir}, media: ${config.media.dir})`,
      );
    },
  );

  let shuttingDown = false;
  function shutdown(signal: string, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`${signal} received, shutting down…`);
    sweeper.stop();
    clearInterval(agentClock);
    clearInterval(watchClock);
    clearInterval(mailClock);
    clearInterval(outboxClock);
    clearInterval(scheduledClock);
    stopPdfJobs();
    // Open pages: what was typed into their files, their shared documents kept.
    const pages = closeOpenPages().catch((error: unknown) =>
      log.error('Could not write the open pages', error),
    );
    let exiting = false;
    const exit = async () => {
      if (exiting) return;
      exiting = true;
      // PGlite must be closed cleanly or it runs crash recovery on the next start – after the
      // work behind answers that still writes to it – but never wait for it forever.
      await Promise.race([
        Promise.all([pages, background.idle()])
          .then(() => database.close())
          .catch((error: unknown) => log.error('Closing the database failed', error)),
        new Promise((resolve) => setTimeout(resolve, 3_000).unref()),
      ]);
      process.exit(exitCode);
    };
    server.close(() => void exit());
    // Idle keep-alive connections would hold `close` back; running requests may finish.
    if ('closeIdleConnections' in server) server.closeIdleConnections();
    // Connections that became idle since (the closed streams), then whatever still hangs.
    setTimeout(() => {
      if ('closeIdleConnections' in server) server.closeIdleConnections();
    }, 200).unref();
    setTimeout(() => {
      if ('closeAllConnections' in server) server.closeAllConnections();
      void exit();
    }, 5_000).unref();
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  // The desktop's service (desktop/service.mjs): its supervisor ends it when no app is left and
  // is the process the apps know. With that one gone – killed alone – nothing would end this.
  if (env['OFFICE_APPS_DIR']) {
    setInterval(() => {
      if (process.ppid !== supervisor) shutdown('Supervisor gone');
    }, 5_000).unref();
  }
}

main().catch((error: unknown) => {
  log.error(`Failed to start the ${PRODUCT_NAME} API`, error);
  process.exit(1);
});
