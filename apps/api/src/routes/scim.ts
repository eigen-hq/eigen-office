import { createHash, timingSafeEqual } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { userIdentities, users, type UserRow } from '../db/schema';
import { releasedEmail } from '../authors';
import type { AppDeps } from '../deps';
import { isUniqueViolation } from '../http/errors';
import { normalizeEmail, providerSubjects, randomColor } from '../services/accounts';
import { joinCompany, setRetired } from '../services/managed-accounts';

/**
 * SCIM 2.0 (RFC 7643/7644) for accounts run by the OIDC provider (`OIDC_MANAGED` with
 * `SCIM_TOKEN`): the provider creates, changes and retires people here, so they exist before
 * their first login – to share with, assign and mention – and lose every way in when they go.
 *
 * - A person is a `User`: `id` ours, `externalId` the provider's subject (Keycloak's user id, the
 *   ID token's `sub` – their login finds the account by it), `userName` and `emails[0]` the
 *   address, `displayName`/`name` the name, `active`.
 * - `active: false` retires them (`setRetired`): signs in nowhere, sessions, the desktop app,
 *   calendar links and AI apps end; their data stays. `true` lets them in again.
 * - `DELETE` retires them for good: the account and what they made stay with the company (Eigen
 *   Office never deletes a person's work because a directory said so), the address is free for
 *   someone else. Only a `POST` with the same `externalId` takes the account back; another one is
 *   another person, though the address is the same, and gets an account of their own.
 * - Groups are not kept here: who is admin comes with every login (`groups` claim).
 * Filters: `externalId eq "…"`, `userName eq "…"`, `emails.value eq "…"`. Bearer `SCIM_TOKEN`.
 */

const USER_SCHEMA = 'urn:ietf:params:scim:schemas:core:2.0:User';
const LIST_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse';
const ERROR_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:Error';
const PATCH_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const SCIM_CONTENT_TYPE = 'application/scim+json';
const MAX_PAGE = 200;

const userInputSchema = z.object({
  externalId: z.string().min(1).max(500),
  userName: z.string().max(500).optional(),
  displayName: z.string().max(500).optional(),
  name: z
    .object({
      formatted: z.string().max(500).optional(),
      givenName: z.string().max(250).optional(),
      familyName: z.string().max(250).optional(),
    })
    .optional(),
  emails: z
    .array(z.object({ value: z.string().max(500), primary: z.boolean().optional() }))
    .optional(),
  active: z.boolean().optional(),
});
type UserInput = z.infer<typeof userInputSchema>;

const patchSchema = z.object({
  Operations: z
    .array(
      z.object({
        op: z.string().transform((op) => op.toLowerCase()),
        path: z.string().optional(),
        value: z.unknown().optional(),
      }),
    )
    .min(1),
});

/** A 4xx in SCIM's own shape (the middleware rewrites the app's answer); never logged as a fault. */
class ScimError extends HTTPException {
  constructor(
    override readonly status: 400 | 401 | 404 | 409,
    message: string,
    readonly scimType?: string,
  ) {
    super(status, { message });
  }
}

const sameToken = (given: string, expected: string) => {
  // Hashed first: equal lengths for the comparison, nothing learned from the time it takes.
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
};

/** The address of a SCIM user: the primary email, else the first, else a `userName` that is one. */
function emailOf(input: Pick<UserInput, 'emails' | 'userName'>): string | null {
  const emails = input.emails ?? [];
  const value = (emails.find((e) => e.primary) ?? emails[0])?.value ?? input.userName;
  return value && value.includes('@') ? normalizeEmail(value) : null;
}

function nameOf(input: Pick<UserInput, 'displayName' | 'name'>, email: string): string {
  const given = [input.name?.givenName, input.name?.familyName].filter(Boolean).join(' ');
  return (
    input.displayName?.trim() ||
    input.name?.formatted?.trim() ||
    given.trim() ||
    email.slice(0, email.indexOf('@'))
  );
}

export function scimRoutes(deps: AppDeps) {
  const base = `${deps.config.webOrigin}/api/scim/v2`;

  const toResource = (user: UserRow, externalId: string) => ({
    schemas: [USER_SCHEMA],
    id: user.id,
    externalId,
    userName: user.email,
    displayName: user.name,
    name: { formatted: user.name },
    emails: [{ value: user.email, primary: true }],
    active: user.blockedAt === null,
    meta: {
      resourceType: 'User',
      created: user.createdAt.toISOString(),
      location: `${base}/Users/${user.id}`,
    },
  });

  /** The people the provider made known here: accounts with its login, by our id. */
  const linked = async (where?: ReturnType<typeof eq>) =>
    deps.db
      .select({ user: users, externalId: userIdentities.subject })
      .from(userIdentities)
      .innerJoin(users, eq(users.id, userIdentities.userId))
      .where(and(eq(userIdentities.provider, 'oidc'), where))
      .orderBy(asc(users.createdAt), asc(users.id));

  const find = async (id: string) => {
    const [row] = await linked(eq(users.id, id));
    if (!row) throw new ScimError(404, `User ${id} not found`);
    return row;
  };

  const send = (c: Context, body: unknown, status: 200 | 201 = 200) => {
    c.header('Content-Type', SCIM_CONTENT_TYPE);
    c.header('Cache-Control', 'no-store');
    return c.body(JSON.stringify(body), status);
  };

  const readBody = async (c: Context) => {
    try {
      return (await c.req.json()) as unknown;
    } catch {
      throw new ScimError(400, 'The body is no JSON', 'invalidSyntax');
    }
  };

  const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ScimError(400, parsed.error.message, 'invalidValue');
    return parsed.data;
  };

  /** Writes name and address; refuses an address another account has. */
  const writeProfile = async (user: UserRow, name: string, email: string) => {
    try {
      await deps.db.update(users).set({ name, email }).where(eq(users.id, user.id));
    } catch (error) {
      if (isUniqueViolation(error)) throw new ScimError(409, `${email} is taken`, 'uniqueness');
      throw error;
    }
  };

  const create = async (input: UserInput) => {
    const email = emailOf(input);
    if (!email) throw new ScimError(400, 'A user needs an email address', 'invalidValue');
    const [known] = await linked(eq(userIdentities.subject, input.externalId));
    if (known) throw new ScimError(409, `${input.externalId} exists`, 'uniqueness');
    const name = nameOf(input, email);
    const now = deps.clock.now();
    const user = await deps.db.transaction(async (tx) => {
      // Removed here before under this very subject: the same person, their account comes back.
      const gone = and(
        eq(userIdentities.provider, 'oidc_gone'),
        eq(userIdentities.subject, input.externalId),
      );
      const [returning] = await tx
        .select({ id: userIdentities.userId })
        .from(userIdentities)
        .where(gone);
      // An account with the address already: theirs only if the provider never knew it (from before
      // it ran the accounts). Another subject is another person, though the address is the same.
      const [holder] = await tx.select().from(users).where(eq(users.email, email));
      let adopted: string | undefined;
      if (holder && holder.id !== returning?.id) {
        const subjects = await providerSubjects(tx, holder.id);
        if (subjects.some((one) => one.provider === 'oidc'))
          throw new ScimError(409, `${email} is taken`, 'uniqueness');
        // Removed before addresses were let go of (`DELETE`): now.
        if (holder.blockedAt || subjects.length > 0)
          await tx
            .update(users)
            .set({ email: releasedEmail(holder.id) })
            .where(eq(users.id, holder.id));
        else if (returning) throw new ScimError(409, `${email} is taken`, 'uniqueness');
        else adopted = holder.id;
      }
      const known = returning?.id ?? adopted;
      const [row] = known
        ? await tx.update(users).set({ name, email }).where(eq(users.id, known)).returning()
        : await tx
            .insert(users)
            .values({
              id: crypto.randomUUID(),
              name,
              email,
              color: randomColor(),
              createdAt: now,
            })
            .returning();
      if (!row) throw new Error('User upsert returned no row');
      if (returning) await tx.update(userIdentities).set({ provider: 'oidc', email }).where(gone);
      else
        await tx.insert(userIdentities).values({
          provider: 'oidc',
          subject: input.externalId,
          userId: row.id,
          email,
          createdAt: now,
        });
      return row;
    });
    await joinCompany(deps, user);
    await setRetired(deps, user.id, input.active === false);
    deps.log.info(`SCIM: ${user.id} provisioned`);
    return find(user.id);
  };

  const replace = async (id: string, input: UserInput) => {
    const row = await find(id);
    if (row.externalId !== input.externalId) {
      throw new ScimError(400, 'externalId is immutable', 'mutability');
    }
    const email = emailOf(input) ?? row.user.email;
    await writeProfile(row.user, nameOf(input, email), email);
    if (input.active !== undefined) await setRetired(deps, id, !input.active);
    return find(id);
  };

  const patch = async (id: string, body: unknown) => {
    const { Operations } = parse(patchSchema, body);
    let row = await find(id);
    for (const operation of Operations) {
      if (operation.op !== 'replace' && operation.op !== 'add') {
        throw new ScimError(400, `${operation.op} is not supported`, 'invalidValue');
      }
      // `{ path: "active", value: false }` or `{ value: { active: false, … } }`.
      const values: Record<string, unknown> = operation.path
        ? { [operation.path]: operation.value }
        : ((operation.value as Record<string, unknown> | undefined) ?? {});
      for (const [path, value] of Object.entries(values)) {
        if (path === 'active') {
          const active = value === true || value === 'True' || value === 'true';
          await setRetired(deps, id, !active);
        } else if (path === 'displayName' || path === 'name.formatted') {
          if (typeof value === 'string' && value.trim())
            await writeProfile(row.user, value.trim(), row.user.email);
        } else if (path === 'userName' || path === 'emails' || path.startsWith('emails')) {
          const email =
            path === 'userName' || typeof value === 'string'
              ? emailOf({ userName: String(value) })
              : emailOf({ emails: value as UserInput['emails'] });
          if (email) await writeProfile(row.user, row.user.name, email);
        } else if (path === 'name' && value && typeof value === 'object') {
          const name = nameOf({ name: value as UserInput['name'] }, row.user.email);
          await writeProfile(row.user, name, row.user.email);
        }
        // Anything else (groups, phone numbers, …) is not kept here.
        row = await find(id);
      }
    }
    return row;
  };

  const app = new Hono()
    .use('/scim/v2/*', async (c, next) => {
      const token = deps.config.auth.managed?.scimToken;
      if (!token) return c.notFound();
      const given = c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
      if (!given || !sameToken(given, token)) {
        c.header('WWW-Authenticate', 'Bearer');
        return c.json({ schemas: [ERROR_SCHEMA], status: '401', detail: 'Unauthorized' }, 401);
      }
      await next();
      // Hono hands a thrown error to the app's error handler and records it here: ours answer
      // in SCIM's own shape.
      const error = c.error;
      if (!(error instanceof ScimError)) return;
      c.res = new Response(
        JSON.stringify({
          schemas: [ERROR_SCHEMA],
          status: String(error.status),
          ...(error.scimType ? { scimType: error.scimType } : {}),
          detail: error.message,
        }),
        { status: error.status, headers: { 'Content-Type': SCIM_CONTENT_TYPE } },
      );
    })
    .get('/scim/v2/ServiceProviderConfig', (c) =>
      send(c, {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
        patch: { supported: true },
        bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
        filter: { supported: true, maxResults: MAX_PAGE },
        changePassword: { supported: false },
        sort: { supported: false },
        etag: { supported: false },
        authenticationSchemes: [
          { type: 'oauthbearertoken', name: 'Bearer token', description: 'SCIM_TOKEN' },
        ],
      }),
    )
    .get('/scim/v2/ResourceTypes', (c) =>
      send(c, {
        schemas: [LIST_SCHEMA],
        totalResults: 1,
        Resources: [
          {
            schemas: ['urn:ietf:params:scim:schemas:core:2.0:ResourceType'],
            id: 'User',
            name: 'User',
            endpoint: '/Users',
            schema: USER_SCHEMA,
          },
        ],
      }),
    )
    .get('/scim/v2/Users', async (c) => {
      const filter = c.req.query('filter');
      const startIndex = Math.max(1, Number(c.req.query('startIndex') ?? 1) || 1);
      const pageSize = Math.min(MAX_PAGE, Math.max(0, Number(c.req.query('count') ?? 100) || 0));
      let rows: Awaited<ReturnType<typeof linked>>;
      if (filter) {
        const match = /^\s*(externalId|userName|emails(?:\.value)?)\s+eq\s+"([^"]*)"\s*$/i.exec(
          filter,
        );
        if (!match) throw new ScimError(400, `Filter not supported: ${filter}`, 'invalidFilter');
        const [, attribute = '', value = ''] = match;
        rows =
          attribute.toLowerCase() === 'externalid'
            ? await linked(eq(userIdentities.subject, value))
            : await linked(eq(users.email, normalizeEmail(value)));
      } else {
        rows = await linked();
      }
      const page = rows.slice(startIndex - 1, startIndex - 1 + pageSize);
      return send(c, {
        schemas: [LIST_SCHEMA],
        totalResults: rows.length,
        startIndex,
        itemsPerPage: page.length,
        Resources: page.map((row) => toResource(row.user, row.externalId)),
      });
    })
    .get('/scim/v2/Users/:id', async (c) => {
      const row = await find(c.req.param('id'));
      return send(c, toResource(row.user, row.externalId));
    })
    .post('/scim/v2/Users', async (c) => {
      const row = await create(parse(userInputSchema, await readBody(c)));
      c.header('Location', `${base}/Users/${row.user.id}`);
      return send(c, toResource(row.user, row.externalId), 201);
    })
    .put('/scim/v2/Users/:id', async (c) => {
      const row = await replace(c.req.param('id'), parse(userInputSchema, await readBody(c)));
      return send(c, toResource(row.user, row.externalId));
    })
    .patch('/scim/v2/Users/:id', async (c) => {
      const body = await readBody(c);
      const schemas = (body as { schemas?: unknown }).schemas;
      if (Array.isArray(schemas) && !schemas.includes(PATCH_SCHEMA)) {
        throw new ScimError(400, 'Not a PatchOp', 'invalidSyntax');
      }
      const row = await patch(c.req.param('id'), body);
      return send(c, toResource(row.user, row.externalId));
    })
    .delete('/scim/v2/Users/:id', async (c) => {
      const row = await find(c.req.param('id'));
      await setRetired(deps, row.user.id, true);
      await deps.db.transaction(async (tx) => {
        await tx
          .update(userIdentities)
          .set({ provider: 'oidc_gone', email: row.user.email })
          .where(and(eq(userIdentities.provider, 'oidc'), eq(userIdentities.userId, row.user.id)));
        await tx
          .update(users)
          .set({ email: releasedEmail(row.user.id) })
          .where(eq(users.id, row.user.id));
      });
      deps.log.info(`SCIM: ${row.user.id} let go of (account and data kept, retired)`);
      return c.body(null, 204);
    });
  return app;
}
