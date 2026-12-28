import { useState } from 'react';
import { USER_PHONE_MAX, userBirthdaySchema, userPhoneSchema } from '@slider/shared';
import { birthdayText } from '@/features/chat';
import { useUpdateMe } from '@/lib/api';
import { FieldError } from '@/components/ui/field';
import { DateField, DateFieldGroup, DateInput } from '@/components/ui/date-field';
import { SETTING_EDGE, SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { SettingTextField } from '@/components/setting-text-field';
import { dayValue } from '@/lib/date-values';
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { said, t } from '@/lib/i18n';

/** Why the server would refuse it, if it would. */
const problemOf = (parsed: { error?: { issues: { message: string }[] } }) => {
  const message = parsed.error?.issues[0]?.message;
  return message ? said(message) : null;
};

/**
 * Einstellungen › Profil: phone and birthday – how the others reach one, shown in a direct chat's
 * „Profil“ (the birthday without its year: beside the field stands what they see). Saved when the
 * field is left; empty clears it.
 */
export function ContactFields({
  phone,
  birthday,
}: {
  phone: string | null;
  birthday: string | null;
}) {
  const { mutateAsync: update } = useUpdateMe();
  return (
    <SettingGroup
      id="kontakt"
      title={t('Kontakt')}
      note={t('Für alle sichtbar, der Geburtstag ohne Jahr.')}
    >
      <SettingRow label={t('Telefon')}>
        <SettingTextField
          label={t('Telefon')}
          saved={phone ?? ''}
          type="tel"
          autoComplete="tel"
          placeholder={t('Nummer hinzufügen')}
          maxLength={USER_PHONE_MAX}
          check={(value) => problemOf(userPhoneSchema.safeParse(value))}
          onSave={(value) => update({ phone: value || null })}
        />
      </SettingRow>
      <Birthday saved={birthday ?? ''} />
    </SettingGroup>
  );
}

/** A day typed in its parts (`DateField`), kept as `2026-11-25`. */
function Birthday({ saved }: { saved: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const { mutate, error } = useUpdateMe();
  const value = draft ?? saved;
  const problem = problemOf(userBirthdaySchema.safeParse(value));
  const save = () => {
    if (draft === null || problem) return;
    if (draft === saved) return setDraft(null);
    mutate({ birthday: draft || null }, { onSuccess: () => setDraft(null) });
  };
  const message = problem ?? error?.message ?? null;
  return (
    <SettingRow label={t('Geburtstag')}>
      <div className="flex min-w-0 items-center gap-2">
        {value && !problem && (
          <span className="max-sm:hidden">
            <SettingValue>
              {t('Andere sehen {{birthdayText}}', { birthdayText: birthdayText(value) })}
            </SettingValue>
          </span>
        )}
        <DateField
          aria-label={t('Geburtstag')}
          value={dayValue(value)}
          onChange={(day) => setDraft(day ? day.toString() : '')}
          isInvalid={!!message}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save();
          }}
          className={SETTING_EDGE}
        >
          <DateFieldGroup className="text-sm">
            <DateInput />
            <PencilSimpleIcon className="pointer-events-none size-4 text-muted-foreground" />
          </DateFieldGroup>
          <FieldError>{message}</FieldError>
        </DateField>
      </div>
    </SettingRow>
  );
}
