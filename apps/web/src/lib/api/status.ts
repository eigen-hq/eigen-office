import { ApiError } from '../api-client';

/**
 * A 4xx (deleted, access lost) is final: polling it again cannot change the answer. Not a
 * timeout (408) or "too many requests" (429) – those pass.
 */
export const isGoneError = (error: unknown) =>
  error instanceof ApiError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 408 &&
  error.status !== 429;
