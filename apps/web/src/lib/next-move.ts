/**
 * What the link just pressed is, for the navigation it starts (`app/page-moves.ts`): the button that
 * leads back, or a place in the bar at a phone's lower edge – also where that opens the page one was on last.
 */
type Pressed = 'back' | 'tab';

/** The click that navigates follows the press at once; one that leads nowhere is forgotten. */
const FORGOTTEN_MS = 500;

let pressed: Pressed | null = null;
let timer = 0;

function press(what: Pressed) {
  pressed = what;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (pressed = null), FORGOTTEN_MS);
}

export const pressedBack = () => press('back');
export const pressedTab = () => press('tab');

export function takePressed(): Pressed | null {
  const was = pressed;
  pressed = null;
  return was;
}
