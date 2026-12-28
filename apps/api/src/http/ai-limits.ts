import type { AppDeps } from '../deps';
import { fixedWindow } from './rate-limit';

const MINUTE_MS = 60_000;

function createWindows(deps: AppDeps) {
  const perMinute = (limit: number) =>
    fixedWindow({ limit, windowMs: MINUTE_MS, clock: deps.clock });
  return {
    // A message to a chat with tools (Cloud, the start, an agent, a to-do): each answer runs up
    // to a dozen turns.
    chatAnswers: perMinute(10),
    // A chat's message made a to-do: the AI names it, past these it keeps the message's words.
    messageTodos: perMinute(20),
    // Cloud's search reads every name of the workspace: typing pauses ask, a loop does not.
    fileSearches: perMinute(120),
    // Post's search opens every subject and address of the person's mail: as often as Cloud's.
    mailSearches: perMinute(120),
    // The chats' search decrypts the latest thousands of messages: as often as Cloud's.
    chatSearches: perMinute(120),
    // A copy takes whole folders along.
    fileCopies: perMinute(30),
    // Everything a KI-App asks over MCP, whatever the tool.
    mcpCalls: perMinute(120),
    // Connecting or checking a service asks a server outside (and its sign-in) each time.
    connectionChecks: perMinute(20),
    // An own picture is decoded whole – up to 160 MB each.
    pictureUploads: perMinute(6),
  };
}

const windows = new WeakMap<AppDeps, ReturnType<typeof createWindows>>();

/**
 * Per-person windows (keyed by account id) for work that costs the workspace's AI key or the
 * server's time – one budget per app. The web routes hit them; what a KI-App asks over MCP counts
 * in `mcpCalls` alone.
 */
export function aiLimits(deps: AppDeps) {
  let found = windows.get(deps);
  if (!found) {
    found = createWindows(deps);
    windows.set(deps, found);
  }
  return found;
}
