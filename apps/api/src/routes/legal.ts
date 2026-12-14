import { Hono } from 'hono';
import { updateLegalTextsInputSchema, type LegalTexts } from '@slider/shared';
import { viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { forbidden } from '../http/errors';
import { readJson } from '../http/validate';
import { requireInstanceAdmin } from '../services/instance-admin';
import { getLegalTexts, saveLegalTexts } from '../services/legal';

/** On a platform the cell's legal texts are the company's, not the office's: none of its own. */
const NONE: LegalTexts = { privacy: null, imprint: null, template: null };
const ON_PLATFORM = 'Impressum und Datenschutz kommen in dieser Zelle von der Plattform.';

/**
 * Privacy policy and imprint (BER-141): anyone reads them, the instance admin writes them – not
 * on a platform (eigen-platform): there the office has none (texts stored before stay, unseen).
 */
export function legalRoutes(deps: AppDeps) {
  return new Hono<ViewerEnv>()
    .get('/legal', async (c) =>
      c.json<LegalTexts>(deps.config.platform ? NONE : await getLegalTexts(deps.db)),
    )
    .put('/legal', viewerMiddleware(deps), async (c) => {
      if (deps.config.platform) throw forbidden(ON_PLATFORM);
      await requireInstanceAdmin(
        deps.db,
        c.var.viewer,
        'Nur der Instanz-Admin pflegt Impressum und Datenschutz.',
      );
      const texts = await readJson(c, updateLegalTextsInputSchema);
      await saveLegalTexts(deps.db, texts, deps.clock.now());
      return c.json<LegalTexts>(await getLegalTexts(deps.db));
    });
}
