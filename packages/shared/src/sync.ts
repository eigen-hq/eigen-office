import { z } from 'zod';

/** The stored states of a deck's revisions. */
export const revisionStatusSchema = z.enum(['pending', 'ready', 'failed']);
export type RevisionStatus = z.infer<typeof revisionStatusSchema>;
