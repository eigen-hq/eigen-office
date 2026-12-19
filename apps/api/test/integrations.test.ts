import type Anthropic from '@anthropic-ai/sdk';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq, isNull } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { workspaceAiSchema } from '@slider/shared';
import { aiUsage, integrationKeys, workspaceMembers, workspaces } from '../src/db/schema';
import {
  contextWindow,
  failureMessage,
  keyProblem,
  ProviderHttpError,
  runToolCall,
  runTurn,
  transcribe,
} from '../src/services/ai-providers';
import {
  aiConnectionFor,
  callModelConnection,
  effectiveKey,
  markKeyRefused,
  workspaceAiConnection,
  workspaceLiveConnection,
  workspaceSpeechConnection,
  workspaceVoiceConnection,
} from '../src/services/integration-keys';
import { syncPlatformKeys } from '../src/services/platform-keys';
import { createTestContext, signedInUser, type TestContext } from './helpers';

/*
 * What the AI, speech and pictures run on: the platform's keys – in dev the server's environment's,
 * taken over as the instance's. Nobody stores, picks or removes a key in Office; a workspace has
 * only its AI's name and whether an agent writes along in calls.
 */

let ctx: TestContext | undefined;
/** Answers in place of the services below, when a test sets it. */
let answer: ((url: string, init?: RequestInit) => Response | Promise<Response>) | undefined;
afterEach(async () => {
  await ctx?.cleanup();
  ctx = undefined;
  answer = undefined;
});

/** Anthropic that knows two models for any key. */
const anthropic = () =>
  ({
    models: {
      list: () =>
        (async function* () {
          await Promise.resolve();
          yield { id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' };
          yield { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' };
        })(),
    },
  }) as unknown as Anthropic;

/** OpenAI-compatible services: answers as a test says, else two models. */
const aiFetch = async (url: string, init?: RequestInit) => {
  if (answer) return answer(url, init);
  return Response.json({ data: [{ id: 'gemini-3.0-flash' }, { id: 'gemini-3.0-pro' }], url });
};

type Init = Parameters<TestContext['request']>[1];

const speech = { url: 'http://stt:8000/v1', model: 'whisper-large-v3-turbo' };
const recording = { bytes: new Uint8Array([1, 2, 3]), name: 'aufnahme.webm', type: 'audio/webm' };

describe('a workspace’s AI', () => {
  it('is named and writes along in calls as its admins say – its members see it', async () => {
    ctx = await createTestContext({ anthropic, aiFetch });
    const context = ctx;
    const ai = async (init?: Init & { cookie?: string }) => {
      const res = await context.request(`/api/workspaces/${context.workspaceId}/ai`, init);
      return { status: res.status, body: (await res.json()) as unknown };
    };
    const read = async () => workspaceAiSchema.parse((await ai()).body);
    // No speech here: nothing hears the calls.
    expect(await read()).toEqual({ aiName: 'KI', callNotes: true, hearsCalls: false });

    // A name is short: it stands in the chat's field („Frag Lektor …“).
    expect((await ai({ method: 'PATCH', json: { name: 'Neunlang9' } })).status).toBe(400);
    await ai({ method: 'PATCH', json: { name: '  Lektor ' } });
    expect((await read()).aiName).toBe('Lektor');
    await ai({ method: 'PATCH', json: { callNotes: false } });
    expect(await read()).toMatchObject({ aiName: 'Lektor', callNotes: false });
    // Empty gives back the default.
    await ai({ method: 'PATCH', json: { name: '' } });
    expect((await read()).aiName).toBe('KI');

    // A member sees it, changes nothing.
    const mia = await signedInUser(context, { name: 'Mia', email: 'mia@example.org' });
    await context.deps.db.insert(workspaceMembers).values({
      workspaceId: context.workspaceId,
      userId: mia.user.id,
      role: 'member',
      createdAt: context.clock.now(),
    });
    expect((await ai({ cookie: mia.cookie })).status).toBe(200);
    expect((await ai({ method: 'PATCH', json: { name: 'Mia' }, cookie: mia.cookie })).status).toBe(
      403,
    );
  });
});

describe('the keys', () => {
  it('come from the server’s environment and the platform – never a workspace’s own', async () => {
    {
      ctx = await createTestContext({
        anthropic,
        aiFetch,
        config: {
          anthropicApiKey: 'sk-ant-api03-env-AbCdWxYz',
          mistralApiKey: 'mistral-env-old-0000OldK',
        },
      });
      const context = ctx;
      const instanceKeys = (kind: 'ai' | 'speech' | 'voice' | 'live') =>
        context.deps.db
          .select()
          .from(integrationKeys)
          .where(eq(integrationKeys.kind, kind))
          .then((rows) => rows.filter((row) => row.workspaceId === null));
      // A call's live words run on the environment's Mistral key before anything else asked.
      expect(await effectiveKey(context.deps, 'live')).toMatchObject({
        provider: 'mistral',
        apiKey: 'mistral-env-old-0000OldK',
      });
      expect(
        (await workspaceAiConnection(context.deps, context.workspaceId)).connection,
      ).toMatchObject({
        provider: 'anthropic',
        apiKey: 'sk-ant-api03-env-AbCdWxYz',
        model: 'claude-sonnet-5-5',
      });
      expect(await instanceKeys('ai')).toMatchObject([
        { hint: 'sk-ant-…WxYz', active: true, setByName: 'Umgebung des Servers (.env)' },
      ]);
      // A key the workspace stored once rests: the environment's runs.
      await context.deps.db.insert(integrationKeys).values({
        id: 'own-ai',
        workspaceId: context.workspaceId,
        kind: 'ai',
        provider: 'openai',
        apiKey: 'sk-proj-own-1234567',
        hint: 'sk-…4567',
        model: 'gpt-5',
        active: true,
        setAt: new Date(),
      });
      expect(
        (await workspaceAiConnection(context.deps, context.workspaceId)).connection?.apiKey,
      ).toBe('sk-ant-api03-env-AbCdWxYz');
      // Creating runs on the one model, each request written down as `create`.
      const creating = (await aiConnectionFor(context.deps, context.workspaceId, 'create'))
        .connection;
      expect(creating?.model).toBe('claude-sonnet-5-5');
      creating?.meter?.({ feature: 'edit', model: 'claude-sonnet-5-5', inputTokens: 5 });
      await context.deps.background?.idle();
      expect(
        (await context.deps.db.select().from(aiUsage)).map((row) => [row.feature, row.model]),
      ).toEqual([['create', 'claude-sonnet-5-5']]);

      // Removed, it stays removed – the environment names the same value still.
      await context.deps.db.delete(integrationKeys).where(eq(integrationKeys.kind, 'ai'));
      expect(await workspaceAiConnection(context.deps, context.workspaceId)).toEqual({
        connection: null,
        error: 'In diesem Workspace gibt es keine KI.',
      });

      // Mistral: voice and the live words taken over from it. The service refuses the old key;
      // the environment names another – it takes the old one's place, the live words follow.
      await context.deps.db
        .update(integrationKeys)
        .set({ error: 'Der Dienst hat den Key abgelehnt.' })
        .where(eq(integrationKeys.provider, 'mistral'));
      context.deps.config.mistralApiKey = 'mistral-env-new-1111NewK';
      await effectiveKey(context.deps, 'speech');
      await effectiveKey(context.deps, 'live');
      for (const kind of ['voice', 'speech', 'live'] as const) {
        const mistral = (await instanceKeys(kind)).filter((key) => key.provider === 'mistral');
        expect(mistral).toHaveLength(1);
        expect(mistral[0]).toMatchObject({
          hint: expect.stringMatching(/NewK$/),
          error: null,
          active: true,
        });
      }
    }
    {
      const limited = new ProviderHttpError(
        429,
        'You exceeded your current quota, please check your plan and billing details',
        null,
      );
      const connection = { provider: 'gemini' as const, baseUrl: null };
      expect(keyProblem(limited, connection)).toBeNull();
      const empty = new ProviderHttpError(402, 'Payment required: billing', null);
      expect(keyProblem(empty, connection)).toContain('aufgebraucht');
    }
    {
      // On a platform: the AI runs on its model gateway – OpenAI-compatible, Bearer, its address,
      // its model name – and its keys are the only ones; nobody enters one here.
      const seen: {
        path?: string;
        auth?: string;
        model?: string;
        keys?: string[];
        roles?: string[];
        toolChoice?: unknown;
      }[] = [];
      let limited = false;
      const gateway = createServer((req, res) => {
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString()));
        req.on('end', () => {
          if (req.url?.endsWith('/audio/transcriptions')) {
            // The cell's speech model: multipart in, its text out.
            seen.push({
              path: req.url,
              auth: req.headers.authorization,
              model: /name="model"\r\n\r\n([^\r]+)/.exec(body)?.[1],
            });
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ text: 'Hallo Welt' }));
            return;
          }
          const sent = JSON.parse(body || '{}') as {
            model?: string;
            messages?: { role: string }[];
            tools?: { function: { name: string } }[];
            tool_choice?: unknown;
          };
          seen.push({
            path: req.url,
            auth: req.headers.authorization,
            model: sent.model,
            keys: Object.keys(sent).sort(),
            roles: sent.messages?.map((message) => message.role),
            toolChoice: sent.tool_choice,
          });
          if (limited) {
            // As agentgateway at its hourly limit: plain text, the wait until the bucket fills.
            res.writeHead(429, { 'content-type': 'text/plain', 'retry-after': '3546' });
            res.end('rate limit exceeded');
            return;
          }
          const forced = sent.tools && sent.tool_choice && sent.tool_choice !== 'none';
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              id: 'chatcmpl-1',
              object: 'chat.completion',
              model: 'default',
              choices: [
                {
                  index: 0,
                  finish_reason: forced ? 'tool_calls' : 'stop',
                  message: forced
                    ? {
                        role: 'assistant',
                        content: null,
                        tool_calls: [
                          {
                            id: 'call_1',
                            type: 'function',
                            function: { name: sent.tools![0]!.function.name, arguments: '{}' },
                          },
                        ],
                      }
                    : { role: 'assistant', content: 'Erledigt' },
                },
              ],
              usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
            }),
          );
        });
      });
      await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
      const url = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/v1`;
      try {
        await ctx?.cleanup();
        ctx = await createTestContext({
          // The gateway answers itself; every other service is the fake's.
          aiFetch: (address, init) =>
            address.startsWith(url) ? fetch(address, init) : aiFetch(address, init),
          instanceAdmin: true,
          config: {
            platform: true,
            aiGateway: {
              url,
              key: 'cell-app-key-1234',
              model: 'office/default',
              createModel: 'office/create',
              quickModel: 'office/fast',
              speechModel: 'speech-to-text',
            },
            anthropicApiKey: 'sk-ant-api03-env-AbCdWxYz',
          },
        });
        const context = ctx;
        // A key from before the platform, the workspace's own: kept, no longer active.
        await context.deps.db.insert(integrationKeys).values({
          id: 'own-ai',
          workspaceId: context.workspaceId,
          kind: 'ai',
          provider: 'openai',
          apiKey: 'sk-proj-own-1234567',
          hint: 'sk-…4567',
          model: 'gpt-5',
          active: true,
          setAt: new Date(),
        });
        // Before the platform: a key in the old column.
        await context.deps.db
          .update(workspaces)
          .set({ aiApiKey: 'sk-ant-api03-old-AbCdEfGhWxYz', aiKeySetByName: 'Alte Admin' })
          .where(eq(workspaces.id, context.workspaceId));
        await syncPlatformKeys(context.deps);
        await syncPlatformKeys(context.deps);
        const [workspace] = await context.deps.db
          .select({ old: workspaces.aiApiKey })
          .from(workspaces)
          .where(eq(workspaces.id, context.workspaceId));
        expect(workspace).toEqual({ old: null });
        expect(
          (await context.deps.db.select().from(integrationKeys))
            .filter((row) => row.apiKey === 'sk-ant-api03-old-AbCdEfGhWxYz')
            .map((row) => ({ active: row.active, by: row.setByName })),
        ).toEqual([{ active: false, by: 'Alte Admin' }]);
        // Started off the platform: its keys go, nobody else's.
        const off = { ...context.deps, config: { ...context.deps.config, platform: false } };
        await syncPlatformKeys(off);
        expect(
          (await context.deps.db.select({ id: integrationKeys.id }).from(integrationKeys))
            .map((row) => row.id)
            .filter((id) => id.startsWith('platform-')),
        ).toEqual([]);
        await syncPlatformKeys(context.deps);
        expect(await effectiveKey(context.deps, 'ai')).toMatchObject({
          id: 'platform-ai',
          baseUrl: url,
          model: 'office/default',
          createModel: 'office/create',
          quickModel: 'office/fast',
          setByName: 'Plattform',
        });
        const own = await context.deps.db
          .select({ active: integrationKeys.active })
          .from(integrationKeys)
          .where(eq(integrationKeys.id, 'own-ai'));
        expect(own).toEqual([{ active: false }]);
        // Speech to text from the cell too – recordings and speaking to the AI on its model.
        const speech = await workspaceSpeechConnection(context.deps, context.workspaceId);
        const voice = await workspaceVoiceConnection(context.deps, context.workspaceId);
        for (const { connection: heard } of [speech, voice]) {
          expect(heard).toMatchObject({ baseUrl: url, model: 'speech-to-text', gateway: true });
        }
        expect(
          await transcribe(context.deps, speech.connection!, {
            bytes: new Uint8Array([1, 2, 3]),
            name: 'memo.webm',
            type: 'audio/webm',
          }),
        ).toBe('Hallo Welt');
        expect(seen.at(-1)).toMatchObject({
          path: '/v1/audio/transcriptions',
          auth: 'Bearer cell-app-key-1234',
          model: 'speech-to-text',
        });
        const { connection } = await workspaceAiConnection(context.deps, context.workspaceId);
        // Its address is the cell's own (internal, plain http): trusted, as it is no typed one.
        expect(connection).toMatchObject({
          provider: 'custom',
          baseUrl: url,
          model: 'office/default',
          gateway: true,
        });
        // Each role asks the gateway by its own name; which model that is, the platform says.
        for (const [role, name] of [
          ['create', 'office/create'],
          ['quick', 'office/fast'],
        ] as const) {
          expect(
            (await callModelConnection(context.deps, context.workspaceId, role)).connection?.model,
          ).toBe(name);
        }
        // A turn as the AI runs it: Chat Completions, the gateway's key, the name asked for.
        const turn = await runTurn(context.deps, connection!, {
          system: 'Du bist hilfreich.',
          tools: [],
          messages: [{ role: 'user', content: 'Hallo' }],
          taskBudgetTokens: 20_000,
          signal: AbortSignal.timeout(10_000),
        });
        expect(JSON.stringify(turn)).toContain('Erledigt');
        expect(seen.at(-1)).toMatchObject({
          path: '/v1/chat/completions',
          auth: 'Bearer cell-app-key-1234',
          model: 'office/default',
          keys: ['max_tokens', 'messages', 'model'],
          roles: ['system', 'user'],
        });
        expect(await contextWindow(context.deps, connection!)).toBeNull();
        // A quick request too: on the quick name, the tool forced.
        expect(
          await runToolCall(context.deps, connection!, {
            system: 'Kurz.',
            tool: { name: 'answer', input_schema: { type: 'object', properties: {} } },
            user: 'Hallo',
            maxTokens: 100,
            signal: AbortSignal.timeout(10_000),
          }),
        ).toEqual({});
        expect(seen.at(-1)).toMatchObject({
          path: '/v1/chat/completions',
          model: 'office/fast',
        });
        expect(seen.at(-1)!.toolChoice).toBeTruthy();
        expect(
          seen.filter(
            (request) => !/\/(chat\/completions|audio\/transcriptions)$/.test(request.path ?? ''),
          ),
        ).toEqual([]);
        limited = true;
        const asked = seen.length;
        const refused = await runTurn(context.deps, connection!, {
          system: 'Du bist hilfreich.',
          tools: [],
          messages: [{ role: 'user', content: 'Hallo' }],
          taskBudgetTokens: 20_000,
          signal: AbortSignal.timeout(10_000),
        }).catch((error: unknown) => error);
        // Told at once: no retry waiting out the hour.
        expect(seen.length - asked).toBe(1);
        expect(failureMessage(refused, connection!)).toMatch(/Stundenlimit/);
        expect(keyProblem(refused, connection!)).toBeNull();
        // Not even a refused key is marked: the platform keeps it, the decks keep their AI.
        await markKeyRefused(context.deps, 'platform-ai', 'abgelehnt');
        expect(await effectiveKey(context.deps, 'ai')).toMatchObject({
          id: 'platform-ai',
          error: null,
        });
        // Speech from the cell: call notes can be switched; no live words, no voice in calls.
        expect(await workspaceLiveConnection(context.deps, context.workspaceId)).toBeNull();
        const settings = await context.request(`/api/workspaces/${context.workspaceId}/ai`);
        expect(workspaceAiSchema.parse(await settings.json()).hearsCalls).toBe(true);
        // What a workspace once stored and the instance's routes for keys are gone.
        for (const path of [
          `/api/workspaces/${context.workspaceId}/integrations`,
          '/api/instance/integrations',
        ]) {
          expect((await context.request(path)).status).toBe(404);
        }
      } finally {
        gateway.close();
      }
    }
  });

  it('take SPEECH_URL over as a self-hosted key of the instance', async () => {
    {
      ctx = await createTestContext({ anthropic, aiFetch, config: { speech } });
      const context = ctx;
      const sent: { url: string; init?: RequestInit }[] = [];
      answer = (url, init) => {
        sent.push({ url, init });
        return Response.json({ text: ' Guten Tag. ' });
      };
      const found = await workspaceSpeechConnection(context.deps, context.workspaceId);
      expect(found.connection).toMatchObject({
        provider: 'self-hosted',
        baseUrl: 'http://stt:8000/v1',
        model: 'whisper-large-v3-turbo',
      });
      const [row] = await context.deps.db
        .select()
        .from(integrationKeys)
        .where(isNull(integrationKeys.workspaceId));
      expect(row).toMatchObject({ kind: 'speech', hint: '', active: true });
      expect(found).toMatchObject({ keyId: row!.id });
      const text = await transcribe(context.deps, found.connection!, recording, { language: 'de' });
      expect(text).toBe('Guten Tag.');
      expect(sent[0]!.url).toBe('http://stt:8000/v1/audio/transcriptions');
      expect(new Headers(sent[0]!.init?.headers).has('authorization')).toBe(false);
      const form = sent[0]!.init?.body as FormData;
      expect(form.get('model')).toBe('whisper-large-v3-turbo');
      expect(form.get('language')).toBe('de');
      expect((form.get('file') as File).name).toBe('aufnahme.webm');
      // Nothing else comes of it – but the calls are heard.
      expect(
        (await workspaceAiConnection(context.deps, context.workspaceId)).connection,
      ).toBeNull();
      const settings = await context.request(`/api/workspaces/${context.workspaceId}/ai`);
      expect(workspaceAiSchema.parse(await settings.json()).hearsCalls).toBe(true);

      // A refused key answers with why.
      await context.deps.db
        .update(integrationKeys)
        .set({ error: 'Das Guthaben ist aufgebraucht.' });
      expect(await workspaceSpeechConnection(context.deps, context.workspaceId)).toEqual({
        connection: null,
        error: 'Das Guthaben ist aufgebraucht.',
      });
    }
    {
      await ctx?.cleanup();
      ctx = await createTestContext({ anthropic, aiFetch });
      const found = await workspaceSpeechConnection(ctx.deps, ctx.workspaceId);
      expect(found.error).toBe('Sprache zu Text gibt es in diesem Workspace nicht.');
    }
  });
});
