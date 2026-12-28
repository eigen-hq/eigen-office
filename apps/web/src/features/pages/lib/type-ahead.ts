import type { EditorView } from '@tiptap/pm/view';

/*
 * What is typed between „/Seite“ and the new page being there: neither on the page left nor lost.
 * The focus waits in a field nobody sees – so what a keyboard composes (accents, a phone's words)
 * is taken as anywhere, and a phone's keyboard stays up – and its text is typed on the new page as
 * that opens, or on the old one again if there is none.
 */

let field: HTMLTextAreaElement | null = null;
/** The page it is typed for, once it is made. */
let page: string | null = null;

export function holdTyping(): void {
  field?.remove();
  page = null;
  const held = document.createElement('textarea');
  held.setAttribute('aria-label', 'Neue Seite');
  // 16px: an iPhone zooms in on a field with smaller words.
  held.style.cssText =
    'position:fixed;inset:0 auto auto 0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none';
  document.body.append(held);
  field = held;
  const take = () => held.focus({ preventScroll: true });
  take();
  // Picked by a click: React Aria gives the focus back at once while the press lasts.
  if (document.activeElement !== held)
    requestAnimationFrame(() => {
      if (field === held) take();
    });
}

export function holdTypingFor(id: string): void {
  page = id;
}

/** Types what was held into `view`, the caret there: the page `id`, or without one the page left. */
export function typeHeld(view: EditorView, id: string | null = null): void {
  if (!field || page !== id) return;
  const { value } = field;
  // Went on to something else meanwhile: that keeps the focus.
  const waiting = document.activeElement === field;
  // First the focus, then the field goes: nothing typed falls between.
  if (waiting) view.focus();
  field.remove();
  field = null;
  for (const typed of value) type(view, typed);
}

/** As if it were typed: „- “ makes a list, ↵ goes on in it. */
function type(view: EditorView, typed: string) {
  if (typed === '\n') {
    const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' });
    view.someProp('handleKeyDown', (handle) => handle(view, enter));
    return;
  }
  const { from, to } = view.state.selection;
  const insert = () => view.state.tr.insertText(typed, from, to);
  if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, typed, insert)))
    view.dispatch(insert());
}
