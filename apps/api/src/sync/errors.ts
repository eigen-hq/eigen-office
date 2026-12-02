import type { SyncError, SyncErrorCode } from '@slider/shared';
import { ApiError } from '../http/errors';
import { ImportCrashLoop } from '../import/attempts';
import { DeckFileError, MAX_SLIDES } from '../import/parsed';
import { PdfTimedOut } from '../import/pdf-jobs';

/**
 * Maps whatever went wrong while pulling a deck's file to a {@link SyncError} with a German
 * banner text (BER-107). The deck always keeps its last good revision, and the messages say so.
 */

export const SYNC_MESSAGES = {
  access_revoked:
    'Slider hat keinen Zugriff mehr auf die Datei – die Freigabe wurde vermutlich entfernt. Es bleibt die letzte Version sichtbar.',
  not_found: 'Die Datei wurde gelöscht oder verschoben. Slider zeigt weiter die letzte Version.',
  unreachable: 'Die Quelle ist gerade nicht erreichbar. Versuche es später noch einmal.',
  not_a_powerpoint: 'Unter dem Link liegt keine Präsentation (ODP) und kein PDF mehr.',
  internal: 'Die neue Version konnte nicht geholt werden. Versuche es später noch einmal.',
} satisfies Partial<Record<SyncErrorCode, string>>;

/** Banner of a deck archived because its file belongs to someone who left the workspace. */
export const OWNER_LEFT_MESSAGE =
  'Die Präsentation gehört einer Person, die nicht mehr im Workspace ist. Neue Versionen der Datei lassen sich nicht mehr holen, es bleibt die letzte Version sichtbar.';

/**
 * Banner of a deck whose new version doesn't fit into the workspace's storage (BER-151): it
 * waits until something was deleted or the plan upgraded.
 */
export const STORAGE_FULL_MESSAGE =
  'Speicher voll – neue Versionen aus der Quelle lassen sich erst wieder holen, wenn Platz frei ist.';

const PARSE_MESSAGES: Record<DeckFileError['code'], string> = {
  corrupt:
    'Die neue Version ist beschädigt und konnte nicht gelesen werden. Es bleibt die letzte Version sichtbar.',
  encrypted:
    'Die neue Version ist passwortgeschützt und kann nicht gelesen werden. Es bleibt die letzte Version sichtbar.',
  not_a_deck:
    'Die neue Version ist keine Präsentation (ODP) und kein PDF. Es bleibt die letzte Version sichtbar.',
  too_many_slides: `Die neue Version hat mehr als ${MAX_SLIDES} Folien – so große Decks können wir nicht übernehmen. Es bleibt die letzte Version sichtbar.`,
};

/** `null` means "unexpected" – the caller logs it. */
function mapCode(error: unknown): { code: SyncErrorCode; message: string } | null {
  if (error instanceof DeckFileError) {
    return { code: 'parse_failed', message: PARSE_MESSAGES[error.code] };
  }
  if (!(error instanceof ApiError)) return null;
  switch (error.code) {
    case 'source_forbidden':
    case 'forbidden':
      return { code: 'access_revoked', message: SYNC_MESSAGES.access_revoked };
    case 'source_not_found':
    case 'unsupported_link':
    case 'not_found':
      return { code: 'not_found', message: SYNC_MESSAGES.not_found };
    case 'source_unreachable':
      return { code: 'unreachable', message: SYNC_MESSAGES.unreachable };
    case 'not_a_powerpoint':
      return { code: 'not_a_powerpoint', message: SYNC_MESSAGES.not_a_powerpoint };
    case 'file_too_large':
      return { code: 'file_too_large', message: error.message };
    default:
      return null;
  }
}

export function toSyncError(
  error: unknown,
  deckId: string,
  now: Date,
): { error: SyncError; expected: boolean } {
  const mapped = mapCode(error);
  const { code, message } = mapped ?? {
    code: 'internal' as const,
    message: SYNC_MESSAGES.internal,
  };
  return {
    error: {
      code,
      message,
      at: now.toISOString(),
    },
    expected: mapped !== null,
  };
}

/** The banner text for a new file that cannot be parsed. */
export const parseFailedMessage = (error: unknown): string =>
  error instanceof DeckFileError
    ? PARSE_MESSAGES[error.code]
    : error instanceof ImportCrashLoop
      ? CRASH_LOOP_MESSAGE
      : error instanceof PdfTimedOut
        ? PDF_TIMEOUT_MESSAGE
        : SYNC_MESSAGES.internal;

const PDF_TIMEOUT_MESSAGE =
  'Die neue Version zu lesen hat zu lange gedauert – sie ist vermutlich zu aufwendig. Es bleibt die letzte Version sichtbar.';

const CRASH_LOOP_MESSAGE =
  'Die neue Version ist zu groß oder beschädigt – ihr Import wurde mehrmals abgebrochen. Es bleibt die letzte Version sichtbar.';
