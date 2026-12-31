/**
 * What became of an edit that did not go through: refused for good; to be sent again later – the
 * server out of reach (`unreachable`: the editor shows itself offline) or there but not taking
 * it just now (`retry`: tried again quietly); or the session ended – kept until the same account
 * is signed in again.
 */
type SendOutcome = 'refused' | 'unreachable' | 'retry' | 'signedOut';

/** The HTTP status of a failed request; 0 for none (no connection, a network error). */
const statusOf = (error: unknown): number =>
  error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    ? error.status
    : 0;

/**
 * An internal server error (500) may pass – a restart, a hiccup – or come every time (an edit the
 * server cannot apply): tried this often in all, then taken for its answer for good.
 */
const SERVER_ERROR_TRIES = 5;

/**
 * The server there but unable just now (503). Mostly gone a moment later – but a request the
 * server keeps failing on would be tried forever: tried this often in all (backing off, a good
 * minute or less), then taken for its answer for good – refused with why, nothing kept of it
 * on the server.
 */
const BUSY_TRIES = 8;

/**
 * No connection (status 0, or a timeout: 408), or a proxy in between without its server (502,
 * 504, a 503 of its own): out of reach, sent again later however long it takes. The server there but busy – too
 * many at once (429), or unable just now (503) – is tried again the same way,
 * but it answered: not out of reach. A 503 only up to `BUSY_TRIES`, an internal error (500) up to
 * `SERVER_ERROR_TRIES` (`tries`: the server's failed answers, this one included). The session ran out (401), or another account was signed in
 * meanwhile (409 `account_changed`): kept, never dropped for it, and not tried again blindly –
 * the sender waits until the account is signed in again. Anything else is the server's answer
 * for good – not allowed (403) too.
 */
export function sendOutcome(error: unknown, tries = 1): SendOutcome {
  const status = statusOf(error);
  if (status === 401) return 'signedOut';
  if (status === 409 && (error as { code?: unknown }).code === 'account_changed') {
    return 'signedOut';
  }
  if (status === 0 || status === 408 || status === 502 || status === 504) return 'unreachable';
  if (status === 503 && (error as { fromProxy?: unknown }).fromProxy === true) return 'unreachable';
  if (status === 429) return 'retry';
  if (status === 503) return tries < BUSY_TRIES ? 'retry' : 'refused';
  if (status === 500) return tries < SERVER_ERROR_TRIES ? 'retry' : 'refused';
  return 'refused';
}

/** How long to wait before sending again after `attempts` failed tries: 1 s, 2 s, 4 s … 30 s. */
export const retryDelay = (attempts: number) =>
  Math.min(30_000, 1000 * 2 ** Math.max(0, attempts - 1));

/** Stopped by the person – no answer and no lost connection either. */
const isAbort = (error: unknown) => error instanceof Error && error.name === 'AbortError';

/** Sends it now, or – the server out of reach – `wait`s with it; stopped meanwhile, neither. */
export async function orWait<T>(send: () => Promise<T>, wait: () => Promise<T>): Promise<T> {
  if (!navigator.onLine) return wait();
  try {
    return await send();
  } catch (error) {
    if (isAbort(error) || sendOutcome(error) !== 'unreachable') throw error;
    return wait();
  }
}
