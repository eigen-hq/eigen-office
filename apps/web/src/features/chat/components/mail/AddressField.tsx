import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { MailPerson } from '@slider/shared';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import {
  ComboboxChips,
  ComboboxChipsInput,
  Tag,
  TagGroup,
  TagList,
} from '@/components/ui/tag-group';
import { addressesFitting, addressesIn, MAIL_ADDRESS } from '../../lib/mail-address';
import { TextField } from '@/components/ui/text-field';
import { Popover } from '@/components/ui/popover';
import { MailPersonMenu } from './MailPeople';
import { t } from '@/lib/i18n';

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
  chipless = false,
  onLeave,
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
  /**
   * At the foot of a column (a reply's fields): the list opens upwards, the best at its foot
   * next to the field – picked first, ↑ goes on to the next (React Aria moves by where items
   * stand; the user, 2026-12-20).
   */
  listAbove?: boolean;
  /** Only the field: whom it has stands elsewhere (a mail chat's pictures); ⌫ takes no one back. */
  chipless?: boolean;
  /** The focus has left it (what was typed is taken first). */
  onLeave?: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [dismissed, setDismissed] = useState(false);
  // A chip pressed: that person's menu under it, as on a mail (`MailPersonChip`, the user 2026-12-21).
  const [menu, setMenu] = useState<{ address: string; at: { x: number; y: number } } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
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
    if (event.key === 'Backspace' && !text && value.length > 0 && !chipless) {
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
    // shadcn's combobox chips: the chips and the field in a row that wraps.
    <ComboboxChips ref={chipsRef} className={cn('relative min-w-0 flex-1', className)}>
      {!chipless && (
        <TagGroup
          aria-label={t('{{label}}: Adressen', { label })}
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
                  data-chip={key}
                  onAction={() => {
                    const chip = chipsRef.current?.querySelector(
                      `[data-chip="${CSS.escape(key)}"]`,
                    );
                    const box = chip?.getBoundingClientRect();
                    if (box) setMenu({ address, at: { x: box.left, y: box.bottom } });
                  }}
                  // As a person on a mail (`MailPersonChip`): shadcn's button's look, `secondary`
                  // `sm` – one size of pill everywhere (the user, 2026-12-19). Not an address: said
                  // in the danger colour (a state shadcn's tag has no look for).
                  className={cn(
                    buttonVariants({ variant: 'secondary', size: 'sm' }),
                    'max-w-full min-w-0',
                    wrong && 'bg-destructive/10 text-destructive',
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
      )}
      <Autocomplete
        inputValue={typed}
        onInputChange={(text) => {
          setTyped(text);
          setDismissed(false);
        }}
      >
        {/* In the row of chips: the group's control. */}
        <TextField id={id} aria-label={label} aria-describedby={describedBy} className="contents">
          <ComboboxChipsInput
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
              if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) return;
              close();
              onLeave?.();
            }}
          />
        </TextField>
        {/* shadcn's popover at the field, as a combobox's (the focus stays in the field). */}
        <Popover
          triggerRef={chipsRef}
          isOpen={fitting.length > 0}
          isNonModal
          placement={listAbove ? 'top start' : 'bottom start'}
        >
          <ListBox
            ref={listRef}
            aria-label={t('Adressen')}
            items={fitting}
            shouldFocusOnHover
            // Upwards: the best at the foot, by the field.
            className={cn(listAbove && 'flex flex-col-reverse')}
            onAction={(key) => {
              const person = fitting.find((one) => one.address === key);
              if (person) take(person);
            }}
          >
            {(person) => (
              <ListBoxItem
                id={person.address}
                textValue={person.name || person.address}
                data-address={person.address}
                className="min-w-0"
              >
                <span className="min-w-0 truncate">{person.name || person.address}</span>
                {person.name && (
                  <span className="min-w-0 shrink truncate text-xs text-muted-foreground">
                    {person.address}
                  </span>
                )}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </Autocomplete>
      {menu && (
        <MailPersonMenu
          person={{
            name: nameOf(menu.address),
            address: menu.address,
            userId:
              book?.find((one) => one.address.toLowerCase() === menu.address.toLowerCase())
                ?.userId ?? null,
          }}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
    </ComboboxChips>
  );
}
