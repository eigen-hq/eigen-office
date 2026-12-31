import { useEffect, useRef, type KeyboardEvent } from 'react';

/**
 * „Umbenennen“ in place: the props of the field a name turns into – focused and picked as it
 * shows, Enter or leaving it saves, Escape cancels; `onDone` ends the edit either way.
 */
export function useRenameField(save: () => void, onDone: () => void) {
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    settled.current = true;
    onDone();
  };
  const settle = () => {
    if (settled.current) return;
    save();
    finish();
  };
  return {
    ref,
    'data-naming': true,
    onBlur: settle,
    onKeyDown: (event: KeyboardEvent) => {
      // What is typed stays out of the list the name stands in: its search for a row by its first
      // letters would take the letters that find one, and the spaces.
      if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) event.stopPropagation();
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      // Enter that takes a word put together (Japanese …), not the name.
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter') settle();
      else finish();
    },
  };
}
