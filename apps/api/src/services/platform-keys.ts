import { and, eq, isNotNull, like, not, notInArray } from 'drizzle-orm';
import type { IntegrationKind } from '@slider/shared';
import type { Config } from '../config';
import { integrationKeys, workspaces, type IntegrationKeyRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { DEFAULT_ANTHROPIC_MODEL, keyHint } from './ai-providers';

/*
 * On a platform (eigen-platform, `config.platform`) every key is the platform's: the AI runs on
 * its model gateway with the office's own key, the keys of other services come in the
 * environment it gives (its console keeps them). They are the instance's keys `platform-<kind>`,
 * written anew at each start from the environment; no other key runs, and nobody enters one
 * (`integrations` refuses). A kind the environment does not give is not there.
 */

export const PLATFORM_KEY_PREFIX = 'platform-';
const PREFIX = PLATFORM_KEY_PREFIX;

export const platformKeyId = (kind: IntegrationKind) => `${PREFIX}${kind}`;

/** Who set them, as the settings show it. */
export const PLATFORM_KEY_NAME = 'Plattform';

type PlatformKey = Pick<
  IntegrationKeyRow,
  'kind' | 'provider' | 'apiKey' | 'baseUrl' | 'model' | 'quickModel'
> &
  Partial<Pick<IntegrationKeyRow, 'createModel'>>;

/** The keys the platform's environment gives – none off a platform. */
export function platformKeys(config: Config): PlatformKey[] {
  if (!config.platform) return [];
  const keys: PlatformKey[] = [];
  const gateway = config.aiGateway;
  if (gateway) {
    // A model name per role (eigen-platform#411): which model each is, the admin picks on the
    // platform – Office only asks by name. Spoken to as an OpenAI-compatible service
    // (`config.aiGateway`), `gateway` on its connection.
    keys.push({
      kind: 'ai',
      provider: 'custom',
      apiKey: gateway.key,
      baseUrl: gateway.url,
      model: gateway.model,
      createModel: gateway.createModel,
      quickModel: gateway.quickModel,
    });
    // Speech to text from the cell's speech model, same address and key: for recordings and
    // for speaking to the AI alike. Live words it does not give (no `live`, so no voice in calls).
    if (gateway.speechModel) {
      for (const kind of ['speech', 'voice'] as const) {
        keys.push({
          kind,
          provider: 'custom',
          apiKey: gateway.key,
          baseUrl: gateway.url,
          model: gateway.speechModel,
          quickModel: null,
        });
      }
    }
  }
  const photos = config.unsplash?.accessKey
    ? { provider: 'unsplash' as const, apiKey: config.unsplash.accessKey }
    : config.pexelsApiKey
      ? { provider: 'pexels' as const, apiKey: config.pexelsApiKey }
      : null;
  if (photos) keys.push({ kind: 'photos', ...photos, baseUrl: null, model: '', quickModel: null });
  if (config.bflApiKey) {
    keys.push({
      kind: 'images',
      provider: 'black-forest-labs',
      apiKey: config.bflApiKey,
      baseUrl: null,
      model: 'flux-2-pro',
      quickModel: null,
    });
  }
  return keys;
}

/**
 * Makes the keys what the platform gives: its keys written and active, those it no longer gives
 * removed, every other key – the instance's and the workspaces' – inactive (kept, to be set
 * active again off the platform). At the server's start: the environment changes only with a
 * restart.
 */
export async function syncPlatformKeys(deps: Pick<AppDeps, 'db' | 'config' | 'clock'>) {
  const theirs = like(integrationKeys.id, `${PREFIX}%`);
  // Off the platform its keys are no one's: its gateway is out of reach, its console gone.
  if (!deps.config.platform) {
    await deps.db.delete(integrationKeys).where(theirs);
    return;
  }
  const keys = platformKeys(deps.config);
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    // A workspace's key from before `integration_keys` (`moveOldKey` moves it on first use, which
    // never comes here): kept as its row, inactive like every other.
    const old = await tx
      .select()
      .from(workspaces)
      .where(isNotNull(workspaces.aiApiKey))
      .for('update');
    for (const workspace of old) {
      if (!workspace.aiApiKey) continue;
      await tx.insert(integrationKeys).values({
        id: crypto.randomUUID(),
        workspaceId: workspace.id,
        kind: 'ai',
        provider: 'anthropic',
        baseUrl: null,
        apiKey: workspace.aiApiKey,
        hint: keyHint(workspace.aiApiKey),
        model: DEFAULT_ANTHROPIC_MODEL,
        active: false,
        setById: workspace.aiKeySetById,
        setByName: workspace.aiKeySetByName,
        setAt: workspace.aiKeySetAt ?? now,
        error: workspace.aiKeyError,
      });
      await tx
        .update(workspaces)
        .set({
          aiApiKey: null,
          aiKeyHint: null,
          aiKeySetById: null,
          aiKeySetByName: null,
          aiKeySetAt: null,
          aiKeyError: null,
        })
        .where(eq(workspaces.id, workspace.id));
    }
    // Inactive first: one key of a kind is active at a time.
    await tx
      .update(integrationKeys)
      .set({ active: false })
      .where(and(not(theirs), eq(integrationKeys.active, true)));
    const ids = keys.map((key) => platformKeyId(key.kind));
    await tx
      .delete(integrationKeys)
      .where(ids.length ? and(theirs, notInArray(integrationKeys.id, ids)) : theirs);
    for (const key of keys) {
      const values = {
        ...key,
        hint: keyHint(key.apiKey),
        createModel: key.createModel ?? null,
        active: true,
        setById: null,
        setByName: PLATFORM_KEY_NAME,
        setAt: now,
        error: null,
      };
      await tx
        .insert(integrationKeys)
        .values({ id: platformKeyId(key.kind), workspaceId: null, ...values })
        .onConflictDoUpdate({ target: integrationKeys.id, set: values });
    }
  });
}

/** The platform's active key of a kind, or `null`: it gives none. */
export async function platformKey(
  deps: Pick<AppDeps, 'db'>,
  kind: IntegrationKind,
): Promise<IntegrationKeyRow | null> {
  const [row] = await deps.db
    .select()
    .from(integrationKeys)
    .where(and(eq(integrationKeys.id, platformKeyId(kind)), eq(integrationKeys.active, true)));
  return row ?? null;
}

/** The platform's keys, of one kind or all – what the instance's settings list on a platform. */
export async function platformKeyRows(
  deps: Pick<AppDeps, 'db'>,
  kind?: IntegrationKind,
): Promise<IntegrationKeyRow[]> {
  return deps.db
    .select()
    .from(integrationKeys)
    .where(
      and(
        like(integrationKeys.id, `${PREFIX}%`),
        kind ? eq(integrationKeys.kind, kind) : undefined,
      ),
    );
}
