import { useId, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import {
  IconAt,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconEyeOff,
  type TablerIcon,
} from '@tabler/icons-react';
import type { MailPerson } from '@slider/shared';
import type { MailRecipients } from '@/lib/api';
import { Button, buttonVariants } from '@/components/ui/button';
import { rowMarkClass } from '@/lib/page-row';
import { AddressField } from './AddressField';

const ROWS: { key: keyof MailRecipients; label: string; icon: TablerIcon }[] = [
  { key: 'to', label: 'An', icon: IconAt },
  { key: 'cc', label: 'Cc', icon: IconCopy },
  { key: 'bcc', label: 'Bcc', icon: IconEyeOff },
];

/** A row's sign where a picture stands, as on the mail above (`MailRecipientLines`). */
function Mark({ label, icon: Icon }: { label: string; icon: TablerIcon }) {
  return (
    <span className={rowMarkClass} role="img" aria-label={label} title={label}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
}

/**
 * Whom a reply goes to, as on the mail above it (the user, 2026-12-19): closed, one line – each
 * kind's sign and its people as pills, sideways scrolled where longer; the chevron at its right
 * end opens Cc and Bcc a line each over „An“ (upwards, the reply at the column's foot), the chips typed into where they stand (no field's frame),
 * Enter, a comma or leaving makes a pill. `aside` stands before the chevron („Allen antworten“).
 */
export function ReplyRecipients({
  recipients,
  onChange,
  open,
  onOpenChange,
  names,
  aside,
  onKeyDown,
  book,
}: {
  recipients: MailRecipients;
  onChange: (recipients: MailRecipients) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  names: ReadonlyMap<string, string>;
  aside?: ReactNode;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  /** Whom one wrote with, offered in the fields. */
  book?: readonly MailPerson[];
}) {
  const ids = { to: useId(), cc: useId(), bcc: useId() };
  const toggle = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-expanded={open}
      aria-label={open ? 'Empfänger zusammenklappen' : 'Empfänger bearbeiten'}
      onPress={() => onOpenChange(!open)}
    >
      {/* Opens upwards (Bcc and Cc over „An“): up while closed, down to close. */}
      {open ? <IconChevronDown /> : <IconChevronUp />}
    </Button>
  );
  if (!open) {
    const shown = ROWS.filter((row) => row.key === 'to' || recipients[row.key].length > 0);
    return (
      <div className="flex h-8 min-w-0 items-center gap-3">
        {/* The line itself opens the fields too. */}
        <ButtonPrimitive
          aria-label="Empfänger bearbeiten"
          onPress={() => onOpenChange(true)}
          className="no-scrollbar flex min-w-0 flex-1 cursor-text items-center gap-3 overflow-x-auto outline-none"
        >
          {shown.map((row) => (
            <span key={row.key} className="flex shrink-0 items-center gap-3">
              <Mark label={row.label} icon={row.icon} />
              <span className="flex items-center gap-1">
                {recipients[row.key].length === 0 ? (
                  <span className="text-sm text-destructive">niemand</span>
                ) : (
                  recipients[row.key].map((address) => (
                    // As on the mail above (`MailPersonChip`): shadcn's button's look.
                    <span
                      key={address}
                      title={address}
                      className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                      {names.get(address.toLowerCase()) || address}
                    </span>
                  ))
                )}
              </span>
            </span>
          ))}
        </ButtonPrimitive>
        {aside}
        {toggle}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col">
      {/* Upwards from the line „An“, which stays where it stood – by the field written in. */}
      {[...ROWS].reverse().map((row) => (
        <div key={row.key} className="flex min-h-8 min-w-0 items-center gap-3">
          <Mark label={row.label} icon={row.icon} />
          <AddressField
            id={ids[row.key]}
            label={row.label}
            value={recipients[row.key]}
            onChange={(addresses) => onChange({ ...recipients, [row.key]: addresses })}
            names={names}
            book={book}
            listAbove
            autoFocus={row.key === 'to'}
            onKeyDown={onKeyDown}
            // Typed into where it stands, no field's frame (the user, 2026-12-19).
            className="border-0 px-0 focus-within:ring-0 has-data-[slot=combobox-chip]:px-0 dark:bg-transparent"
          />
          {row.key === 'to' && (
            <>
              {aside}
              {toggle}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
