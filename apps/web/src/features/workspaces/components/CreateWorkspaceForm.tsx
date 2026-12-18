import { useState, type ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { useCreateWorkspace } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldDescription, FieldError } from '@/components/ui/field';

const MAX_NAME = 80;

/** Name field + "Workspace erstellen"; calls `onCreated` once `/me` knows the new workspace. */
export function CreateWorkspaceForm({
  onCreated,
  autoFocus = false,
  secondaryAction,
}: {
  onCreated: (workspace: Workspace) => void;
  autoFocus?: boolean;
  /** E.g. "Abbrechen" in the dialog. */
  secondaryAction?: ReactNode;
}) {
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const create = useCreateWorkspace();
  const trimmed = name.trim();
  const error =
    touched && trimmed === '' ? 'Gib dem Workspace einen Namen.' : create.error?.message;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (trimmed === '') return;
        create.mutate(trimmed, { onSuccess: onCreated });
      }}
    >
      <TextField
        value={name}
        onChange={(text) => {
          setName(text);
          if (create.error) create.reset();
        }}
        isInvalid={!!error}
      >
        <Label>Name</Label>
        <Input
          placeholder="z. B. Marketing oder Agentur Nord"
          maxLength={MAX_NAME}
          autoFocus={autoFocus}
          className="h-9"
        />
        <FieldDescription>
          Den Namen sehen alle Mitglieder. Du kannst ihn später ändern.
        </FieldDescription>
        <FieldError>{error ?? null}</FieldError>
      </TextField>
      <div className="flex justify-end gap-2">
        {secondaryAction}
        <Button type="submit" size="xl" isPending={create.isPending}>
          {create.isPending && <Spinner data-icon="inline-start" />}
          Workspace erstellen
        </Button>
      </div>
    </form>
  );
}
