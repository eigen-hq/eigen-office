import {
  auth,
  extractWWWAuthenticateParams,
  type OAuthClientProvider,
} from '@modelcontextprotocol/sdk/client/auth.js';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import { and, eq } from 'drizzle-orm';
import {
  CLOUD_CONNECTION_CALLBACK_PATH,
  cloudConnectionSignInPath,
  KNOWN_CONNECTIONS,
  knownConnection,
  MAX_CONNECTION_NAME,
  PRODUCT_NAME,
  type ApiSettings,
  type CloudConnection,
  type CloudConnectionInput,
  type CloudConnectionKind,
  type CloudConnectionTool,
} from '@slider/shared';
import { runInBackground } from '../background-work';
import { cloudConnections, type CloudConnectionAuth, type CloudConnectionRow } from '../db/schema';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, forbidden, notFound } from '../http/errors';
import {
  dnsLookup,
  readBodyCapped,
  safeFetch,
  type FetchLike,
  type SafeFetchOptions,
} from '../sources/safe-fetch';
import { cloudContext } from './cloud';
import { atLeast } from './workspaces/roles';

/*
 * „Verbindungen“ in Cloud (`cloud-connections.ts` in shared): services outside a person connects,
 * each an MCP server by its address or an API below its base address. Slider is the client here
 * (the other way round is `mcp.ts`: apps that work in Slider). They are kept, signed in to and
 * checked; nothing works with them yet.
 *
 * - A connection is its person's, in one workspace: their sign-in there.
 * - Every request goes through `safeFetch`: public https addresses only, each hop checked – an
 *   address a person names cannot reach into the instance's network.
 * - Signing in is OAuth as MCP says it (the SDK's `auth`: discovery, registering as a client,
 *   PKCE, refreshing), or a key the person gave. What it keeps lies sealed in `auth`.
 * - What comes back from a service is content from outside.
 * - Whether tools that change things there may run is the person's to allow (`may_change`).
 * - An API's sign-in is added here and never shown, and cut out of what comes back.
 */

/** An answer of a service, read whole: a listing, a file's text. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;
/** Tools of one service that are kept and shown. */
const MAX_TOOLS = 300;
const MAX_DESCRIPTION = 400;
/** Connections one person has in a workspace. */
const MAX_CONNECTIONS = 30;
/** How long an API's answer is waited for. */
const API_TIMEOUT_MS = 30_000;
/** The service wants the person to sign in; `url`: where, once a sign-in was started. */
class SignInNeeded extends Error {
  constructor(readonly url: URL | null = null) {
    super('The service wants the person to sign in.');
  }
}
/** The service did not answer as an MCP server does; the message is for the person. */
class ServiceError extends Error {}

const guarded = (deps: AppDeps): FetchLike => {
  const http: SafeFetchOptions = {
    fetch: deps.ssoNetwork?.fetch ?? globalThis.fetch,
    lookup: deps.ssoNetwork?.lookup ?? dnsLookup,
    maxBytes: MAX_ANSWER_BYTES,
  };
  return async (input, init) => {
    // What the guard says is about files; here it is a service that is not there, or not public.
    const { response } = await safeFetch(new URL(input), http, init).catch((error: unknown) => {
      if (error instanceof ApiError) throw new ServiceError('Der Dienst ist nicht zu erreichen.');
      throw error;
    });
    const body = await readBodyCapped(response, MAX_ANSWER_BYTES);
    const bare = response.status === 204 || response.status === 205 || response.status === 304;
    return new Response(bare ? null : body, { status: response.status, headers: response.headers });
  };
};

const callbackUrl = (deps: AppDeps) =>
  new URL(CLOUD_CONNECTION_CALLBACK_PATH, deps.config.webOrigin).href;

/** What OAuth keeps for one connection, read from and written to its row. */
class Kept implements OAuthClientProvider {
  /** Where the service wants the person to go, once `auth` asked for a sign-in. */
  redirect: URL | null = null;
  constructor(
    private readonly deps: AppDeps,
    readonly row: CloudConnectionRow,
  ) {}

  private async save(change: Partial<CloudConnectionAuth>) {
    this.row.auth = { ...this.row.auth, ...change };
    await this.deps.db
      .update(cloudConnections)
      .set({ auth: this.row.auth })
      .where(eq(cloudConnections.id, this.row.id));
  }

  get redirectUrl() {
    return callbackUrl(this.deps);
  }
  get clientMetadata() {
    return {
      client_name: PRODUCT_NAME,
      client_uri: this.deps.config.webOrigin,
      redirect_uris: [callbackUrl(this.deps)],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }
  /** Leads back to this connection: its id, and a word only this sign-in knows. */
  async state() {
    const state = `${this.row.id}.${crypto.randomUUID()}`;
    await this.save({ state });
    return state;
  }
  clientInformation() {
    return this.row.auth.client as ReturnType<OAuthClientProvider['clientInformation']>;
  }
  saveClientInformation(client: object) {
    return this.save({ client: client as Record<string, unknown> });
  }
  tokens() {
    return this.row.auth.tokens as ReturnType<OAuthClientProvider['tokens']>;
  }
  saveTokens(tokens: object) {
    return this.save({
      tokens: tokens as Record<string, unknown>,
      verifier: undefined,
      state: undefined,
    });
  }
  redirectToAuthorization(url: URL) {
    this.redirect = url;
  }
  saveCodeVerifier(verifier: string) {
    return this.save({ verifier });
  }
  codeVerifier() {
    if (!this.row.auth.verifier) throw new ServiceError('Die Anmeldung ist abgelaufen.');
    return this.row.auth.verifier;
  }
  invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    const all = scope === 'all';
    return this.save({
      ...((all || scope === 'client') && { client: undefined, tokens: undefined }),
      ...((all || scope === 'tokens') && { tokens: undefined }),
      ...((all || scope === 'verifier') && { verifier: undefined }),
      ...((all || scope === 'discovery') && { discovery: undefined }),
    });
  }
  saveDiscoveryState(discovery: object) {
    return this.save({ discovery: discovery as Record<string, unknown> });
  }
  discoveryState() {
    return this.row.auth.discovery as ReturnType<
      NonNullable<OAuthClientProvider['discoveryState']>
    >;
  }
}

interface RpcAnswer {
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

/** The answer to request `id` in a body that is JSON or a stream of events. */
export function answerIn(text: string, type: string, id: number): RpcAnswer | null {
  const messages: unknown[] = [];
  try {
    if (type.includes('text/event-stream')) {
      for (const event of text.split(/\r?\n\r?\n/)) {
        const data = event
          .split(/\r?\n/)
          .flatMap((line) => (line.startsWith('data:') ? [line.slice(5).trimStart()] : []))
          .join('\n');
        if (data) messages.push(JSON.parse(data));
      }
    } else if (text.trim()) {
      const parsed: unknown = JSON.parse(text);
      messages.push(...(Array.isArray(parsed) ? parsed : [parsed]));
    }
  } catch {
    return null;
  }
  return (
    (messages.find(
      (each) => typeof each === 'object' && each !== null && (each as { id?: unknown }).id === id,
    ) as RpcAnswer | undefined) ?? null
  );
}

/** One talk with a service: said hello, then asked – as the connection's person. */
class Session {
  private id: string | null = null;
  private version: string | null = null;
  private next = 1;
  private readonly fetch: FetchLike;
  private readonly kept: Kept;

  constructor(
    deps: AppDeps,
    private readonly row: CloudConnectionRow,
    /** A sign-in may be started (the person is at it), not only a token renewed. */
    private readonly signingIn: boolean,
  ) {
    this.fetch = guarded(deps);
    this.kept = new Kept(deps, row);
  }

  private async post(body: object): Promise<Response> {
    const bearer = () =>
      this.row.auth.token ?? (this.row.auth.tokens?.access_token as string | undefined);
    const send = () =>
      this.fetch(this.row.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(this.version && { 'mcp-protocol-version': this.version }),
          ...(this.id && { 'mcp-session-id': this.id }),
          ...(bearer() && { authorization: `Bearer ${bearer()}` }),
        },
        body: JSON.stringify(body),
      });
    const response = await send();
    if (response.status !== 401 && response.status !== 403) return response;
    // A key the person gave is theirs to renew.
    if (this.row.auth.token) throw new ServiceError('Der Dienst nimmt den Schlüssel nicht an.');
    if (response.status === 403) return response;
    // Nothing to renew and nobody to sign in: no client is registered for a mere look.
    if (!this.signingIn && !this.row.auth.tokens?.refresh_token) throw new SignInNeeded();
    const { resourceMetadataUrl, scope } = extractWWWAuthenticateParams(response);
    const result = await auth(this.kept, {
      serverUrl: this.row.url,
      fetchFn: this.fetch,
      ...(resourceMetadataUrl && { resourceMetadataUrl }),
      ...(scope && { scope }),
    });
    if (result !== 'AUTHORIZED') throw new SignInNeeded(this.kept.redirect);
    const again = await send();
    if (again.status === 401) throw new SignInNeeded();
    return again;
  }

  async request(method: string, params: object = {}): Promise<Record<string, unknown>> {
    const id = this.next++;
    const response = await this.post({ jsonrpc: '2.0', id, method, params });
    const text = await response.text();
    const answer = answerIn(text, response.headers.get('content-type') ?? '', id);
    if (!answer) {
      throw new ServiceError(
        response.ok
          ? 'Der Dienst antwortet nicht wie erwartet.'
          : `Der Dienst antwortet nicht wie erwartet (${response.status}).`,
      );
    }
    if (answer.error)
      throw new ServiceError(answer.error.message ?? 'Der Dienst meldet einen Fehler.');
    if (method === 'initialize') this.id = response.headers.get('mcp-session-id');
    return answer.result ?? {};
  }

  async hello(): Promise<void> {
    const said = await this.request('initialize', {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: PRODUCT_NAME, version: '1' },
    });
    this.version = typeof said.protocolVersion === 'string' ? said.protocolVersion : null;
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  }
}

interface ServiceTool {
  name: string;
  description: string;
  reading: boolean;
  takes: unknown;
}

async function open(deps: AppDeps, row: CloudConnectionRow, signingIn = false): Promise<Session> {
  const session = new Session(deps, row, signingIn);
  await session.hello();
  return session;
}

async function toolsOf(session: Session): Promise<ServiceTool[]> {
  const tools: ServiceTool[] = [];
  let cursor: string | undefined;
  do {
    const page = await session.request('tools/list', cursor ? { cursor } : {});
    for (const each of Array.isArray(page.tools) ? (page.tools as Record<string, unknown>[]) : []) {
      if (typeof each.name !== 'string') continue;
      const notes = (each.annotations ?? {}) as { readOnlyHint?: unknown };
      tools.push({
        name: each.name,
        description: (typeof each.description === 'string' ? each.description : '').slice(
          0,
          MAX_DESCRIPTION,
        ),
        // Said by the service; one that says nothing is taken to change things.
        reading: notes.readOnlyHint === true,
        takes: each.inputSchema ?? {},
      });
    }
    cursor = typeof page.nextCursor === 'string' ? page.nextCursor : undefined;
  } while (cursor && tools.length < MAX_TOOLS);
  return tools.slice(0, MAX_TOOLS);
}

// ── APIs ────────────────────────────────────────────────────────────────────

/** The headers that sign an API's request in – put on here, never seen by the model. */
function apiHeaders(row: CloudConnectionRow): Record<string, string> {
  const secret = row.auth.token;
  switch (row.api?.auth) {
    case 'bearer':
      return secret ? { authorization: `Bearer ${secret}` } : {};
    case 'header':
      return secret && row.api.header ? { [row.api.header]: secret } : {};
    case 'basic':
      return {
        authorization: `Basic ${Buffer.from(`${row.auth.user ?? ''}:${secret ?? ''}`).toString('base64')}`,
      };
    default:
      return {};
  }
}

/**
 * What must never reach the model, also when a service echoes it back – as it is, escaped in
 * JSON (`\/` as PHP writes it) or in an address. Longest first, so no part of one is left over.
 */
function secretsOf(row: CloudConnectionRow): string[] {
  const values = [row.auth.token, ...Object.values(apiHeaders(row))].filter(
    (each): each is string => typeof each === 'string' && each.length >= 4,
  );
  const forms = values.flatMap((each) => {
    const json = JSON.stringify(each).slice(1, -1);
    return [each, json, json.replace(/\//g, '\\/'), encodeURIComponent(each)];
  });
  return [...new Set(forms)].sort((a, b) => b.length - a.length);
}

const redacted = (text: string, secrets: string[]) =>
  secrets.reduce((said, secret) => said.split(secret).join('[Schlüssel]'), text);

const API_SPEC_METHODS = ['get', 'head', 'post', 'put', 'patch', 'delete'] as const;

/**
 * An OpenAPI (or Swagger 2) description as a short list for the agent: one line per operation,
 * its summary and what it takes, GET and HEAD reading.
 */
function operationsOf(spec: unknown): CloudConnectionTool[] {
  const paths = (spec as { paths?: unknown } | null)?.paths;
  if (!paths || typeof paths !== 'object')
    throw new ServiceError('Das ist keine OpenAPI-Beschreibung.');
  const tools: CloudConnectionTool[] = [];
  for (const [path, item] of Object.entries(paths as Record<string, unknown>)) {
    if (!item || typeof item !== 'object') continue;
    const shared = (item as { parameters?: unknown }).parameters;
    for (const method of API_SPEC_METHODS) {
      const op = (item as Record<string, unknown>)[method] as Record<string, unknown> | undefined;
      if (!op || typeof op !== 'object') continue;
      const text = (key: string) => (typeof op[key] === 'string' ? (op[key] as string).trim() : '');
      const params = [
        ...(Array.isArray(shared) ? shared : []),
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ].flatMap((each: unknown) => {
        const param = each as { name?: unknown; in?: unknown } | null;
        return typeof param?.name === 'string' && typeof param.in === 'string'
          ? [`${param.name} (${param.in})`]
          : [];
      });
      const takes = [
        params.length > 0 ? `takes ${params.join(', ')}` : '',
        op.requestBody ? 'a JSON body' : '',
      ].filter(Boolean);
      const said = (text('summary') || text('description') || text('operationId')).replace(
        /\s+/g,
        ' ',
      );
      tools.push({
        name: `${method.toUpperCase()} ${path}`,
        description: [said, takes.join(', ')].filter(Boolean).join(' – ').slice(0, MAX_DESCRIPTION),
        reading: method === 'get' || method === 'head',
      });
      if (tools.length >= MAX_TOOLS) return tools;
    }
  }
  return tools;
}

/** A description's text read: JSON, or YAML where the runtime reads it (Bun). */
function parsedSpec(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const yaml = (globalThis as { Bun?: { YAML?: { parse: (text: string) => unknown } } }).Bun
      ?.YAML;
    if (!yaml) throw new ServiceError('Die OpenAPI-Beschreibung ist kein JSON.');
    try {
      return yaml.parse(text);
    } catch {
      throw new ServiceError('Die OpenAPI-Beschreibung ist weder JSON noch YAML.');
    }
  }
}

/**
 * Whether an API answers at all, and its operations when an OpenAPI description is named – read
 * once, here, with its sign-in only where it lies on the API's own server.
 */
async function apiTools(deps: AppDeps, row: CloudConnectionRow): Promise<CloudConnectionTool[]> {
  const send = guarded(deps);
  const signal = AbortSignal.timeout(API_TIMEOUT_MS);
  const spec = row.api?.spec;
  if (!spec) {
    // Any answer will do: an API's root may well be a 404 or want a sign-in.
    await send(row.url, { method: 'GET', headers: apiHeaders(row), signal });
    return [];
  }
  const at = new URL(spec);
  const response = await send(at, {
    headers: {
      accept: 'application/json, application/yaml;q=0.9, */*;q=0.5',
      ...(at.origin === new URL(row.url).origin && apiHeaders(row)),
    },
    signal,
  });
  if (!response.ok)
    throw new ServiceError(`Die OpenAPI-Beschreibung ist nicht zu lesen (${response.status}).`);
  // Its words go to the model: a description that echoes the key is cut like any answer.
  const secrets = secretsOf(row);
  return operationsOf(parsedSpec(await response.text())).map((op) => ({
    ...op,
    name: redacted(op.name, secrets),
    description: redacted(op.description, secrets),
  }));
}

/** Why it did not work, for the person; `null`: not this module's to explain. */
const reasonOf = (error: unknown): string | null =>
  error instanceof ServiceError || error instanceof ApiError
    ? error.message
    : error instanceof Error &&
        /oauth|regist|client|metadata|token/i.test(`${error.name} ${error.message}`)
      ? `Der Dienst lässt die Anmeldung nicht zu: ${error.message.slice(0, 200)}`
      : null;

/** Asks the service what it offers and notes how it stands: works, wants a sign-in, fails. */
async function check(deps: AppDeps, row: CloudConnectionRow): Promise<CloudConnectionRow> {
  let change: Pick<CloudConnectionRow, 'state' | 'error' | 'tools'>;
  try {
    const tools =
      row.kind === 'api' ? await apiTools(deps, row) : await toolsOf(await open(deps, row));
    change = {
      state: 'connected',
      error: null,
      tools: tools.map(({ name, description, reading }) => ({ name, description, reading })),
    };
  } catch (error) {
    if (error instanceof SignInNeeded) change = { state: 'sign_in', error: null, tools: row.tools };
    else {
      const reason = reasonOf(error);
      if (reason === null) deps.log.error(`Connection ${row.id} failed`, error);
      change = {
        state: 'failed',
        error: reason ?? 'Der Dienst ist gerade nicht zu erreichen.',
        tools: row.tools,
      };
    }
  }
  const [saved] = await deps.db
    .update(cloudConnections)
    .set({ ...change, updatedAt: deps.clock.now() })
    .where(eq(cloudConnections.id, row.id))
    .returning();
  return saved ?? { ...row, ...change };
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const dto = (deps: AppDeps, row: CloudConnectionRow): CloudConnection => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  host: hostOf(row.url),
  url: row.url,
  api: row.kind === 'api' ? row.api : null,
  state: row.state,
  error: row.error,
  tools: row.tools,
  mayChange: row.mayChange,
  signInUrl:
    row.state === 'sign_in' ? `${deps.config.webOrigin}${cloudConnectionSignInPath(row.id)}` : null,
  createdAt: row.createdAt.toISOString(),
});

const mine = (deps: AppDeps, userId: string, workspaceId: string) =>
  deps.db
    .select()
    .from(cloudConnections)
    .where(and(eq(cloudConnections.workspaceId, workspaceId), eq(cloudConnections.userId, userId)));

/** The person's own connection – another's is not there. */
async function owned(deps: AppDeps, userId: string, connectionId: string) {
  const [row] = await deps.db
    .select()
    .from(cloudConnections)
    .where(eq(cloudConnections.id, connectionId));
  if (!row || row.userId !== userId) throw notFound();
  // Still in the workspace: who left it has no connections there.
  await cloudContext(deps.db, row.workspaceId, userId);
  return row;
}

export async function listCloudConnections(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
): Promise<CloudConnection[]> {
  await cloudContext(deps.db, workspaceId, userId);
  const rows = await mine(deps, userId, workspaceId);
  return rows
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((row) => dto(deps, row));
}

/** An address a person or an agent typed, as a connection keeps it – https, no sign-in in it. */
function addressOf(said: string, kind: CloudConnectionKind): URL {
  let url: URL;
  try {
    url = new URL(said);
  } catch {
    throw badRequest(
      kind === 'api'
        ? 'Das ist keine Adresse. Sie beginnt mit https://.'
        : `Das ist keine Adresse. Sie beginnt mit https://, oder nenne einen dieser Dienste: ${KNOWN_CONNECTIONS.map((each) => each.name).join(', ')}.`,
    );
  }
  if (url.protocol !== 'https:') throw badRequest('Die Adresse beginnt mit https://.');
  if (url.username || url.password)
    throw badRequest('Die Anmeldung gehört nicht in die Adresse, sondern in ihre Felder.');
  if (kind === 'api') {
    if (url.search || url.hash) throw badRequest('Die Adresse einer API endet ohne ? und #.');
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  }
  return url;
}

/** An API's settings as given, its description's address checked like any. */
function apiSettingsOf(given: ApiSettings | undefined, token: string | undefined): ApiSettings {
  const api = given ?? { auth: token ? 'bearer' : 'none' };
  if (api.spec) {
    const spec = addressOf(api.spec, 'mcp');
    return { ...api, spec: spec.href };
  }
  return api;
}

/** What signs an API in: the secret given, else the one it had – one is needed for its kind. */
function apiAuthOf(
  api: ApiSettings,
  input: CloudConnectionInput,
  before: CloudConnectionAuth | null,
): CloudConnectionAuth {
  if (api.auth === 'none') return {};
  const token = input.token ?? before?.token;
  if (!token)
    throw badRequest(api.auth === 'basic' ? 'Das Passwort fehlt.' : 'Der Schlüssel fehlt.');
  if (api.auth === 'basic') {
    const user = input.user ?? before?.user;
    if (!user) throw badRequest('Der Benutzer fehlt.');
    return { token, user };
  }
  // It goes in a header as it is.
  if (!/^[\x21-\x7e]+$/.test(token))
    throw badRequest('Der Schlüssel enthält Zeichen, die in keinen Header passen.');
  return { token };
}

/**
 * Connects a service for the person – a known one by its name, any MCP server or HTTP API by its
 * address – and asks it at once what it offers. One that is connected already (or an agent's
 * proposal of it) is taken up and asked again, not doubled. A new one that does not answer as it
 * should is not kept: `connection_failed` tells the page why, which then offers help.
 */
export async function addCloudConnection(
  deps: AppDeps,
  userId: string,
  workspaceId: string,
  input: CloudConnectionInput,
): Promise<CloudConnection> {
  const { role } = await cloudContext(deps.db, workspaceId, userId);
  if (!atLeast(role, 'member')) throw forbidden();
  const kind = input.kind ?? 'mcp';
  const known = kind === 'mcp' ? knownConnection(input.url) : undefined;
  const url = addressOf(known?.url ?? input.url, kind);
  const api = kind === 'api' ? apiSettingsOf(input.api, input.token) : null;
  const rows = await mine(deps, userId, workspaceId);
  const there = rows.find((row) => row.url === url.href && row.kind === kind);
  if (there) {
    const change: Partial<CloudConnectionRow> = api
      ? { api, auth: apiAuthOf(api, input, there.auth) }
      : input.token
        ? { auth: { token: input.token } }
        : {};
    if (input.name && there.state === 'proposed') change.name = input.name;
    Object.assign(there, change);
    if (Object.keys(change).length > 0)
      await deps.db.update(cloudConnections).set(change).where(eq(cloudConnections.id, there.id));
    return dto(deps, await check(deps, there));
  }
  if (rows.length >= MAX_CONNECTIONS)
    throw badRequest(`Mehr als ${MAX_CONNECTIONS} Verbindungen gehen nicht.`);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(cloudConnections)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      userId,
      name: (input.name ?? known?.name ?? url.host).slice(0, MAX_CONNECTION_NAME),
      url: url.href,
      kind,
      api,
      auth: api ? apiAuthOf(api, input, null) : input.token ? { token: input.token } : {},
      state: 'failed',
      tools: [],
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!row) throw new Error('Insert returned nothing');
  const checked = await check(deps, row);
  if (checked.state === 'failed' && !known) {
    await deps.db.delete(cloudConnections).where(eq(cloudConnections.id, row.id));
    throw new ApiError(
      422,
      'connection_failed',
      checked.error ?? 'Der Dienst ist gerade nicht zu erreichen.',
    );
  }
  return dto(deps, checked);
}

export async function removeCloudConnection(
  deps: AppDeps,
  userId: string,
  connectionId: string,
): Promise<void> {
  const row = await owned(deps, userId, connectionId);
  await deps.db.delete(cloudConnections).where(eq(cloudConnections.id, row.id));
  // Removed is gone there too: its sign-in is handed back, without holding up the removal.
  runInBackground(deps, () => revokeCloudConnection(deps, row));
}

/**
 * Asks the service to forget a connection's OAuth tokens (RFC 7009), where its sign-in named a
 * `revocation_endpoint` – with the connection or its account gone they must not live on there. Best effort: never
 * throws, a service without the endpoint or not answering keeps them until they run out.
 */
export async function revokeCloudConnection(deps: AppDeps, row: CloudConnectionRow): Promise<void> {
  const tokens = row.auth.tokens as { access_token?: unknown; refresh_token?: unknown } | undefined;
  const server = row.auth.discovery as
    { authorizationServerMetadata?: { revocation_endpoint?: unknown } } | undefined;
  const endpoint = server?.authorizationServerMetadata?.revocation_endpoint;
  if (!tokens || typeof endpoint !== 'string') return;
  const client = row.auth.client as { client_id?: unknown; client_secret?: unknown } | undefined;
  const send = guarded(deps);
  for (const hint of ['refresh_token', 'access_token'] as const) {
    const token = tokens[hint];
    if (typeof token !== 'string' || !token) continue;
    const body = new URLSearchParams({ token, token_type_hint: hint });
    if (typeof client?.client_id === 'string') body.set('client_id', client.client_id);
    if (typeof client?.client_secret === 'string') body.set('client_secret', client.client_secret);
    try {
      const response = await send(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        deps.log.warn(`Connection ${row.id}: revoking its ${hint} answered ${response.status}`);
      }
    } catch (error) {
      deps.log.warn(`Connection ${row.id}: could not revoke its ${hint}: ${String(error)}`);
    }
  }
}

/** The person says whether agents may change things there – theirs to say, never an agent's. */
export async function setCloudConnectionMayChange(
  deps: AppDeps,
  userId: string,
  connectionId: string,
  mayChange: boolean,
): Promise<void> {
  const row = await owned(deps, userId, connectionId);
  await deps.db
    .update(cloudConnections)
    .set({ mayChange, updatedAt: deps.clock.now() })
    .where(eq(cloudConnections.id, row.id));
}

/** A proposal reaches nothing until its person connects it. */
const notProposed = (row: CloudConnectionRow) => {
  if (row.state === 'proposed') throw badRequest('Diese Verbindung ist erst vorgeschlagen.');
  return row;
};

export async function checkCloudConnection(
  deps: AppDeps,
  userId: string,
  connectionId: string,
): Promise<CloudConnection> {
  return dto(deps, await check(deps, notProposed(await owned(deps, userId, connectionId))));
}

/** The page the person comes back to. */
const connectionsPage = (deps: AppDeps, workspaceId: string) =>
  `${deps.config.webOrigin}/w/${workspaceId}/dateien/verbindungen`;

/**
 * Starts signing in: where the person is sent – the service's own page, or back to
 * „Verbindungen“ when it works already or cannot be signed in to (the row says why).
 */
export async function startCloudConnectionSignIn(
  deps: AppDeps,
  userId: string,
  connectionId: string,
): Promise<string> {
  const row = notProposed(await owned(deps, userId, connectionId));
  // An API signs in with what the person typed on the page, never by a sign-in of its own.
  if (row.kind === 'api') throw badRequest('Eine API meldet sich mit ihrem Schlüssel an.');
  const back = connectionsPage(deps, row.workspaceId);
  // Registered there with the way back of Slider's former address (it moved): the service would
  // refuse this one, so Slider registers anew.
  const ways = (row.auth.client as { redirect_uris?: unknown } | undefined)?.redirect_uris;
  if (Array.isArray(ways) && !ways.includes(callbackUrl(deps))) {
    await new Kept(deps, row).invalidateCredentials('client');
  }
  try {
    await open(deps, row, true);
  } catch (error) {
    if (error instanceof SignInNeeded && error.url) return error.url.href;
    const reason =
      error instanceof SignInNeeded ? 'Der Dienst nennt keine Anmeldung.' : reasonOf(error);
    if (reason === null) deps.log.error(`Sign-in for connection ${row.id} failed`, error);
    await deps.db
      .update(cloudConnections)
      .set({
        state: 'failed',
        error: reason ?? 'Die Anmeldung ließ sich nicht starten.',
        updatedAt: deps.clock.now(),
      })
      .where(eq(cloudConnections.id, row.id));
    return back;
  }
  await check(deps, row);
  return back;
}

/** The way back from the service: the code is traded in, the connection asked what it offers. */
export async function finishCloudConnectionSignIn(
  deps: AppDeps,
  userId: string,
  state: string,
  code: string | null,
): Promise<string> {
  const row = await owned(deps, userId, state.split('.')[0] ?? '');
  const back = connectionsPage(deps, row.workspaceId);
  // Only the sign-in that was started here ends here.
  if (!row.auth.state || row.auth.state !== state)
    throw badRequest('Die Anmeldung ist abgelaufen.');
  if (!code) return back;
  try {
    const result = await auth(new Kept(deps, row), {
      serverUrl: row.url,
      authorizationCode: code,
      fetchFn: guarded(deps),
    });
    if (result !== 'AUTHORIZED') throw new ServiceError('Die Anmeldung wurde nicht angenommen.');
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === null) deps.log.error(`Sign-in for connection ${row.id} failed`, error);
    await deps.db
      .update(cloudConnections)
      .set({
        state: 'failed',
        error: reason ?? 'Die Anmeldung wurde nicht angenommen.',
        updatedAt: deps.clock.now(),
      })
      .where(eq(cloudConnections.id, row.id));
    return back;
  }
  await check(deps, row);
  return back;
}
