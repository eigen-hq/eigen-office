import { z } from 'zod';

/**
 * `POST /voice/:sessionId/live` – where the browser streams the microphone to show the words as
 * they are spoken (the workspace's `live` key): the service's WebSocket, a token for it that
 * soon expires (asked anew for each connection) and the words to listen for. `null` without a
 * `live` key – then only what `voice` made of the pieces is shown.
 */
export const voiceLiveSchema = z
  .object({
    provider: z.literal('mistral'),
    url: z.string(),
    token: z.string(),
    expiresAt: z.string(),
    terms: z.array(z.string()),
  })
  .nullable();
export type VoiceLive = z.infer<typeof voiceLiveSchema>;
