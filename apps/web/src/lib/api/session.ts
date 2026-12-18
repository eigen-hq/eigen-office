import type { QueryClient } from '@tanstack/react-query';

/**
 * What a query client does with an error that may mean the session ended (the 401 → login
 * redirect, set up in `app/query-client.ts`). Queries and mutations reach it through the
 * client's caches; API calls outside React Query report their errors with `reportSessionError`.
 */
const sessionErrorHandlers = new WeakMap<QueryClient, (error: unknown) => void>();

export function setSessionErrorHandler(client: QueryClient, handler: (error: unknown) => void) {
  sessionErrorHandlers.set(client, handler);
}
