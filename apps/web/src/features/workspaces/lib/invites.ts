/** `#einladen` on the settings page – the share dialog links here. */
export const INVITE_SECTION_ID = 'einladen';

/**
 * What someone pasted to join: an invite link (`https://…/join/<token>`), a path or the bare
 * code. `null` when it is none of these.
 */
export function parseInviteToken(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const fromPath = /(?:^|\/)join\/([\w-]{16,})(?:[/?#]|$)/.exec(value);
  if (fromPath) return fromPath[1] ?? null;
  return /^[\w-]{16,}$/.test(value) ? value : null;
}
