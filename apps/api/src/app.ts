import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { etag } from 'hono/etag';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { API_PREFIX, MCP_PATH } from '@slider/shared';
import { InstanceGate } from './auth/instance-gate';
import type { AppDeps } from './deps';
import { CSP_REPORT_PATH, sfuOrigins } from './http/csp';
import { errorHandler, notFoundHandler } from './http/errors';
import { healthCheck, trustProxy } from './http/hosting';
import { WorkspacePresence } from './realtime/workspace-presence';
import { sameOriginWrites } from './http/same-origin';
import { desktopGuard } from './http/desktop-guard';
import { mcpRoutes } from './routes/mcp';
import { serveWebApp } from './http/static';
import { authRoutes } from './routes/auth';
import { scimRoutes } from './routes/scim';
import { desktopCloudRoutes } from './routes/desktop-cloud';
import { desktopLoginRoutes } from './routes/desktop-login';
import { filesRoutes } from './routes/files';
import { contactRoutes } from './routes/contact';
import { cspReportRoutes } from './routes/csp-report';
import { instanceAdminRoutes } from './routes/instance-admin';
import { meRoutes } from './routes/me';
import { userPicturesRoutes } from './routes/user-pictures';
import { installedFontRoutes } from './routes/installed-fonts';
import { workspaceColorRoutes } from './routes/workspace-colors';
import { workspaceEmojiRoutes } from './routes/workspace-emoji';
import { workspacesRoutes } from './routes/workspaces';
import { cloudRoutes } from './routes/cloud';
import { documentsRoutes } from './routes/documents';
import { cloudAgentRoutes } from './routes/cloud-agents';
import { chatRoutes } from './routes/chat';
import { callRoutes } from './routes/calls';
import { mailRoutes } from './routes/mail';
import { attachmentRoutes } from './routes/attachments';
import { todoRoutes } from './routes/todos';
import { calendarRoutes } from './routes/calendars';
import { draftsRoutes } from './routes/drafts';
import { CallHub } from './services/calls';
import { livekitSfu } from './services/call-sfu';
import { keepCall } from './services/call-records';
import { runInBackground } from './background-work';
import { cloudConnectionRoutes } from './routes/cloud-connections';
import { cloudChatRoutes } from './routes/cloud-chat';
import { cloudTusRoutes } from './routes/cloud-tus';
import { DocumentLive } from './services/documents';
import { configureFileUrls } from './storage/file-urls';

export function createApp(appDeps: AppDeps) {
  configureFileUrls(appDeps.config.secret);
  const presence = appDeps.presence ?? new WorkspacePresence(() => appDeps.clock.now().getTime());
  // Who has a page open: an app's change over MCP reaches them as one made there.
  const documentLive = appDeps.documentLive ?? new DocumentLive();
  // Calls: who is in which, and the signals between their browsers – in memory.
  const calls = new CallHub(appDeps.config.calls?.iceServers ?? [], {
    // `deps` is made below; the hook runs only once a call is over.
    keep: (call) =>
      runInBackground(deps, () =>
        keepCall(deps, call).catch((error: unknown) =>
          deps.log.warn('Calls: a call was not kept', { callId: call.id, error }),
        ),
      ),
    turnSecret: appDeps.config.calls?.turnSecret ?? null,
    // LiveKit forwards the media where there is one; else the browsers send to each other.
    sfu: appDeps.config.calls?.sfu ? livekitSfu(appDeps.config.calls.sfu, appDeps.log) : null,
    now: () => appDeps.clock.now().getTime(),
  });
  const deps: AppDeps = { ...appDeps, presence, documentLive };
  const app = new Hono();

  if (deps.config.env === 'development') {
    // Call signals come many times a second – not worth a log line.
    const log = logger();
    const livePosts = [`${API_PREFIX}/calls/`];
    app.use((c, next) => (livePosts.some((p) => c.req.path.startsWith(p)) ? next() : log(c, next)));
  }
  // gzip for the web app, the API's JSON and SVG slides – also behind a proxy that doesn't
  // compress (nginx's and Traefik's defaults). Skips the live stream (text/event-stream, it would
  // be buffered), ranges and what is compressed already (WebP, audio, video).
  app.use(compress());
  // The desktop's local server: this machine and the app only (DNS rebinding, other browsers).
  if (deps.config.desktop) {
    app.use(desktopGuard(deps.config.secret, [`${API_PREFIX}/health`]));
  }
  // `same-site`: the web dev server (another port on localhost) may embed slide images.
  // `same-origin-allow-popups`: a window the page opens keeps the page's handle on it.
  app.use(
    secureHeaders({
      crossOriginResourcePolicy: 'same-site',
      crossOriginOpenerPolicy: 'same-origin-allow-popups',
    }),
  );
  app.use(cors({ origin: deps.config.webOrigin, credentials: true }));
  // Browsers post CSP reports on their own (Origin missing or `null`); a report changes nothing.
  // The platform's MCP gateway calls with a bearer token, never the session cookie: no CSRF there.
  // The login provider's back-channel logout comes from its server (`routes/auth`), signed.
  app.use(
    sameOriginWrites(deps.config.webOrigin, [
      CSP_REPORT_PATH,
      `${API_PREFIX}/auth/oidc/backchannel-logout`,
      MCP_PATH,
    ]),
  );
  if (deps.config.hosting?.trustProxy) app.use(trustProxy());
  // Before the instance gate: reports come from any page, also before the instance is claimed.
  app.route(API_PREFIX, cspReportRoutes(deps));
  // No instance admin yet: signed-in accounts enter the setup token before anything else.
  const gate = new InstanceGate(deps);
  app.use(`${API_PREFIX}/*`, gate.middleware);

  const api = new Hono()
    .route('/', meRoutes(deps))
    .route('/', userPicturesRoutes(deps))
    .route('/', workspaceEmojiRoutes(deps))
    .route('/', workspaceColorRoutes(deps))
    .route('/', installedFontRoutes(deps))
    .route('/', contactRoutes(deps))
    .route('/', instanceAdminRoutes(deps))
    .route('/', scimRoutes(deps))
    .route('/', mcpRoutes(deps, documentLive))
    .route('/', workspacesRoutes(deps, presence))
    .route('/', cloudTusRoutes(deps))
    .route('/', documentsRoutes(deps, documentLive))
    .route('/', cloudRoutes(deps))
    .route('/', cloudChatRoutes(deps))
    .route('/', cloudAgentRoutes(deps))
    .route('/', chatRoutes(deps))
    .route('/', callRoutes(deps, calls))
    .route('/', mailRoutes(deps))
    .route('/', attachmentRoutes(deps))
    .route('/', todoRoutes(deps))
    .route('/', calendarRoutes(deps))
    .route('/', draftsRoutes(deps))
    .route('/', cloudConnectionRoutes(deps))
    .route('/', authRoutes(deps))
    .route('/', desktopLoginRoutes(deps))
    .route('/', desktopCloudRoutes(deps));

  // Self-hosting: health check for Docker and uptime monitors, before any auth middleware.
  app.get(`${API_PREFIX}/health`, healthCheck(deps));
  app.route(API_PREFIX, api);
  app.route('/files', filesRoutes(deps));

  // Self-hosting: the built web app from the same origin as the API.
  const webDist = deps.config.hosting?.webDistDir;
  if (webDist) {
    // The head pictures are asked again on every load, but sent only when they changed.
    app.use('/covers/*', etag());
    app.use(
      serveWebApp(
        webDist,
        [API_PREFIX, '/files'],
        deps.log,
        sfuOrigins(deps.config.calls?.sfu?.url),
      ),
    );
  }

  app.onError(errorHandler(deps.log));
  app.notFound(notFoundHandler);
  return app;
}
