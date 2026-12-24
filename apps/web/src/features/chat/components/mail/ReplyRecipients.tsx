import { useId, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import {
  AtIcon,
  CaretDownIcon,
  CaretUpIcon,
  CopyIcon,
  EyeSlashIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { MailPerson } from '@slider/shared';
import type { MailRecipients } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { rowMarkClass } from '@/lib/page-row';
import { AddressField } from './AddressField';
import { MailPersonChip } from './MailPeople';

const ROWS: { key: keyof MailRecipients; label: string; icon: PhosphorIcon }[] = [
  { key: 'to', label: 'An', icon: AtIcon },
  { key: 'cc', label: 'Cc', icon: CopyIcon },
  { key: 'bcc', label: 'Bcc', icon: EyeSlashIcon },
];

/** A row's sign where a picture stands, as on the mail above (`MailRecipientLines`). */
function Mark({ label, icon: Icon }: { label: string; icon: PhosphorIcon }) {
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
      {/* Opens downwards (Cc and Bcc under „An“): down while closed, up to close. */}
      {open ? <CaretUpIcon /> : <CaretDownIcon />}
    </Button>
  );
  if (!open) {
    const shown = ROWS.filter((row) => row.key === 'to' || recipients[row.key].length > 0);
    return (
      <div className="flex h-8 pointer-coarse:h-9 min-w-0 items-center gap-3">
        <div className="no-scrollbar flex min-w-0 items-center gap-3 overflow-x-auto">
          {shown.map((row) => (
            <span key={row.key} className="flex shrink-0 items-center gap-3">
              <Mark label={row.label} icon={row.icon} />
              <span className="flex items-center gap-1">
                {recipients[row.key].length === 0 ? (
                  <span className="text-sm text-destructive">niemand</span>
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
          aria-label="Empfänger bearbeiten"
          onPress={() => onOpenChange(true)}
          className="h-8 pointer-coarse:h-9 min-w-0 flex-1 cursor-text outline-none"
        />
        {/* Its own width, as open: a shadcn Field is full width and took the whole line. */}
        {aside && <span className="flex shrink-0">{aside}</span>}
        {toggle}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col">
      {/* Down from the line „An“, which stays where it stood. */}
      {ROWS.map((row) => (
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
            onKeyDown={onKeyDown}
            // Typed into where it stands, no field's frame (the user, 2026-12-19).
            className="min-w-0 flex-1 border-0 px-0 focus-within:ring-0 has-data-[slot=combobox-chip]:px-0 dark:bg-transparent"
          />
          {row.key === 'to' && (
            <>
              {/* Its own width: the field takes the rest (a shadcn Field is full width). */}
              {aside && <span className="flex shrink-0">{aside}</span>}
              {toggle}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
