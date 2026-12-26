import { z } from 'zod';

/** The stored states of a deck's revisions. */

/**
 * Why the last automatic update failed. The current revision always stays visible.
 */
export const SYNC_ERROR_CODES = [
  'auth_required',
  'consent_required',
  'not_configured',
  'access_revoked',
  'not_found',
  'unreachable',
  'not_a_powerpoint',
  'file_too_large',
  'parse_failed',
  'internal',
] as const;
export const syncErrorCodeSchema = z.enum(SYNC_ERROR_CODES);
export type SyncErrorCode = z.infer<typeof syncErrorCodeSchema>;

const count = z.number().int().min(0);

/** What one new revision changed, with a ready-made German sentence. */
export const syncSummarySchema = z.object({
  slidesModified: count,
  slidesNew: count,
  slidesDeleted: count,
  slidesMoved: count,
  commentsNew: count,
  commentsUpdated: count,
  commentsRemoved: count,
  /** e.g. "3 Folien geändert, 1 neu, 1 gelöscht, 5 neue Kommentare aus PowerPoint". */
  text: z.string(),
});
export type SyncSummary = z.infer<typeof syncSummarySchema>;

/** How a slide of the current revision relates to the previous revision (BER-108). */
export const slideDiffStatusSchema = z.enum(['unchanged', 'moved', 'modified', 'new']);
export type SlideDiffStatus = z.infer<typeof slideDiffStatusSchema>;

export const revisionStatusSchema = z.enum(['pending', 'ready', 'failed']);
export type RevisionStatus = z.infer<typeof revisionStatusSchema>;

/**
 * `edit`: Slider changed the PowerPoint itself (the removed slide insert, BER-128). No longer
 * written, but older revisions may still carry it.
 */
export const revisionTriggerSchema = z.enum(['initial', 'poll', 'manual', 'upload', 'edit']);
export type RevisionTrigger = z.infer<typeof revisionTriggerSchema>;
