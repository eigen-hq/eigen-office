/**
 * A call moves with the person into the page the desktop app shows next: it reads `data-call` off
 * the page in front before, names the page now in front after the call and tells it with
 * {@link HAND_OVER_EVENT} (`desktop/tabs.mjs`); that one takes the call over (`CallProvider`).
 */
const PREFIX = 'slider-call:';

/** Told by the desktop app once it named this page to take a call over. */
export const HAND_OVER_EVENT = 'slider:call-handover';

/** The call this window is in right now – kept up by `CallProvider`. */
export function setCallToHandOver(callId: string | null): void {
  // Where the desktop app reads it (a script run in the page).
  if (callId) document.documentElement.dataset.call = callId;
  else delete document.documentElement.dataset.call;
}

/**
 * The call stays in this page when the desktop app shows another tab: taken over, it joins anew
 * with the microphone on and without camera or screen. `sharing` (screen or camera): a tab closing
 * still hands it on; `muted`: never – it would come back unmuted.
 */
export function setCallStays(stays: 'sharing' | 'muted' | null): void {
  if (stays) document.documentElement.dataset.callStays = stays;
  else delete document.documentElement.dataset.callStays;
}

/** The call this window was opened to take over – read once, then the name is cleared. */
export function takeHandOver(): string | null {
  if (typeof window === 'undefined' || !window.name.startsWith(PREFIX)) return null;
  const callId = window.name.slice(PREFIX.length);
  window.name = '';
  return callId || null;
}
