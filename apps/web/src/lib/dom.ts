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

let pointerWasUsed = false;
let watchingPointer = false;

/**
 * Notes from now on whether the mouse, a pen or touch was used at all in this session – one
 * document-wide listener, installed once (repeat calls do nothing). Capture: also presses whose
 * handlers stop them (the viewer's tool bar, the slide).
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
 * Tab / ⇧Tab stepping round through a row of choices – the drawing tools, the editing tools, a
 * panel's parts: 1 or -1, else `null`. Only while nothing has the focus and once the pointer was
 * used – a focused control moves the focus on as usual, keyboard-only visitors start on the skip
 * link. Panels that hold the focus go round with `useFocusLoop` instead. A new frame's kinds
 * (`KindChooser`, `data-frame-chooser`) go first: while it is open, no other row steps.
 */
export function tabStep(event: KeyboardEvent): 1 | -1 | null {
  if (event.key !== 'Tab' || event.defaultPrevented) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (document.querySelector('[data-frame-chooser]')) return null;
  const unfocused = event.target === document.body || event.target === document.documentElement;
  if (!unfocused || !pointerWasUsed) return null;
  return event.shiftKey ? -1 : 1;
}
