import { useRef, useState } from 'react';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { showToast } from '@/lib/toast';

/**
 * The text a `SettingRow` sets (a name, a phone number): no button – it is kept as the field is left
 * or with Enter, Escape brings the kept one back. What is not allowed is said under it and not sent; a
 * refusal is a toast (the panel may be gone by then), the typed text stays.
 */
export function SettingTextField({
  label,
  saved,
  check,
  onSave,
  ...input
}: {
  label: string;
  saved: string;
  /** Why the text cannot be kept, `null` if it can. */
  check: (value: string) => string | null;
  onSave: (value: string) => Promise<unknown>;
  type?: 'text' | 'tel';
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // On its way: Enter and then leaving the field send it once.
  const sending = useRef<string | null>(null);
  const problem = draft === null ? null : check(draft.trim());
  const save = () => {
    if (draft === null || problem) return;
    const next = draft.trim();
    if (next === saved) return setDraft(null);
    if (sending.current === next) return;
    sending.current = next;
    onSave(next)
      // Typed on meanwhile, that stays.
      .then(() => setDraft((now) => (now?.trim() === next ? null : now)))
      .catch((error: unknown) =>
        showToast(error instanceof Error ? error.message : 'Das ging nicht.', 'danger'),
      )
      .finally(() => {
        if (sending.current === next) sending.current = null;
      });
  };
  return (
    <TextField
      aria-label={label}
      value={draft ?? saved}
      onChange={setDraft}
      isInvalid={!!problem}
      className="w-auto"
    >
      <Input
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
          else if (event.key === 'Escape' && draft !== null) {
            event.preventDefault();
            event.stopPropagation();
            setDraft(null);
          }
        }}
        {...input}
      />
      <FieldError>{problem}</FieldError>
    </TextField>
  );
}
