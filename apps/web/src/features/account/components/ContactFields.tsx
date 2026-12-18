import { useState } from 'react';
import { USER_PHONE_MAX, userBirthdaySchema, userPhoneSchema } from '@slider/shared';
import { useUpdateMe } from '@/lib/api';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldDescription, FieldError } from '@/components/ui/field';
import { DateField, DateFieldGroup, DateInput } from '@/components/ui/date-field';
import { dayValue } from '@/lib/date-values';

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
  const message = problem ?? error?.message ?? null;
  if (input.type === 'date')
    return (
      <DateField
        value={dayValue(value)}
        onChange={(day) => setDraft(day ? day.toString() : '')}
        isInvalid={!!message}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
        }}
      >
        <Label>{label}</Label>
        <DateFieldGroup className="h-9">
          <DateInput />
        </DateFieldGroup>
        {hint && <FieldDescription>{hint}</FieldDescription>}
        <FieldError>{message}</FieldError>
      </DateField>
    );
  return (
    <TextField value={value} onChange={setDraft} isInvalid={!!message}>
      <Label>{label}</Label>
      <Input
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
        }}
        {...input}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{message}</FieldError>
    </TextField>
  );
}
