import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import {
  callJoinSchema,
  callMediaSchema,
  callPeerIdSchema,
  callPeerSchema,
  callPersonInviteSchema,
  callSignalSchema,
} from '@slider/shared';
import { resolveViewer, viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { badRequest } from '../http/errors';
import { assertWithinLimit, fixedWindow } from '../http/rate-limit';
import { readJson } from '../http/validate';
import type { CallHub } from '../services/calls';
import { getCallRecord } from '../services/call-records';

/**
 * Bun notices a closed stream only when it writes to it: the ping is how a tab that vanished
 * without hanging up (crash, lost network) leaves – after this plus the hub's grace period. A tab
 * that is closed or loaded anew hangs up itself (`pagehide`).
 */
const HEARTBEAT_MS = 10_000;
const ACCESS_CHECK_MS = 60_000;
const CALL_EVENT = 'call';
/** LiveKit's webhooks are a few hundred bytes of JSON. */
const MAX_SFU_EVENT_BYTES = 64 * 1024;

/**
 * Calls (`services/calls.ts`): one stream per tab of a signed-in person, open on every page, and
 * the steps of a call – start or join one in a conversation, ring someone in, hang up, decline,
 * tell what is on, pass a signal to another tab. Account members only; who sees a conversation may
 * call in it.
 */
export function callRoutes(deps: AppDeps, calls: CallHub) {
  const viewer = viewerMiddleware(deps);
  // Each rings at the person again.
  const inviteWindow = fixedWindow({ limit: 20, windowMs: 60_000, clock: deps.clock });
  const me = (c: { var: ViewerEnv['Variables'] }) => c.var.viewer.author;
  return (
    new Hono<ViewerEnv>()
      /**
       * LiveKit's webhook (where it forwards the media): no session – signed with the key pair it
       * shares with this server (`Authorization`, a JWT over the body's hash). Anything else is 401.
       */
      .post(
        '/calls/livekit',
        bodyLimit({
          maxSize: MAX_SFU_EVENT_BYTES,
          onError: (c) => c.body(null, 413),
        }),
        async (c) => {
          const sfu = calls.sfu;
          if (!sfu) return c.body(null, 404);
          const event = await sfu
            .event(await c.req.text(), c.req.header('authorization'))
            .catch(() => null);
          if (!event) return c.body(null, 401);
          calls.sfuEvent(event);
          return c.body(null, 204);
        },
      )
      .post('/chat/channels/:channelId/call', viewer, async (c) => {
        const input = await readJson(c, callJoinSchema);
        return c.json(await calls.join(deps, me(c), c.req.param('channelId'), input));
      })
      // A call that is over: when, how long, who – and what older ones hold beside.
      .get('/calls/:callId/record', viewer, async (c) => {
        me(c);
        return c.json(await getCallRecord(deps, c.var.viewer, c.req.param('callId')));
      })
      // A member of the workspace rung into the call from inside it.
      .post('/calls/:callId/invite', viewer, async (c) => {
        const input = await readJson(c, callPersonInviteSchema);
        assertWithinLimit(
          c,
          inviteWindow.hit(me(c).id),
          'Zu viele Einladungen auf einmal. Bitte warte einen Moment.',
        );
        return c.json(await calls.invite(deps, me(c), c.req.param('callId'), input));
      })
      .post('/calls/:callId/leave', viewer, async (c) => {
        const { peerId } = await readJson(c, callPeerSchema);
        calls.leave(c.req.param('callId'), me(c).id, peerId);
        return c.body(null, 204);
      })
      .post('/calls/:callId/decline', viewer, (c) => {
        calls.decline(c.req.param('callId'), me(c).id);
        return c.body(null, 204);
      })
      .post('/calls/:callId/media', viewer, async (c) => {
        const input = await readJson(c, callMediaSchema);
        return c.json(calls.media(c.req.param('callId'), me(c).id, input));
      })
      .post('/calls/:callId/signal', viewer, async (c) => {
        const { from, to, signal } = await readJson(c, callSignalSchema);
        calls.signal(c.req.param('callId'), me(c).id, from, to, signal);
        return c.body(null, 204);
      })
      /** The calls the person sees and the signals for this tab – open on every page. */
      .get('/calls/live', viewer, async (c) => {
        const userId = me(c).id;
        const peer = callPeerIdSchema.safeParse(c.req.query('peer'));
        if (!peer.success) throw badRequest('Ungültige Tab-Kennung.');
        c.header('X-Accel-Buffering', 'no');
        return streamSSE(c, async (stream) => {
          const open = () => !stream.aborted && !stream.closed;
          const leave = calls.connect(userId, peer.data, (event) => {
            if (!open()) return;
            stream.writeSSE({ event: CALL_EVENT, data: JSON.stringify(event) }).catch(() => {});
          });
          stream.onAbort(leave);
          let checkedAt = Date.now();
          try {
            await stream.write(': open\n\n');
            while (open()) {
              await stream.sleep(HEARTBEAT_MS);
              if (!open()) break;
              if (Date.now() - checkedAt >= ACCESS_CHECK_MS) {
                checkedAt = Date.now();
                const current = await resolveViewer(c, deps, { readOnly: true }).catch(() => null);
                if (current?.author.id !== userId) break;
              }
              await stream.write(': ping\n\n');
            }
          } finally {
            leave();
          }
        });
      })
  );
}
