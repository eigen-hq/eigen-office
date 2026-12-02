import type { SurfaceEvent, SurfaceInput } from '@slider/shared';
import { postEventStream } from './event-stream';

/**
 * The AI's surface (prototype): a request sent with the surface as it stands, the answer read as
 * it comes (`SurfaceEvent`s) – `surface` is how it is to stand now. Refusals (no AI key, not a
 * member) throw before anything streams; `signal` aborting stops it on the server.
 */
export const askSurface = (
  workspaceId: string,
  input: SurfaceInput,
  onEvent: (event: SurfaceEvent) => void,
  signal?: AbortSignal,
): Promise<void> =>
  postEventStream(`/workspaces/${encodeURIComponent(workspaceId)}/surface`, input, onEvent, signal);
