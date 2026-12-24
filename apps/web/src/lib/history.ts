/** Which step of the app's way in this tab one is on: the router counts them, 0 the first. */
export const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

/**
 * Whether there is a step back and one forward – read as the page is drawn for its address. Back
 * never out of the app; forward the browser knows alone (`navigation`) – one without it: always.
 */
export const historySteps = () => ({
  back: historyIndex() > 0,
  forward: (window as { navigation?: Navigation }).navigation?.canGoForward ?? true,
});
