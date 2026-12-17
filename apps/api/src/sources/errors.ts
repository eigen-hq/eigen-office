import { ApiError } from '../http/errors';

// Errors every source adapter may throw; the web app reacts to the codes (A3 card).

export const sourceNotFound = () =>
  new ApiError(
    404,
    'source_not_found',
    'Die Datei wurde nicht gefunden – der Link ist abgelaufen oder wurde gelöscht.',
  );

export const sourceUnreachable = (
  message = 'Der Link konnte gerade nicht geladen werden. Bitte versuche es gleich noch einmal.',
) => new ApiError(502, 'source_unreachable', message);
