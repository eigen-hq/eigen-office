import type { webcrypto } from 'node:crypto';

type JsonWebKey = webcrypto.JsonWebKey;
import type { Clock } from '../clock';
import type { OidcConfig } from '../config';
import { decodeJwtPayload, validateIdToken, type IdTokenClaims } from './id-token';

/**
 * Generic OpenID Connect login (BER-129) – Authentik, Keycloak, Zitadel, … – and the built-in
 * Google login, which is the same flow against `https://accounts.google.com`.
 * Authorization code flow with PKCE, state and nonce; the endpoints come from discovery.
 */

type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  /** RP-initiated logout (OIDC RP-Initiated Logout 1.0), where the provider offers it. */
  end_session_endpoint?: string;
  /** The provider's signing keys – for back-channel logout tokens, which come from outside. */
  jwks_uri?: string;
}

/** What a code or a refresh token was traded for. */
export interface OidcTokens {
  claims: IdTokenClaims;
  idToken: string;
  /** `null`: the provider gave none (or, on a refresh, kept the old one valid). */
  refreshToken: string | null;
  /** The access token of the sign-in and when it ends (ms) – `null` when none came. */
  accessToken?: string | null;
  accessExpiresAt?: number | null;
}

/** What a refresh gave: the ID token's claims when it sent one, and the access token. */
export interface RefreshedTokens {
  claims: IdTokenClaims | null;
  idToken: string | null;
  refreshToken: string;
  /** `null`: the provider sent none. */
  accessToken: string | null;
  /** When it ends (ms); `null` with no access token or no `expires_in`. */
  accessExpiresAt: number | null;
}

/** An answer's access token and when it ends – by `expires_in`, else its own `exp`. */
function accessOf(
  body: { access_token?: string; expires_in?: number },
  now: number,
): { accessToken: string | null; accessExpiresAt: number | null } {
  const token =
    typeof body.access_token === 'string' && body.access_token ? body.access_token : null;
  if (!token) return { accessToken: null, accessExpiresAt: null };
  if (typeof body.expires_in === 'number' && body.expires_in > 0)
    return { accessToken: token, accessExpiresAt: now + body.expires_in * 1000 };
  try {
    const exp = decodeJwtPayload(token)['exp'];
    return { accessToken: token, accessExpiresAt: typeof exp === 'number' ? exp * 1000 : null };
  } catch {
    return { accessToken: token, accessExpiresAt: null };
  }
}

/** A refresh the provider turned down for good (`invalid_grant`): its session is over. */
export class OidcSessionEnded extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OidcSessionEnded';
  }
}

/** Discovery documents rarely change; re-read them after this long. */
const DISCOVERY_TTL_MS = 60 * 60 * 1000;
/** How soon a token with an unknown key may make us read the keys again. */
const JWKS_REFETCH_MS = 60_000;

export class OidcError extends Error {
  constructor(
    message: string,
    /** The provider silent or failing on its side (no answer, HTTP 5xx) – else it refused. */
    readonly unreachable = false,
  ) {
    super(message);
    this.name = 'OidcError';
  }
}

export class OidcClient {
  private discovery: { value: Discovery; at: number } | null = null;
  /** Also how calls made with its tokens go out (the MCP gateway, `services/app-tools`). */
  readonly fetch: Fetch;

  constructor(
    readonly config: OidcConfig,
    private readonly clock: Clock,
    fetch?: Fetch,
  ) {
    this.fetch = fetch ?? globalThis.fetch;
  }

  private async discover(): Promise<Discovery> {
    const now = this.clock.now().getTime();
    if (this.discovery && now - this.discovery.at < DISCOVERY_TTL_MS) return this.discovery.value;
    const url = `${this.config.issuer}/.well-known/openid-configuration`;
    const response = await this.fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new OidcError(`OIDC discovery at ${url} is unreachable`, true);
    });
    if (!response.ok)
      throw new OidcError(`OIDC discovery failed: HTTP ${response.status}`, response.status >= 500);
    const doc = (await response.json().catch(() => ({}))) as Partial<Discovery>;
    if (!doc.issuer || !doc.authorization_endpoint || !doc.token_endpoint) {
      throw new OidcError('OIDC discovery document is incomplete');
    }
    if (doc.issuer.replace(/\/+$/, '') !== this.config.issuer) {
      throw new OidcError(`OIDC issuer mismatch: ${doc.issuer} ≠ ${this.config.issuer}`);
    }
    if (
      this.config.authorizeOnIssuerHost &&
      !onHostOf(doc.authorization_endpoint, this.config.issuer)
    ) {
      throw new OidcError(
        `OIDC authorization endpoint ${doc.authorization_endpoint} is not https on the issuer's host`,
      );
    }
    const value: Discovery = {
      issuer: doc.issuer,
      authorization_endpoint: doc.authorization_endpoint,
      token_endpoint: doc.token_endpoint,
      ...(typeof doc.end_session_endpoint === 'string'
        ? { end_session_endpoint: doc.end_session_endpoint }
        : {}),
      ...(typeof doc.jwks_uri === 'string' ? { jwks_uri: doc.jwks_uri } : {}),
    };
    this.discovery = { value, at: now };
    return value;
  }

  async authorizeUrl(input: { state: string; challenge: string; nonce: string }): Promise<string> {
    const { authorization_endpoint } = await this.discover();
    const url = new URL(authorization_endpoint);
    for (const [key, value] of Object.entries({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: this.config.redirectUri,
      scope: this.config.scopes,
      state: input.state,
      nonce: input.nonce,
      code_challenge: input.challenge,
      code_challenge_method: 'S256',
      ...this.config.authorizeParams,
    })) {
      url.searchParams.set(key, value);
    }
    return url.toString();
  }

  /** Trades the code for tokens and returns the validated ID token claims. */
  async exchangeCode(code: string, verifier: string, nonce: string): Promise<IdTokenClaims> {
    return (await this.exchangeCodeForTokens(code, verifier, nonce)).claims;
  }

  /** {@link exchangeCode}, keeping the tokens too (managed accounts bind their session to them). */
  async exchangeCodeForTokens(code: string, verifier: string, nonce: string): Promise<OidcTokens> {
    const body = await this.tokenRequest(
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.config.redirectUri,
        code_verifier: verifier,
      },
      30_000,
    );
    if (!body.id_token) throw new OidcError('OIDC token exchange returned no ID token');
    return {
      claims: await this.validate(body.id_token, nonce),
      idToken: body.id_token,
      refreshToken: body.refresh_token ?? null,
      ...accessOf(body, this.clock.now().getTime()),
    };
  }

  /**
   * Asks the provider whether the session behind `refreshToken` still holds (managed accounts,
   * every few minutes). Throws {@link OidcSessionEnded} when it says no (`invalid_grant`: logged
   * out, locked, removed, idle too long) – any other failure is an {@link OidcError}, which says
   * nothing about the person. A new ID token must name the same person (OIDC Core 12.2).
   */
  async refresh(refreshToken: string, sub: string): Promise<RefreshedTokens> {
    const body = await this.tokenRequest(
      { grant_type: 'refresh_token', refresh_token: refreshToken },
      10_000,
    );
    // Rotated or kept: the provider decides (Keycloak rotates by default).
    const next = body.refresh_token ?? refreshToken;
    const access = accessOf(body, this.clock.now().getTime());
    if (!body.id_token) return { claims: null, idToken: null, refreshToken: next, ...access };
    const claims = await this.validate(body.id_token, null);
    if (claims.sub !== sub) throw new OidcSessionEnded('Refreshed ID token names someone else');
    return { claims, idToken: body.id_token, refreshToken: next, ...access };
  }

  /**
   * Trades a person's access token for one with `scope` (OAuth 2.0 Token Exchange, RFC 8693),
   * as this client – on eigen-platform for its MCP gateway (`cell-app-tools`, E-529), with no
   * `audience`, which would drop the person's app roles the gateway checks. A refusal is an
   * {@link OidcError}: it says nothing about the person's session.
   */
  async exchangeToken(
    subjectToken: string,
    scope: string,
  ): Promise<{ accessToken: string; accessExpiresAt: number }> {
    const body = await this.tokenRequest(
      {
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        subject_token: subjectToken,
        subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
        scope,
      },
      10_000,
    ).catch((error: unknown) => {
      if (error instanceof OidcSessionEnded) throw new OidcError(error.message);
      throw error;
    });
    const { accessToken, accessExpiresAt } = accessOf(body, this.clock.now().getTime());
    if (!accessToken || !accessExpiresAt)
      throw new OidcError('OIDC token exchange returned no access token');
    return { accessToken, accessExpiresAt };
  }

  /**
   * Where to send the browser to sign out at the provider too (RP-initiated logout), back to
   * `returnTo` afterwards; `null` when the provider offers no such endpoint.
   */
  async endSessionUrl(idToken: string | null, returnTo: string): Promise<string | null> {
    const { end_session_endpoint } = await this.discover();
    if (!end_session_endpoint) return null;
    const url = new URL(end_session_endpoint);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('post_logout_redirect_uri', returnTo);
    if (idToken) url.searchParams.set('id_token_hint', idToken);
    return url.toString();
  }

  /** The provider's signing keys (`jwks_uri`), re-read with the discovery document. */
  async signingKeys(): Promise<JsonWebKey[]> {
    const now = this.clock.now().getTime();
    if (this.jwks && now - this.jwks.at < DISCOVERY_TTL_MS) return this.jwks.keys;
    // Many at once (a burst of tokens with an unknown key) share one fetch.
    this.jwksFetch ??= this.fetchSigningKeys(now).finally(() => {
      this.jwksFetch = null;
    });
    return this.jwksFetch;
  }

  private jwksFetch: Promise<JsonWebKey[]> | null = null;

  private async fetchSigningKeys(now: number): Promise<JsonWebKey[]> {
    const { jwks_uri } = await this.discover();
    if (!jwks_uri) throw new OidcError('OIDC provider names no jwks_uri');
    const response = await this.fetch(jwks_uri, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new OidcError('OIDC jwks_uri is unreachable', true);
    });
    const doc = (await response.json().catch(() => ({}))) as { keys?: unknown };
    if (!response.ok || !Array.isArray(doc.keys))
      throw new OidcError('OIDC JWKS is unreadable', response.status >= 500);
    const keys = doc.keys as JsonWebKey[];
    this.jwks = { keys, at: now };
    return keys;
  }

  /**
   * Forgets the cached keys: a token signed with a key we don't know yet asks again (rotation).
   * At most once a minute – anyone can send a token with a made-up key (`/api/mcp`, logout).
   */
  forgetSigningKeys(): void {
    if (this.jwks && this.clock.now().getTime() - this.jwks.at < JWKS_REFETCH_MS) return;
    this.jwks = null;
  }

  private jwks: { keys: JsonWebKey[]; at: number } | null = null;

  private async validate(idToken: string, nonce: string | null): Promise<IdTokenClaims> {
    const discovery = await this.discover();
    const aliases = this.config.issuerAliases ?? [];
    return validateIdToken(idToken, {
      issuer: aliases.length
        ? (iss) => [discovery.issuer, ...aliases].some((known) => sameIssuer(iss, known))
        : discovery.issuer,
      clientId: this.config.clientId,
      nonce,
      now: this.clock.now(),
    });
  }

  private async tokenRequest(params: Record<string, string>, timeoutMs: number) {
    const discovery = await this.discover();
    const response = await this.fetch(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        ...params,
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => {
      throw new OidcError('OIDC token endpoint is unreachable', true);
    });
    const body = (await response.json().catch(() => ({}))) as {
      id_token?: string;
      refresh_token?: string;
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (body.error === 'invalid_grant') {
      throw new OidcSessionEnded(`OIDC ${params['grant_type']}: invalid_grant`);
    }
    if (!response.ok) {
      throw new OidcError(
        `OIDC ${params['grant_type']} failed: ${body.error ?? `HTTP ${response.status}`} ${body.error_description ?? ''}`,
        response.status >= 500,
      );
    }
    return body;
  }
}

/** Whether `url` is https on the same host (and port) as `issuer`. */
function onHostOf(url: string, issuer: string): boolean {
  try {
    const target = new URL(url);
    return target.protocol === 'https:' && target.host === new URL(issuer).host;
  } catch {
    return false;
  }
}

const sameIssuer = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');
