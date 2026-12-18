import { useState } from 'react';
import { parseInviteToken } from '../lib/invites';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { FieldError } from '@/components/ui/field';
import { Icon } from '@/components/icon';

/** Paste an invite link or code → the `/join/:token` page with its preview and "Beitreten". */
export function JoinByCodeForm({ onJoin }: { onJoin: (token: string) => void }) {
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const token = parseInviteToken(value);
  const error =
    touched && value.trim() !== '' && !token
      ? 'Das ist kein Einladungslink. Er sieht so aus: …/join/abc123…'
      : null;

  return (
    <form
      noValidate
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (token) onJoin(token);
      }}
    >
      <TextField
        aria-label="Einladungslink oder Code"
        value={value}
        onChange={setValue}
        isInvalid={!!error}
        className="min-w-0 flex-1"
      >
        <InputGroup className="h-9">
          <InputGroupAddon>
            <Icon name="link" size={16} />
          </InputGroupAddon>
          <InputGroupInput placeholder="Einladungslink oder Code" autoComplete="off" />
        </InputGroup>
        <FieldError>{error}</FieldError>
      </TextField>
      <Button type="submit" size="xl" variant="outline" isDisabled={value.trim() === ''}>
        Beitreten
      </Button>
    </form>
  );
}
