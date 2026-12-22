import { useCallback, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
  FieldInputContext,
  Provider,
  SelectableCollectionContext,
  useSlottedContext,
} from 'react-aria-components';

/** What a rich text editor gets as an `Autocomplete`'s field (`AutocompleteEditor`). */
export interface AutocompleteEditorField {
  /** For the editable element itself (Lexical's root, ProseMirror's `view.dom`). */
  ref: (element: HTMLElement | null) => void;
  /** For the editable element: the list it opens and the option moved to. */
  aria: {
    'aria-expanded': boolean;
    'aria-controls'?: string;
    'aria-activedescendant'?: string;
    'aria-autocomplete'?: 'list';
  };
  /** Its keys before the editor's: a wrapper's `onKeyDownCapture`. */
  onKeyDownCapture: (event: KeyboardEvent) => void;
}

/** The ↵ of React Aria's Autocomplete on an option: a click on it. */
const take = (option: Element | null | undefined) =>
  option?.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true }));

/**
 * A rich text editor (Lexical's, Tiptap's) as the field of React Aria's `Autocomplete` around it
 * and its `ListBox`: the contenteditable takes what React Aria hands its field (`FieldInputContext`),
 * as React Aria's own TokenField does – the list's id, the option moved to (virtual focus,
 * `aria-activedescendant`), ↑ ↓ ↵ for the list while it is `open`. Every other key stays the
 * editor's (it is no input: the Autocomplete would take them all). ⇥ takes the option moved to as ↵
 * does; ↵/⇥ with none moved to, the first; Esc closes (`onEscape`). What stands inside (a format
 * bar's fields and menus) does not see the Autocomplete.
 */
export function AutocompleteEditor({
  open,
  list,
  onEscape,
  children,
}: {
  open: boolean;
  /** The list's element (its `ref`). */
  list: RefObject<HTMLElement | null>;
  onEscape: () => void;
  children: (field: AutocompleteEditorField) => ReactNode;
}) {
  const context = useSlottedContext(FieldInputContext);
  const target = context?.ref;
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (typeof target === 'function') target(element);
      // eslint-disable-next-line react-hooks/immutability -- the ref React Aria hands its field to set
      else if (target) target.current = element;
    },
    [target],
  );
  const options = () => [...(list.current?.querySelectorAll('[role="option"]') ?? [])];
  const field: AutocompleteEditorField = {
    ref,
    aria: open
      ? {
          'aria-expanded': true,
          'aria-controls': context?.['aria-controls'],
          'aria-activedescendant': context?.['aria-activedescendant'],
          'aria-autocomplete': 'list',
        }
      : { 'aria-expanded': false },
    onKeyDownCapture: (event) => {
      if (!open || event.nativeEvent.isComposing) return;
      const stop = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (event.key === 'Escape') {
        stop();
        onEscape();
      } else if (event.key === 'Tab') {
        stop();
        const all = options();
        take(all.find((option) => option.hasAttribute('data-focused')) ?? all[0]);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter') {
        // React Aria's own: a React event, as an input's (it stops it from reaching the editor).
        context?.onKeyDown?.(event as never);
        // ↵ with no option moved to: the first.
        if (event.key === 'Enter' && !event.defaultPrevented) {
          stop();
          take(options()[0]);
        }
      }
    },
  };
  return (
    <Provider
      values={[
        [FieldInputContext, null],
        [SelectableCollectionContext, null],
      ]}
    >
      {children(field)}
    </Provider>
  );
}
