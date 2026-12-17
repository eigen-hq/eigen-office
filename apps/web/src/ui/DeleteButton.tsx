import { useEffect, useState } from 'react';
import { Button } from './Button';

/** How long the armed delete button waits for its second click. */
const ARMED_MS = 3000;

/**
 * Deleting takes two clicks: the first turns the button red and wide („Löschen“), the second
 * deletes. Left alone it goes back after a moment. The element panel's and the comment composer's
 * trash – one behaviour everywhere. `label`: what it deletes, for screen readers („Entwurf
 * löschen“).
 */
export function DeleteButton({
  disabled = false,
  onDelete,
  label = 'Löschen',
  tabIndex,
}: {
  disabled?: boolean;
  onDelete: () => void;
  label?: string;
  tabIndex?: number;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), ARMED_MS);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    // Armed it is the comment dialog's „Löschen“ (Button `danger`, `sm`); one node throughout, so
    // the focus stays on it.
    <Button
      variant={armed ? 'danger' : 'ghost'}
      size="sm"
      icon="delete"
      aria-label={armed ? `Wirklich: ${label}` : label}
      title={armed ? 'Noch einmal klicken zum Löschen' : 'Löschen'}
      disabled={disabled}
      tabIndex={tabIndex}
      onClick={() => {
        if (armed) onDelete();
        else setArmed(true);
      }}
      className={armed ? undefined : 'w-8 px-0 text-muted-foreground'}
    >
      {armed && 'Löschen'}
    </Button>
  );
}
