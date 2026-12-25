import { and, desc, eq, isNull, ne, or } from 'drizzle-orm';
import {
  isSpeechKind,
  SERVER_PROVIDER,
  type WorkspaceAiFeature,
  type CallModel,
  type IntegrationKind,
} from '@slider/shared';
import { instanceSettings, integrationKeys, type IntegrationKeyRow } from '../db/schema';
import { aiOn } from '../config';
import type { AppDeps } from '../deps';
import { sha256Hex } from '../import/common';
import {
  DEFAULT_ANTHROPIC_MODEL,
  keyHint,
  listLiveModels,
  quickModelOf,
  recommendedModel,
  type AiConnection,
  type AiUsageReport,
} from './ai-providers';
import { usageMeter } from './ai-usage';
import { PLATFORM_KEY_PREFIX, platformKey } from './platform-keys';

/*
 * Which key an integration runs on – the same for every workspace, nobody picks one in Office: on
 * eigen-platform its keys (`platform-keys`), off it (dev) the keys the server's environment names
 * (`ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `BFL_API_KEY`, `SPEECH_URL`), taken over as the
 * instance's. Keys a workspace stored once, and the instance's rules for them, rest unread in
 * `integration_keys` and `instance_settings`.
 */

/**
 * The instance's active key of a kind – the one every workspace's requests of it run on,
 * whatever features are on: those ask by their name below (`workspaceAiConnection` …).
 */
export async function effectiveKey(
  deps: AppDeps,
  kind: IntegrationKind,
): Promise<IntegrationKeyRow | null> {
  // The platform's key for everyone, or none: nobody else's runs.
  if (deps.config.platform) return platformKey(deps, kind);
  await importEnvKeys(deps, kind);
  if (kind === 'live') {
    // The environment names no live key: it is adopted from its Mistral voice/speech ones.
    await importEnvKeys(deps, 'voice');
    await importEnvKeys(deps, 'speech');
    await adoptLiveKey(deps);
  }
  const [row] = await deps.db
    .select()
    .from(integrationKeys)
    .where(
      and(
        isNull(integrationKeys.workspaceId),
        eq(integrationKeys.kind, kind),
        eq(integrationKeys.active, true),
      ),
    );
  return row ?? null;
}

/** What asks for a connection, one name at least: it is on while any of them is. */
type Features = readonly [WorkspaceAiFeature, ...WorkspaceAiFeature[]];

/** Why a workspace has nothing of a kind to run on (German) – a statement, nothing to set up here. */
const MISSING = {
  ai: 'In diesem Workspace gibt es keine KI.',
  speech: 'Sprache zu Text gibt es in diesem Workspace nicht.',
  images: 'Bildgenerierung gibt es in diesem Workspace nicht.',
} as const;

/** `keyId`: the key it runs on. */
type WorkspaceConnection =
  { connection: AiConnection; keyId: string; error: null } | { connection: null; error: string };

/**
 * The key a workspace's request of a kind runs on, with its id – or why there is none. A key the
 * service refused stays the answer – its error, not quietly another.
 */
async function workspaceConnection(
  deps: AppDeps,
  workspaceId: string,
  kind: 'ai' | 'speech' | 'images',
  features: readonly WorkspaceAiFeature[],
): Promise<WorkspaceConnection> {
  const row = aiOn(deps.config, ...features) ? await effectiveKey(deps, kind) : null;
  if (!row) return { connection: null, error: MISSING[kind] };
  return usableConnection(deps, workspaceId, row);
}

/** The key as the workspace's connection – or why it may not run: the service refused it. */
function usableConnection(
  deps: AppDeps,
  workspaceId: string,
  row: IntegrationKeyRow,
): WorkspaceConnection {
  if (row.error) return { connection: null, error: row.error };
  return connectionOf(row, { deps, workspaceId });
}

/** The key as a connection – told to write down what each request used, for whom it runs. */
function connectionOf(
  row: IntegrationKeyRow,
  usage?: { deps: AppDeps; workspaceId: string },
): WorkspaceConnection {
  return {
    connection: {
      provider: row.provider as AiConnection['provider'],
      apiKey: row.apiKey,
      baseUrl: row.baseUrl,
      model: row.model,
      ...(row.kind === 'ai' && { quickModel: row.quickModel }),
      instance: row.workspaceId === null,
      // The platform's model gateway: AI and speech to text (pictures are a service's key the
      // platform hands on).
      ...((row.kind === 'ai' || isSpeechKind(row.kind)) &&
        row.id.startsWith(PLATFORM_KEY_PREFIX) && { gateway: true }),
      ...(usage && {
        meter: usageMeter(usage.deps, {
          workspaceId: usage.workspaceId,
          keyId: row.id,
          instanceKey: row.workspaceId === null,
          provider: row.provider,
        }),
      }),
    },
    keyId: row.id,
    error: null,
  };
}

/**
 * What the AI does for a workspace, each on its own model of the same key (on the platform: a
 * name per role, `AI_GATEWAY_*_MODEL`):
 * `review` – reviews, comments, changes asked of it, everything until now; `create` – creating a
 * deck („Präsentation erstellen“).
 *
 * Quick requests („Schnelle Aufträge“: the voice router, plain changes from comments, thread
 * summaries) are no purpose of their own: either connection carries the key's `quickModel`, and `runToolCall` asks it through
 * `quickModelOf` – unset, Haiku on an Anthropic key, else the connection's `model` (no quicker one).
 */
type AiPurpose = 'review' | 'create';

/**
 * The key for a workspace's AI request, with its id – or why there is none (German). `create`:
 * on the model set to create decks on (else the key's one model), every request it makes
 * written down as `create` – whatever feature the call itself names.
 */
export async function aiConnectionFor(
  deps: AppDeps,
  workspaceId: string,
  feature: WorkspaceAiFeature,
  purpose: AiPurpose = 'review',
): Promise<WorkspaceConnection> {
  const row = aiOn(deps.config, feature) ? await effectiveKey(deps, 'ai') : null;
  if (!row) return { connection: null, error: MISSING.ai };
  const usable = usableConnection(deps, workspaceId, row);
  if (purpose === 'review' || !usable.connection) return usable;
  const { meter } = usable.connection;
  return {
    ...usable,
    connection: {
      ...usable.connection,
      model: row.createModel || row.model,
      ...(meter && {
        meter: (report: AiUsageReport) => meter({ ...report, feature: 'create' }),
      }),
    },
  };
}

/**
 * The key for a call's agent's Cloud agent turn (`CallModel`): on the model picked for it – the
 * review model, the one decks are created on, or the quick one – its usage written down as the
 * request's own (only the model changes).
 */
export async function callModelConnection(
  deps: AppDeps,
  workspaceId: string,
  role: CallModel = 'review',
): Promise<WorkspaceConnection> {
  const row = aiOn(deps.config, 'agents') ? await effectiveKey(deps, 'ai') : null;
  if (!row) return { connection: null, error: MISSING.ai };
  const usable = usableConnection(deps, workspaceId, row);
  if (role === 'review' || !usable.connection) return usable;
  const model = role === 'create' ? row.createModel || row.model : quickModelOf(usable.connection);
  return { ...usable, connection: { ...usable.connection, model } };
}

/** The key for a feature's AI request in a workspace – or why there is none, the feature off too. */
export const workspaceAiConnection = (
  deps: AppDeps,
  workspaceId: string,
  feature: WorkspaceAiFeature,
) => aiConnectionFor(deps, workspaceId, feature);

/** Where a workspace's recordings become text – or why nowhere (German). */
export const workspaceSpeechConnection = (
  deps: AppDeps,
  workspaceId: string,
  ...features: Features
) => workspaceConnection(deps, workspaceId, 'speech', features);

/**
 * Speech to text for speaking to the AI, where every second counts: its own kind (`voice`) –
 * usually a service's key, while recordings stay on a self-hosted Whisper; without one, the key
 * recordings use. A refused `voice` key stays the answer.
 */
export async function workspaceVoiceConnection(
  deps: AppDeps,
  workspaceId: string,
  ...features: Features
): Promise<WorkspaceConnection> {
  const row = aiOn(deps.config, ...features) ? await effectiveKey(deps, 'voice') : null;
  if (!row) return workspaceSpeechConnection(deps, workspaceId, ...features);
  return usableConnection(deps, workspaceId, row);
}

/**
 * Where the words are shown live as they are spoken (`live`) – `null` without a key, with one
 * the service refused: then only what `voice` heard of the pieces is shown.
 */
export async function workspaceLiveConnection(
  deps: AppDeps,
  workspaceId: string,
  ...features: Features
): Promise<{ connection: AiConnection; keyId: string } | null> {
  const row = aiOn(deps.config, ...features) ? await effectiveKey(deps, 'live') : null;
  if (!row) return null;
  const usable = usableConnection(deps, workspaceId, row);
  return usable.connection ? { connection: usable.connection, keyId: usable.keyId } : null;
}

/** Who generates a workspace's pictures – or why nobody (German). */
export const workspaceImageConnection = (
  deps: AppDeps,
  workspaceId: string,
  ...features: Features
) => workspaceConnection(deps, workspaceId, 'images', features);

/** Remembers that the service refused the key: its requests answer with why, not quietly another. */
export async function markKeyRefused(deps: AppDeps, keyId: string, problem: string): Promise<void> {
  // The platform's keys stay: nothing here could set them right again, it keeps them.
  if (keyId.startsWith(PLATFORM_KEY_PREFIX)) return;
  await deps.db
    .update(integrationKeys)
    .set({ error: problem })
    .where(eq(integrationKeys.id, keyId));
}

/** What the environment names of a key: the key, where the service answers, its model. */
interface EnvKey {
  apiKey: string;
  baseUrl: string | null;
  model: string;
}

/**
 * Keys the server's environment names, each taken over as one of the instance's keys. Beside the
 * instance's settings, per variable, the hash of the value taken over last.
 */
const ENV_KEYS: {
  setting: string;
  kind: IntegrationKind;
  provider: IntegrationKeyRow['provider'];
  value: (deps: AppDeps) => EnvKey | null;
}[] = [
  {
    setting: 'INTEGRATION_ENV_ANTHROPIC',
    kind: 'ai',
    provider: 'anthropic',
    value: (deps) => {
      const apiKey = deps.config.anthropicApiKey;
      return apiKey ? { apiKey, baseUrl: null, model: DEFAULT_ANTHROPIC_MODEL } : null;
    },
  },
  // Mistral for the spoken pieces and voice (its live words are adopted from these, `adoptLiveKey`).
  ...(['speech', 'voice'] as const).map((kind) => ({
    setting: `INTEGRATION_ENV_MISTRAL_${kind.toUpperCase()}`,
    kind,
    provider: 'mistral' as const,
    value: (deps: AppDeps) => {
      const apiKey = deps.config.mistralApiKey;
      return apiKey ? { apiKey, baseUrl: null, model: 'voxtral-mini-latest' } : null;
    },
  })),
  {
    setting: 'INTEGRATION_ENV_BFL',
    kind: 'images',
    provider: 'black-forest-labs',
    value: (deps) => {
      const apiKey = deps.config.bflApiKey;
      return apiKey ? { apiKey, baseUrl: null, model: 'flux-2-pro' } : null;
    },
  },
  {
    // Speech to text from a Whisper service (`SPEECH_URL`): no key, its address and model.
    setting: 'INTEGRATION_ENV_SPEECH',
    kind: 'speech',
    provider: SERVER_PROVIDER,
    value: (deps) => {
      const server = deps.config.speech;
      return server
        ? { apiKey: '', baseUrl: server.url.replace(/\/+$/, ''), model: server.model }
        : null;
    },
  },
];

const ENV_KEY_NAME = 'Umgebung des Servers (.env)';

/**
 * The keys of the server's environment (`ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `BFL_API_KEY`,
 * `SPEECH_URL`) become keys of the instance – active unless another of their kind is. Each value
 * is taken over once: a key removed (by hand, in the database) stays removed until the environment
 * names another. Another value replaces the key the
 * environment named before (active where that one was), and the `live` key taken over from it
 * follows – an old key the service refuses never stays in the way of the new one.
 */
async function importEnvKeys(deps: AppDeps, kind?: IntegrationKind): Promise<void> {
  for (const env of ENV_KEYS) {
    if (kind && env.kind !== kind) continue;
    const named = env.value(deps);
    if (!named) continue;
    const { apiKey, baseUrl, model } = named;
    // Before the address counted, only the key was hashed: a key keeps its hash.
    const hash = sha256Hex(baseUrl === null ? apiKey : `${apiKey}|${baseUrl}|${model}`);
    if (importedEnvKeys.has(`${env.setting}|${hash}`)) continue;
    await deps.db.transaction(async (tx) => {
      // Claimed first: two requests at once take it over once.
      const claimed = await tx
        .insert(instanceSettings)
        .values({ key: env.setting, value: hash, updatedAt: deps.clock.now() })
        .onConflictDoUpdate({
          target: instanceSettings.key,
          set: { value: hash, updatedAt: deps.clock.now() },
          setWhere: ne(instanceSettings.value, hash),
        })
        .returning({ key: instanceSettings.key });
      const before = await tx
        .select()
        .from(integrationKeys)
        .where(
          and(
            isNull(integrationKeys.workspaceId),
            eq(integrationKeys.kind, env.kind),
            eq(integrationKeys.provider, env.provider),
            isNull(integrationKeys.setById),
            eq(integrationKeys.setByName, ENV_KEY_NAME),
          ),
        )
        .orderBy(desc(integrationKeys.setAt));
      const same = (row: IntegrationKeyRow) =>
        row.apiKey === apiKey && (row.baseUrl ?? null) === baseUrl;
      const kept = before.find(same) ?? before[0];
      if (kept) {
        // The environment's key of this kind is one: the value named now, in the place it had.
        const old = before.filter((row) => row !== kept);
        // Gone first: only one key of a kind is active at a time.
        for (const row of old)
          await tx.delete(integrationKeys).where(eq(integrationKeys.id, row.id));
        await tx
          .update(integrationKeys)
          .set({
            apiKey,
            baseUrl,
            hint: keyHint(apiKey),
            active: kept.active || old.some((row) => row.active),
            ...(same(kept) ? {} : { model, setAt: deps.clock.now(), error: null }),
          })
          .where(eq(integrationKeys.id, kept.id));
        // The live words taken over from an earlier value go on the one named now.
        const earlier = new Set(before.filter((row) => !same(row)).map((row) => row.apiKey));
        if (env.provider === 'mistral' && earlier.size > 0) {
          const live = await tx
            .select()
            .from(integrationKeys)
            .where(
              and(
                isNull(integrationKeys.workspaceId),
                eq(integrationKeys.kind, 'live'),
                eq(integrationKeys.provider, 'mistral'),
              ),
            );
          for (const row of live.filter((one) => earlier.has(one.apiKey)))
            await tx
              .update(integrationKeys)
              .set({ apiKey, hint: keyHint(apiKey), error: null, setAt: deps.clock.now() })
              .where(eq(integrationKeys.id, row.id));
        }
        return;
      }
      if (claimed.length === 0) return;
      const [active] = await tx
        .select({ id: integrationKeys.id })
        .from(integrationKeys)
        .where(
          and(
            isNull(integrationKeys.workspaceId),
            eq(integrationKeys.kind, env.kind),
            eq(integrationKeys.active, true),
          ),
        );
      await tx.insert(integrationKeys).values({
        id: crypto.randomUUID(),
        workspaceId: null,
        kind: env.kind,
        provider: env.provider,
        baseUrl,
        apiKey,
        hint: keyHint(apiKey),
        model,
        active: !active,
        setById: null,
        setByName: ENV_KEY_NAME,
        setAt: deps.clock.now(),
        error: null,
      });
    });
    importedEnvKeys.add(`${env.setting}|${hash}`);
  }
}

/** Mistral's realtime model – what a key taken over for `live` runs on, unless it offers a newer one. */
const DEFAULT_LIVE_MODEL = 'voxtral-mini-transcribe-realtime-3';

/** The databases whose `live` key is settled in this process. */
const adoptedLiveKeys = new WeakSet<object>();

/**
 * The instance, speaking to the AI on Mistral already, gets that key for the live words too, once:
 * its `voice` key (else `speech`'s), on Mistral's realtime model. From then on it is a key like
 * any other – removed, it stays removed.
 */
async function adoptLiveKey(deps: AppDeps): Promise<void> {
  if (adoptedLiveKeys.has(deps.db)) return;
  const rows = await deps.db
    .select()
    .from(integrationKeys)
    .where(
      and(
        isNull(integrationKeys.workspaceId),
        or(eq(integrationKeys.kind, 'live'), eq(integrationKeys.provider, 'mistral')),
      ),
    )
    .orderBy(desc(integrationKeys.setAt));
  if (rows.some((row) => row.kind === 'live')) {
    adoptedLiveKeys.add(deps.db);
    return;
  }
  const rank = (row: IntegrationKeyRow) => (row.kind === 'voice' ? 0 : 2) + (row.active ? 0 : 1);
  const from = rows
    .filter((row) => (row.kind === 'voice' || row.kind === 'speech') && !row.error)
    .sort((a, b) => rank(a) - rank(b))[0];
  // Nothing to take over yet: asked again next time (a Mistral key may be added meanwhile).
  if (!from) return;
  // The newest realtime model the key may use – Mistral's known one when it cannot be asked.
  let model = DEFAULT_LIVE_MODEL;
  try {
    const connection = { provider: 'mistral' as const, apiKey: from.apiKey, baseUrl: from.baseUrl };
    model = recommendedModel('mistral', await listLiveModels(deps, connection), 'live') ?? model;
  } catch {
    // Out of reach just now: the known one.
  }
  await deps.db.transaction(async (tx) => {
    // Claimed first: two requests at once take it over once – and once only, ever.
    const claimed = await tx
      .insert(instanceSettings)
      .values({
        key: 'INTEGRATION_LIVE_ADOPTED:instance',
        value: from.id,
        updatedAt: deps.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ key: instanceSettings.key });
    if (claimed.length === 0) return;
    await tx.insert(integrationKeys).values({
      id: crypto.randomUUID(),
      workspaceId: null,
      kind: 'live',
      provider: 'mistral',
      baseUrl: from.baseUrl,
      apiKey: from.apiKey,
      hint: from.hint,
      model,
      active: true,
      setById: from.setById,
      setByName: from.setByName,
      setAt: deps.clock.now(),
      error: null,
    });
  });
  adoptedLiveKeys.add(deps.db);
}

/** Environment keys taken over (or found taken over) in this process. */
const importedEnvKeys = new Set<string>();
