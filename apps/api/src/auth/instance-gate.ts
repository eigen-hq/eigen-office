import type { MiddlewareHandler } from 'hono';
import { API_PREFIX } from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { companyWorkspaceOf, managedLoginOnly } from '../services/managed-accounts';

/**
 * What the API refuses where the login provider runs the accounts (`OIDC_MANAGED`, as on
 * eigen-platform): other ways in, and leaving or deleting the company workspace.
 */
export class InstanceGate {
  constructor(private readonly deps: AppDeps) {}

  /**
   * Deleting the company workspace, or anyone leaving it or being removed from it: the provider
   * decides who belongs, and the next login would put them back anyway.
   */
  private async leavesCompany(method: string, path: string): Promise<boolean> {
    if (method !== 'DELETE') return false;
    const match = /^\/workspaces\/([^/]+)(\/members\/[^/]+)?$/.exec(path.slice(API_PREFIX.length));
    if (!match) return false;
    return match[1] === (await companyWorkspaceOf(this.deps.db));
  }

  readonly middleware: MiddlewareHandler = async (c, next) => {
    const { managed, oidc } = this.deps.config.auth;
    if (managed && ownAccountsOnly(c.req.method, c.req.path)) {
      throw managedLoginOnly(oidc?.label ?? 'SSO');
    }
    if (managed && (await this.leavesCompany(c.req.method, c.req.path))) {
      throw new ApiError(
        403,
        'managed_login',
        'Wer zum Firmen-Workspace gehört, legt eure Firmen-Anmeldung fest – er lässt sich weder verlassen noch löschen.',
      );
    }
    await next();
  };
}

/**
 * What only an instance with accounts of its own does – where the provider runs them
 * (`OIDC_MANAGED`) these are refused, whatever the stored settings still say: other logins and
 * passkeys, sign-up by invitation or domain, a company login of a
 * workspace, deleting or blocking accounts and data requests (the provider retires people).
 */
function ownAccountsOnly(method: string, path: string): boolean {
  if (!path.startsWith(`${API_PREFIX}/`)) return false;
  const route = path.slice(API_PREFIX.length);
  if (
    /^\/auth\/(sso|email|passkey)\//.test(route) ||
    route === '/auth/microsoft/login' ||
    route === '/auth/google/login' ||
    route.startsWith('/passkeys/register/') ||
    route.startsWith('/data-requests') ||
    /^\/join\/[^/]+$/.test(route)
  ) {
    return true;
  }
  if (method === 'GET') return false;
  return (
    (method === 'DELETE' && (route === '/me' || route.startsWith('/me/identities/'))) ||
    /^\/instance\/users\/[^/]+\/blocked$/.test(route) ||
    /^\/workspaces\/[^/]+\/(invites|domain|domain-join|sso)(\/|$)/.test(route) ||
    /^\/workspace-invites\/[^/]+\/accept$/.test(route)
  );
}
