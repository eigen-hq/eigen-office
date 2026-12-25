import { Hono } from 'hono';
import { z } from 'zod';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import {
  callJoinSchema,
  callMediaSchema,
  callPeerIdSchema,
  callPeerSchema,
  callPersonInviteSchema,
  callSignalSchema,
  companionReportSchema,
  COMPANION_COMMAND_SSE_EVENT,
  COMPANION_SSE_EVENT,
  companionCommandSchema,
  type AccountAuthor,
} from '@slider/shared';
import { requireOwner } from '../auth/access';
import { resolveViewer, viewerMiddleware, type ViewerEnv } from '../auth/viewer';
import type { AppDeps } from '../deps';
import { ApiError, badRequest, notFound } from '../http/errors';
import { assertWithinLimit, fixedWindow } from '../http/rate-limit';
import { readJson } from '../http/validate';
import type { CallHub } from '../services/calls';
import { CompanionHub } from '../services/companion';
import { getCallRecord } from '../services/call-records';

/**
 * Bun notices a closed stream only when it writes to it: the ping is how a tab that vanished
 * without hanging up (crash, lost network) leaves – after this plus the hub's grace period. A tab
 * that is closed or loaded anew hangs up itself (`pagehide`).
 */
const HEARTBEAT_MS = 10_000;
const ACCESS_CHECK_MS = 60_000;
const CALL_EVENT = 'call';
const COMPANION_EVENT = COMPANION_SSE_EVENT;
/** LiveKit's webhooks are a few hundred bytes of JSON. */
const MAX_SFU_EVENT_BYTES = 64 * 1024;

/**
 * Calls (`services/calls.ts`): one stream per tab of a signed-in person, open on every page, and
 * the steps of a call – start or join one in a conversation, ring someone in, hang up, decline,
 * tell what is on, pass a signal to another tab. Account members only; who sees a conversation may
 * call in it.
 */
const HOUR_MS = 60 * 60_000;

export function callRoutes(
  deps: AppDeps,
  calls: CallHub,
  companion = new CompanionHub(() => deps.clock.now().getTime()),
) {
  const viewer = viewerMiddleware(deps);
  // A talk of an hour stepped on from the phone: a few hundred steps.
  const commandWindow = fixedWindow({ limit: 1_200, windowMs: HOUR_MS, clock: deps.clock });
  // Each tab says it on every change, settled, and once a minute while in use.
  const reportWindow = fixedWindow({ limit: 1_200, windowMs: 10 * 60_000, clock: deps.clock });
  // Each rings at the person again.
  const inviteWindow = fixedWindow({ limit: 20, windowMs: 60_000, clock: deps.clock });
  const me = (c: { var: ViewerEnv['Variables'] }) => {
    requireOwner(c.var.viewer);
    return c.var.viewer.author as AccountAuthor;
  };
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
          // The phone beside the computer hears on the same stream what the computer shows.
          const leaveCompanion = companion.connect(
            userId,
            peer.data,
            (event) => {
              if (!open()) return;
              stream
                .writeSSE({ event: COMPANION_EVENT, data: JSON.stringify(event) })
                .catch(() => {});
            },
            (command) => {
              if (!open()) return false;
              stream
                .writeSSE({ event: COMPANION_COMMAND_SSE_EVENT, data: JSON.stringify(command) })
                .catch(() => {});
              return true;
            },
          );
          stream.onAbort(() => {
            leave();
            leaveCompanion();
          });
          let checkedAt = Date.now();
          try {
            await stream.write(': open\n\n');
            while (open()) {
              await stream.sleep(HEARTBEAT_MS);
              if (!open()) break;
              // In use or presenting of a tab that stopped saying so runs out: heard now.
              companion.refresh(userId);
              if (Date.now() - checkedAt >= ACCESS_CHECK_MS) {
                checkedAt = Date.now();
                const current = await resolveViewer(c, deps, { readOnly: true }).catch(() => null);
                if (current?.author.id !== userId) break;
              }
              await stream.write(': ping\n\n');
            }
          } finally {
            leave();
            leaveCompanion();
          }
        });
      })
      /** What this tab is (phone or desk), whether it is in front, and what its page is about. */
      .post('/calls/companion', viewer, async (c) => {
        const userId = me(c).id;
        assertWithinLimit(
          c,
          reportWindow.hit(userId),
          'Zu viele Meldungen. Bitte warte einen Moment.',
        );
        companion.report(userId, await readJson(c, companionReportSchema));
        return c.body(null, 204);
      })
      /**
       * The phone asks the computer it shows to step a slide show on or open a page – handed to
       * that one tab of the same person. 404: no computer of theirs is there.
       */
      .post('/calls/companion/command', viewer, async (c) => {
        const userId = me(c).id;
        assertWithinLimit(
          c,
          commandWindow.hit(userId),
          'Zu viele Schritte vom Handy. Bitte warte einen Moment.',
        );
        const { command } = await readJson(c, z.object({ command: companionCommandSchema }));
        const asked = companion.command(userId, command);
        if (asked === 'none') throw notFound('Kein Computer verbunden.');
        if (asked === 'busy')
          throw new ApiError(409, 'bad_request', 'Am Computer läuft gerade ein Anruf.');
        return c.body(null, 204);
      })
  );
}
