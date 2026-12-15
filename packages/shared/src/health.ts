import { z } from 'zod';

/**
 * `GET /health`. `bootId` is new with every start of the server process. `version`: the release
 * it runs (`null` from a checkout) – an app left open takes a new one over by it
 * (`lib/app-version.ts`). Older servers leave both out.
 */
export const healthSchema = z.object({
  ok: z.boolean(),
  bootId: z.string().optional(),
  version: z.string().nullable().optional(),
});
export type Health = z.infer<typeof healthSchema>;
