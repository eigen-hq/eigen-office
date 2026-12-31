import { useRef, useState } from 'react';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { SETTING_EDGE } from '@/components/settings';
import { cn } from '@/lib/utils';
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { showToast } from '@/lib/toast';
import { t } from '@/lib/i18n';

/**
 * The text a `SettingRow` sets (a name, a phone number): no button – it is kept as the field is left
 * or with Enter, Escape brings the kept one back. What is not allowed is said under it and not sent; a
 * refusal is a toast (the panel may be gone by then), the typed text stays. No box till one types in
 * it: at the row's end as the other values, or the name at the panel's top (`title`).
 */
export function SettingTextField({
  label,
  saved,
  check,
  onSave,
  title = false,
  ...input
}: {
  label: string;
  saved: string;
  /** Why the text cannot be kept, `null` if it can. */
  check: (value: string) => string | null;
  /** Nothing to wait for: it is `saved` at once, a refusal said there. */
  onSave: (value: string) => Promise<unknown> | void;
  /** The name at the panel's top (`SettingHero`), as large as it reads there. */
  title?: boolean;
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
    Promise.resolve(onSave(next))
      // Typed on meanwhile, that stays.
      .then(() => setDraft((now) => (now?.trim() === next ? null : now)))
      .catch((error: unknown) =>
        showToast(error instanceof Error ? error.message : t('Das ging nicht.'), 'danger'),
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
      className={cn(
        'relative',
        title ? '-ml-[5px] w-fit max-w-full' : cn(SETTING_EDGE, 'w-56 max-sm:w-52'),
      )}
    >
      <Input
        className={cn(
          // The panel's own padding is `px-1`: without its variant the words ran under the pencil.
          'in-data-side-panel:pr-7',
          title ? 'field-sizing-content text-xl font-semibold md:text-xl' : 'text-right text-sm',
        )}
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
      {/* Says that it can be changed, where a choice has its caret; a press goes to the field. */}
      <PencilSimpleIcon className="pointer-events-none absolute top-0 right-[5px] h-(--row-height) w-4 text-muted-foreground" />
      <FieldError>{problem}</FieldError>
    </TextField>
  );
}
