import type { MiddlewareHandler } from 'hono';
import { API_PREFIX } from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import { companyWorkspaceOf } from '../services/managed-accounts';

/**
 * Deleting the company workspace, or anyone leaving it or being removed from it, is refused: the
 * platform's login decides who belongs (`services/managed-accounts`), and the next login would put
 * them back anyway. Under the dev login the same, so localhost keeps its one workspace.
 */
export class InstanceGate {
  constructor(private readonly deps: AppDeps) {}

  private async leavesCompany(method: string, path: string): Promise<boolean> {
    if (method !== 'DELETE') return false;
    const match = /^\/workspaces\/([^/]+)(\/members\/[^/]+)?$/.exec(path.slice(API_PREFIX.length));
    if (!match) return false;
    return match[1] === (await companyWorkspaceOf(this.deps.db));
  }

  readonly middleware: MiddlewareHandler = async (c, next) => {
    if (await this.leavesCompany(c.req.method, c.req.path)) {
      throw new ApiError(
        403,
        'managed_login',
        'Wer zum Firmen-Workspace gehört, legt eure Firmen-Anmeldung fest – er lässt sich weder verlassen noch löschen.',
      );
    }
    await next();
  };
}
