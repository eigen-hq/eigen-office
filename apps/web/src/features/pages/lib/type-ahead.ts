import type { EditorView } from '@tiptap/pm/view';

/*
 * What is typed between „/Seite“ and the new page being there: neither on the page left nor lost.
 * The focus waits in a field nobody sees – so what a keyboard composes (accents, a phone's words)
 * is taken as anywhere, and a phone's keyboard stays up – and its text is typed on the new page as
 * that opens, or on the old one again if there is none.
 */

/** One „/Seite“'s: another may be picked before its page is there. */
interface Held {
  field: HTMLTextAreaElement;
  /** The page it is typed for, once it is made. */
  page: string | null;
}

const holds = new Set<Held>();

export function holdTyping(): Held {
  const field = document.createElement('textarea');
  field.setAttribute('aria-label', 'Neue Seite');
  // 16px: an iPhone zooms in on a field with smaller words.
  field.style.cssText =
    'position:fixed;inset:0 auto auto 0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none';
  document.body.append(field);
  const held: Held = { field, page: null };
  holds.add(held);
  const take = () => field.focus({ preventScroll: true });
  take();
  // Picked by a click: React Aria gives the focus back at once while the press lasts.
  if (document.activeElement !== field)
    requestAnimationFrame(() => {
      if (holds.has(held)) take();
    });
  return held;
}

/** What is held for the page `id`, if anything. */
export const heldFor = (id: string) => [...holds].find((held) => held.page === id);

/** One types for a page still to come, not for `held`'s. */
export const typesForAnother = (held: Held | null | undefined) =>
  [...holds].some((each) => each !== held && each.field === document.activeElement);

/** Types what was held into `view`, the caret there: the new page, or without one the page left. */
export function typeHeld(view: EditorView, held: Held): void {
  const { field } = held;
  const { value } = field;
  // Went on to something else meanwhile: that keeps the focus.
  const waiting = document.activeElement === field;
  // First the focus, then the field goes: nothing typed falls between.
  if (waiting) view.focus();
  field.remove();
  holds.delete(held);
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
