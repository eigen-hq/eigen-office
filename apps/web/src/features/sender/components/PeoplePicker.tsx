import { useState } from 'react';
import { searchFold, type AccountAuthor } from '@slider/shared';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { TextField } from '@/components/ui/text-field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { UserAvatar } from '@/components/user-avatar';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';

/**
 * The workspace's people to pick from, typed into where they stand: a field filters them, a
 * click picks (`multiple`: ticks one more; else picks that one at once). React Aria's Autocomplete
 * around the field and its ListBox: ↑ ↓ move the pick, the focus stays in the field; ↵ takes the
 * one moved to – none yet, the first.
 */
export function PeoplePicker({
  people,
  picked,
  multiple,
  onPick,
  onEscape,
  autoFocus = true,
}: {
  people: readonly AccountAuthor[];
  picked: ReadonlySet<string>;
  multiple: boolean;
  onPick: (person: AccountAuthor) => void;
  /** Esc in the field (the Autocomplete keeps it from what stands around). */
  onEscape?: () => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState('');
  const needle = searchFold(query.trim());
  const shown = people.filter((person) => searchFold(person.name).includes(needle));
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <Autocomplete inputValue={query} onInputChange={setQuery}>
        <TextField aria-label="Personen suchen">
          <InputGroup>
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Name"
              autoFocus={autoFocus}
              onKeyDownCapture={(event) => {
                if (event.key === 'Escape') onEscape?.();
              }}
              onKeyDown={(event) => {
                // Moved to one (↑ ↓, or typed): the Autocomplete took it already.
                if (event.key !== 'Enter' || event.defaultPrevented) return;
                event.preventDefault();
                const first = shown[0];
                if (first) onPick(first);
              }}
            />
          </InputGroup>
        </TextField>
        <ListBox
          aria-label="Personen"
          items={shown}
          selectionMode={multiple ? 'multiple' : 'single'}
          selectedKeys={picked}
          onSelectionChange={(keys) => {
            if (keys === 'all') return;
            const added = shown.find((person) => keys.has(person.id) && !picked.has(person.id));
            const gone = shown.find((person) => !keys.has(person.id) && picked.has(person.id));
            const person = added ?? gone;
            if (person) onPick(person);
          }}
          renderEmptyState={() => (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              {people.length === 0
                ? 'Außer dir ist noch niemand im Workspace.'
                : 'Niemand mit diesem Namen.'}
            </p>
          )}
          className="max-h-80 min-h-0 overflow-y-auto"
        >
          {(person) => (
            <ListBoxItem id={person.id} textValue={person.name}>
              <UserAvatar author={person} size="sm" nativeTitle={false} />
              <span className="min-w-0 flex-1 truncate">{person.name}</span>
            </ListBoxItem>
          )}
        </ListBox>
      </Autocomplete>
    </div>
  );
}
