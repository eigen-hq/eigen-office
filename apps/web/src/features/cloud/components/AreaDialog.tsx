import { useId, useState, type FormEvent } from 'react';
import type { CloudArea, CloudAreaVisibility } from '@slider/shared';
import { useUpdateCloudArea } from '@/lib/api';
import { isWorkspaceOwn } from '../lib/areas';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SegmentedControl } from '@/components/segmented-control';

/**
 * „Bereich bearbeiten“: a name, what it is for, its colour, and whether everyone in the workspace
 * sees it or only its people. A new one is typed where it will stand in the side bar
 * (`NewAreaRow`).
 */
export function AreaDialog({
  workspaceId,
  area,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  area: CloudArea;
  onClose: () => void;
  onSaved: (area: CloudArea) => void;
}) {
  const switchId = useId();
  const formId = useId();
  // The workspace's own two keep their names and who sees them.
  const fixed = isWorkspaceOwn(area);
  const update = useUpdateCloudArea(workspaceId);
  const [name, setName] = useState(area.name);
  const [description, setDescription] = useState(area.description);
  const [visibility, setVisibility] = useState<CloudAreaVisibility>(area.visibility);
  const pending = update.isPending;
  const error = update.error?.message;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // No colour to pick (the user, 2026-12-21): it keeps the one it has.
    const input = {
      name: name.trim(),
      description: description.trim(),
      color: area.color,
      visibility,
    };
    if (!input.name || pending) return;
    update.mutate({ id: area.id, ...input }, { onSuccess: onSaved });
  };

  return (
    <ConfirmDialog
      onClose={onClose}
      title="Bereich bearbeiten"
      tone="primary"
      confirmLabel="Sichern"
      form={formId}
      pending={pending}
      confirmDisabled={!name.trim()}
      error={error}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {/* The workspace's own two: their names and who sees them stay. */}
        {!fixed && (
          <TextField value={name} onChange={setName}>
            <Label>Name</Label>
            <Input placeholder="z. B. Vertrieb" maxLength={60} autoFocus autoComplete="off" />
          </TextField>
        )}
        <TextField value={description} onChange={setDescription}>
          <Label>Wofür</Label>
          <Input
            placeholder="z. B. Angebote, Pitches und Verträge"
            maxLength={200}
            autoFocus={fixed}
            autoComplete="off"
          />
        </TextField>
        {/* An Unterbereich: as the area above, for all, or for its people only. */}
        {!fixed && !area.personal && area.parentId && (
          <Field>
            <FieldLabel>Wer ihn sieht</FieldLabel>
            <SegmentedControl
              label="Wer den Bereich sieht"
              value={visibility}
              onChange={setVisibility}
              segments={[
                { value: 'parent', label: 'Wie darüber' },
                { value: 'workspace', label: 'Alle' },
                { value: 'members', label: 'Nur seine Personen' },
              ]}
            />
            <FieldDescription>
              {visibility === 'parent'
                ? 'Wer den Bereich darüber sieht, sieht ihn – seine Personen dazu.'
                : visibility === 'workspace'
                  ? 'Alle im Workspace sehen ihn.'
                  : 'Nur wer dazugehört und die Admins.'}
            </FieldDescription>
          </Field>
        )}
        {!fixed && !area.personal && !area.parentId && (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={switchId}>Nur für die Personen des Bereichs</FieldLabel>
              <FieldDescription id={`${switchId}-description`}>
                Aus: alle im Workspace sehen den Bereich. An: nur wer dazugehört und die Admins.
              </FieldDescription>
            </FieldContent>
            <Switch
              id={switchId}
              isSelected={visibility === 'members'}
              onChange={(only) => setVisibility(only ? 'members' : 'workspace')}
              aria-describedby={`${switchId}-description`}
            />
          </Field>
        )}
      </form>
    </ConfirmDialog>
  );
}
