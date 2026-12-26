import type { MouseEvent } from 'react';

/** A plain click – not one that asks for a new tab or a copy of the link. */
export const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** True when keyboard shortcuts must not fire because the user is typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
    return true;
  }
  // A list of choices of our own (the font's): its keys are its own, like a select's.
  return target.getAttribute('role') === 'listbox';
}

/** Input types without text of their own to copy, cut or put in. */
const TEXTLESS_INPUTS = new Set([
  'checkbox',
  'radio',
  'range',
  'color',
  'button',
  'submit',
  'reset',
  'file',
  'image',
]);

/**
 * True when the focused field holds text of its own – ⌘C / ⌘V / ⌘Z / Entf are its then. A
 * choice (a select, a checkbox, a slider) has none: picked, the editor's keys stay the editor's.
 */
export function isTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !TEXTLESS_INPUTS.has(target.type);
}

/** Esc in a panel's field keeps what was typed (its blur saves) and closes the panel. */
export function closeOnFieldEscape(
  event: Pick<KeyboardEvent, 'key' | 'target' | 'stopPropagation'>,
  close: () => void,
) {
  if (event.key !== 'Escape' || !isTextTarget(event.target)) return;
  event.stopPropagation();
  (event.target as HTMLElement).blur();
  close();
}

let pointerWasUsed = false;
let watchingPointer = false;

/**
 * Notes from now on whether the mouse, a pen or touch was used at all in this session – one
 * document-wide listener, installed once (repeat calls do nothing). Capture: also presses whose
 * handlers stop them.
 */
export function watchPointer(): void {
  if (watchingPointer) return;
  watchingPointer = true;
  document.addEventListener(
    'pointerdown',
    () => {
      pointerWasUsed = true;
    },
    true,
  );
}

/**
 * Esc closing something gives the focus back to the button that opened it, and as a key was pressed
 * last the browser draws the keyboard's ring there – also when it was clicked open (the user,
 * 2026-12-22: not wanted). The same where the focus never left it: a to-do's card beside its panel.
 * Such a one is marked `data-ring-off` until the focus leaves it; the `focus-visible:` and
 * `data-focus-visible:` variants (index.css) skip it. One reached by keyboard before keeps its
 * ring, fields show their focus always.
 */
export function watchEscapeFocus(): void {
  let escaped = false;
  const ringed = new WeakSet<Element>();
  document.addEventListener(
    'keydown',
    (event) => {
      escaped = event.key === 'Escape';
      const at = document.activeElement;
      if (escaped && at && at !== document.body && !isTextTarget(at) && !ringed.has(at))
        at.setAttribute('data-ring-off', '');
    },
    true,
  );
  document.addEventListener('pointerdown', () => (escaped = false), true);
  document.addEventListener(
    'focusin',
    ({ target }) => {
      if (!(target instanceof Element) || isTextTarget(target)) return;
      if (escaped && !ringed.has(target)) target.setAttribute('data-ring-off', '');
      else if (target.matches(':focus-visible')) ringed.add(target);
      else ringed.delete(target);
    },
    true,
  );
  document.addEventListener(
    'focusout',
    ({ target }) => {
      if (target instanceof Element) target.removeAttribute('data-ring-off');
    },
    true,
  );
}

/**
 * Tab / ⇧Tab stepping round through a row of choices – the drawing tools, the editing tools, a
 * panel's parts: 1 or -1, else `null`. Only while nothing has the focus and once the pointer was
 * used – a focused control moves the focus on as usual, keyboard-only visitors start on the skip
 * link. Panels that hold the focus go round with `useFocusLoop` instead.
 */
export function tabStep(event: KeyboardEvent): 1 | -1 | null {
  if (event.key !== 'Tab' || event.defaultPrevented) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const unfocused = event.target === document.body || event.target === document.documentElement;
  if (!unfocused || !pointerWasUsed) return null;
  return event.shiftKey ? -1 : 1;
}
