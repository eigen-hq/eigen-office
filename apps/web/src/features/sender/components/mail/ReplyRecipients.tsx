import { useId, type ReactNode } from 'react';
import type { MailPerson } from '@slider/shared';
import type { MailRecipients } from '@/lib/api';
import { Icon } from '@/components/icon';
import { AddressField } from './AddressField';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

const named = (addresses: string[], names: ReadonlyMap<string, string>) =>
  addresses.map((one) => names.get(one.toLowerCase()) || one).join(', ');

/**
 * Whom a reply goes to, over its field: one line („An Eva | Cc Tom, Mia“) – clicked, the fields
 * An, Cc, Bcc open to add or take away, as in a new mail. `aside` stands at the line's end
 * („Allen antworten“).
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
  if (!open) {
    const { to, cc, bcc } = recipients;
    return (
      <div className="flex min-w-0 items-center gap-3 px-1">
        <Button
          variant="ghost"
          aria-expanded={false}
          title="Empfänger bearbeiten"
          onPress={() => onOpenChange(true)}
          size="lg"
          className="group min-w-0 flex-1 justify-start"
        >
          <Icon name="reply" data-icon="inline-start" />
          <span className="min-w-0 truncate">
            {to.length > 0 ? (
              <>
                <span className="text-fg-subtle">An </span>
                {named(to, names)}
              </>
            ) : (
              <span className="text-danger">An niemanden</span>
            )}
            {cc.length > 0 && (
              <>
                <span className="text-fg-subtle"> | Cc </span>
                {named(cc, names)}
              </>
            )}
            {bcc.length > 0 && (
              <>
                <span className="text-fg-subtle"> | Bcc </span>
                {named(bcc, names)}
              </>
            )}
          </span>
          <Icon
            name="expandMore"
            data-icon="inline-end"
            className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
          />
        </Button>
        {aside}
      </div>
    );
  }
  const row = (key: keyof MailRecipients, label: string) => (
    <div className="flex items-start gap-3">
      <Label htmlFor={ids[key]} className="h-8 w-8 shrink-0">
        {label}
      </Label>
      <AddressField
        id={ids[key]}
        label={label}
        value={recipients[key]}
        onChange={(addresses) => onChange({ ...recipients, [key]: addresses })}
        names={names}
        book={book}
        listAbove
        autoFocus={key === 'to'}
        onKeyDown={onKeyDown}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex min-w-0 items-center gap-3 px-1">
        <Button
          variant="ghost"
          aria-expanded
          onPress={() => onOpenChange(false)}
          size="lg"
          className="min-w-0 flex-1 justify-start"
        >
          <Icon name="reply" data-icon="inline-start" />
          Empfänger
          <Icon name="expandLess" data-icon="inline-end" />
        </Button>
        {aside}
      </div>
      {/* The three as shadcn's fields, one under the other. */}
      <div className="flex flex-col gap-2">
        {row('to', 'An')}
        {row('cc', 'Cc')}
        {row('bcc', 'Bcc')}
      </div>
    </div>
  );
}
