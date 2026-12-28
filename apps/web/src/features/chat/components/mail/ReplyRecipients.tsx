import { FIELD_BARE } from '@/lib/field-ground';
import { cn } from '@/lib/utils';
import { useId } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { CaretDownIcon, CaretUpIcon, type Icon as PhosphorIcon } from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import type { MailRecipients } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { rowMarkClass } from '@/lib/page-row';
import { AddressField } from './AddressField';
import { MailPersonChip, RECIPIENT_KINDS } from './MailPeople';
import { t } from '@/lib/i18n';

/** A row's sign where a picture stands, as on the mail above (`MailRecipientLines`). */
export function Mark({ label, icon: Icon }: { label: string; icon: PhosphorIcon }) {
  return (
    <span className={rowMarkClass} role="img" aria-label={label} title={label}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
}

/**
 * Whom a reply goes to, as on the mail above it (the user, 2026-12-19): closed, one line – each
 * kind's sign and its people as pills, sideways scrolled where longer; the chevron at its right
 * end opens Cc and Bcc a line each under „An“ (the draft's column starts with them), the chips typed into where they stand (no field's frame),
 * Enter, a comma or leaving makes a pill.
 */
export function ReplyRecipients({
  recipients,
  onChange,
  open,
  onOpenChange,
  names,
  book,
}: {
  recipients: MailRecipients;
  onChange: (recipients: MailRecipients) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  names: ReadonlyMap<string, string>;
  /** Whom one wrote with, offered in the fields. */
  book?: readonly MailPerson[];
}) {
  const ids = { to: useId(), cc: useId(), bcc: useId() };
  const toggle = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-expanded={open}
      aria-label={open ? t('Empfänger zusammenklappen') : t('Empfänger bearbeiten')}
      onPress={() => onOpenChange(!open)}
    >
      {/* Opens downwards (Cc and Bcc under „An“): down while closed, up to close. */}
      {open ? <CaretUpIcon /> : <CaretDownIcon />}
    </Button>
  );
  if (!open) {
    const shown = RECIPIENT_KINDS.filter(
      (row) => row.key === 'to' || recipients[row.key].length > 0,
    );
    return (
      <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
        <div className="no-scrollbar flex min-w-0 items-center gap-3 overflow-x-auto">
          {shown.map((row) => (
            <span key={row.key} className="flex shrink-0 items-center gap-3">
              <Mark label={row.label} icon={row.icon} />
              <span className="flex items-center gap-1">
                {recipients[row.key].length === 0 ? (
                  <span className="text-sm text-destructive">{t('niemand')}</span>
                ) : (
                  recipients[row.key].map((address) => (
                    // As on the mail above: its menu on a click (the user, 2026-12-21).
                    <MailPersonChip
                      key={address}
                      person={{
                        name: names.get(address.toLowerCase()) ?? '',
                        address,
                        userId: book?.find(
                          (one) => one.address.toLowerCase() === address.toLowerCase(),
                        )?.userId,
                      }}
                    />
                  ))
                )}
              </span>
            </span>
          ))}
        </div>
        {/* The rest of the line opens the fields. */}
        <ButtonPrimitive
          aria-label={t('Empfänger bearbeiten')}
          onPress={() => onOpenChange(true)}
          className="h-8 pointer-coarse:h-9 min-w-0 flex-1 cursor-text outline-none"
        />
        {toggle}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col">
      {/* Down from the line „An“, which stays where it stood. */}
      {RECIPIENT_KINDS.map((row) => (
        <div
          key={row.key}
          className="flex min-h-8 pointer-coarse:min-h-9 min-w-0 items-center gap-3"
        >
          <Mark label={row.label} icon={row.icon} />
          <AddressField
            id={ids[row.key]}
            label={row.label}
            value={recipients[row.key]}
            onChange={(addresses) => onChange({ ...recipients, [row.key]: addresses })}
            names={names}
            book={book}
            autoFocus={row.key === 'to'}
            // Typed into where it stands, no field's frame (the user, 2026-12-19).
            className={cn(
              FIELD_BARE,
              'min-w-0 flex-1 px-0 focus-within:ring-0 has-data-[slot=combobox-chip]:px-0',
            )}
          />
          {row.key === 'to' && toggle}
        </div>
      ))}
    </div>
  );
}
