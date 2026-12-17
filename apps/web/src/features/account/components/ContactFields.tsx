import { useState } from 'react';
import { USER_PHONE_MAX, userBirthdaySchema, userPhoneSchema } from '@slider/shared';
import { useUpdateMe } from '@/lib/api';
import { DateField, TextField } from '@/ui';

/**
 * Konto › Profil: phone and birthday – how the others reach one, shown in a direct chat's
 * „Profil“ (the birthday without its year). Saved when the field is left; empty clears it.
 */
export function ContactFields({
  phone,
  birthday,
}: {
  phone: string | null;
  birthday: string | null;
}) {
  return (
    <>
      <ContactField
        field="phone"
        label="Telefon"
        saved={phone ?? ''}
        type="tel"
        autoComplete="tel"
        placeholder="+49 30 1234567"
        maxLength={USER_PHONE_MAX}
        check={(value) => userPhoneSchema.safeParse(value)}
      />
      <ContactField
        field="birthday"
        label="Geburtstag"
        saved={birthday ?? ''}
        type="date"
        hint="Die anderen sehen Tag und Monat, nicht das Jahr."
        check={(value) => userBirthdaySchema.safeParse(value)}
      />
    </>
  );
}

function ContactField({
  field,
  label,
  saved,
  check,
  hint,
  ...input
}: {
  field: 'phone' | 'birthday';
  label: string;
  saved: string;
  check: (value: string) => { success: boolean; error?: { issues: { message: string }[] } };
  hint?: string;
  /** `date`: a day typed in its parts (`DateField`), kept as `2026-11-25`. */
  type: 'tel' | 'date';
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { mutate, error } = useUpdateMe();
  const value = draft ?? saved;
  const result = check(value.trim());
  const problem = result.success ? null : (result.error?.issues[0]?.message ?? null);
  const save = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (!result.success || next === saved) {
      if (next === saved) setDraft(null);
      return;
    }
    mutate({ [field]: next || null }, { onSuccess: () => setDraft(null) });
  };
  if (input.type === 'date')
    return (
      <DateField
        label={label}
        value={value}
        hint={hint}
        error={problem ?? error?.message ?? null}
        onChange={setDraft}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
        }}
      />
    );
  return (
    <TextField
      label={label}
      value={value}
      hint={hint}
      error={problem ?? error?.message ?? null}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') save();
      }}
      {...input}
    />
  );
}
