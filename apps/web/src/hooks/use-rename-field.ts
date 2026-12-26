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
    onBlur: settle,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter') settle();
      else finish();
    },
  };
}
