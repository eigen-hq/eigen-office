import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { MailPerson } from '@slider/shared';
import { cn } from '@/lib/utils';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { Tag, TagGroup, TagList } from '@/components/ui/tag-group';
import { addressesFitting, addressesIn, MAIL_ADDRESS } from '../../lib/mail-address';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';

/** Without twice the same address (as typed, case aside). */
const withoutTwice = (addresses: string[]) => {
  const seen = new Set<string>();
  return addresses.filter((one) => {
    const key = one.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Whom a mail goes to, as chips in one line that wraps: typed and closed by Enter, comma, space or
 * leaving the field (pasted: all addresses at once); ⌫ in the empty field takes the last back, ✕
 * one. A chip shows the name the conversation knows the address by; one that is no address is red.
 * Typing offers whom one wrote with (`book`), as the @ list over a composer: ↑/↓ pick, Enter or
 * Tab takes the picked one (none picked: the first), Esc closes the list. React Aria: the chips a
 * TagGroup, the field and its list an Autocomplete around a ListBox (the focus stays in the field).
 */
export function AddressField({
  id,
  label,
  value,
  onChange,
  names,
  placeholder,
  invalid,
  describedBy,
  autoFocus,
  inputRef,
  onKeyDown,
  className,
  book,
  listAbove = false,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (addresses: string[]) => void;
  /** Known names by address (lower case). */
  names?: ReadonlyMap<string, string>;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Keys the field leaves alone (⌘↵ sends, Esc). */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  className?: string;
  /** Whom one wrote with (`useMailAddressBook`), offered as one types. */
  book?: readonly MailPerson[];
  /** At the foot of a column (a reply's fields): the list opens upwards. */
  listAbove?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const fitting = dismissed ? [] : addressesFitting(book ?? [], typed, value);
  const nameOf = (address: string) =>
    names?.get(address.toLowerCase()) ||
    book?.find((one) => one.address.toLowerCase() === address.toLowerCase())?.name ||
    '';
  const take = (person: MailPerson) => {
    setTyped('');
    onChange(withoutTwice([...value, person.address]));
  };
  const close = (more = typed) => {
    const added = addressesIn(more);
    setTyped('');
    if (added.length > 0) onChange(withoutTwice([...value, ...added]));
  };
  /** The one ↑/↓ or the pointer moved to (the Autocomplete's focus), else the first. */
  const pickedOne = () => {
    const at = listRef.current?.querySelector<HTMLElement>('[role="option"][data-focused]');
    return fitting.find((one) => one.address === at?.dataset.address) ?? fitting[0];
  };
  // Before the Autocomplete's own keys (capture): these are the field's.
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const text = event.currentTarget.value;
    if (fitting.length > 0) {
      if ((event.key === 'Enter' && !event.metaKey && !event.ctrlKey) || event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        take(pickedOne()!);
        return;
      }
      if (event.key === 'Escape') {
        // The list goes; the field (and the mail) stay.
        event.preventDefault();
        event.stopPropagation();
        setDismissed(true);
        return;
      }
    }
    if (
      (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && text.trim()) ||
      event.key === ',' ||
      event.key === ';' ||
      // A space ends an address – not a name being looked up („Eva B…“).
      (event.key === ' ' && text.trim() && (fitting.length === 0 || text.includes('@')))
    ) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab' && text.trim()) close();
    // ⌘↵ with an address half typed: it goes along (`onChange` first, then the send).
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && text.trim()) close();
    // Enter alone never sends the form a field stands in.
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) event.preventDefault();
    if (event.key === 'Backspace' && !text && value.length > 0) {
      event.preventDefault();
      const last = value.at(-1) ?? '';
      onChange(value.slice(0, -1));
      // The last one back in the field, to be mended – as mail apps do.
      setTyped(last);
      return;
    }
    onKeyDown?.(event);
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text');
    if (!/[\s,;]/.test(pasted.trim())) return;
    event.preventDefault();
    close(`${typed} ${pasted}`);
  };
  const chips = value.map((address, index) => ({ id: `${index}:${address}`, address }));
  return (
    <div
      className={cn('relative flex min-w-0 flex-1 flex-wrap items-center gap-1 py-1.5', className)}
    >
      <TagGroup
        aria-label={`${label}: Adressen`}
        onRemove={(keys) => onChange(value.filter((_, at) => !keys.has(chips[at]!.id)))}
      >
        <TagList items={chips}>
          {({ id: key, address }) => {
            const name = nameOf(address);
            const wrong = !MAIL_ADDRESS.test(address);
            return (
              <Tag
                id={key}
                textValue={name || address}
                className={cn(
                  'h-7 max-w-full min-w-0 gap-1 rounded-chip pr-1 pl-2 text-body font-normal',
                  wrong ? 'bg-danger/12 text-danger' : 'bg-surface-2 text-fg',
                )}
              >
                <span title={name ? `${name} <${address}>` : address} className="truncate">
                  {name || address}
                </span>
              </Tag>
            );
          }}
        </TagList>
      </TagGroup>
      <Autocomplete
        inputValue={typed}
        onInputChange={(text) => {
          setTyped(text);
          setDismissed(false);
        }}
      >
        {/* In the row of chips as the words of a line (shadcn's input bare). */}
        <TextField id={id} aria-label={label} aria-describedby={describedBy} className="contents">
          <Input
            ref={inputRef}
            type="text"
            inputMode="email"
            autoComplete="email"
            spellCheck={false}
            autoFocus={autoFocus}
            placeholder={value.length === 0 ? placeholder : undefined}
            aria-invalid={invalid || undefined}
            maxLength={1000}
            onKeyDownCapture={onKey}
            onPaste={onPaste}
            // Only when the focus leaves it: an address moved to (↑ ↓, hover) blurs it virtually.
            onBlur={(event) => {
              if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget) close();
            }}
            className="h-7 w-auto min-w-24 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-body text-fg shadow-none outline-none placeholder:text-fg-subtle focus-visible:ring-0 aria-invalid:ring-0 md:text-body dark:bg-transparent"
          />
        </TextField>
        {fitting.length > 0 && (
          <ListBox
            ref={listRef}
            aria-label="Adressen"
            items={fitting}
            shouldFocusOnHover
            onAction={(key) => {
              const person = fitting.find((one) => one.address === key);
              if (person) take(person);
            }}
            data-popover-panel=""
            className={cn(
              'glass-elevated absolute left-0 z-(--z-raised) flex w-[min(360px,100%)] flex-col gap-0.5 rounded-control p-1.5',
              listAbove ? 'bottom-full mb-1' : 'top-full mt-1',
            )}
          >
            {(person) => (
              <ListBoxItem
                id={person.address}
                textValue={person.name || person.address}
                data-address={person.address}
                className="h-8 min-w-0 gap-2 px-2"
              >
                <span className="min-w-0 truncate">{person.name || person.address}</span>
                {person.name && (
                  <span className="min-w-0 shrink truncate text-xs text-fg-subtle">
                    {person.address}
                  </span>
                )}
              </ListBoxItem>
            )}
          </ListBox>
        )}
      </Autocomplete>
    </div>
  );
}
