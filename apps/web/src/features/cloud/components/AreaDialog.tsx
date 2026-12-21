import { useId, useState, type FormEvent } from 'react';
import type { CloudArea, CloudAreaVisibility } from '@slider/shared';
import { useUpdateCloudArea } from '@/lib/api';
import { isWorkspaceOwn } from '../lib/areas';
import { Switch } from '@/components/ui/switch';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SegmentedControl } from '@/components/segmented-control';

/**
 * „Zugriff …“ (the user, 2026-12-21): who sees an area – everyone in the workspace or only its
 * people; an Unterbereich also as the one above. Its name is typed in its row („Umbenennen“).
 * Not for the workspace's own two nor one's own (`hasAreaAccess`).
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
  const update = useUpdateCloudArea(workspaceId);
  const [visibility, setVisibility] = useState<CloudAreaVisibility>(area.visibility);
  const pending = update.isPending;
  const error = update.error?.message;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    update.mutate({ id: area.id, visibility }, { onSuccess: onSaved });
  };

  return (
    <ConfirmDialog
      onClose={onClose}
      title={`Zugriff auf „${area.name}“`}
      tone="primary"
      confirmLabel="Sichern"
      form={formId}
      pending={pending}
      error={error}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {/* An Unterbereich: as the area above, for all, or for its people only. */}
        {area.parentId && (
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
        {!area.parentId && (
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

/** Whether an area has a „Zugriff …“ to set: not the workspace's own two, not one's own. */
export const hasAreaAccess = (area: CloudArea) => !isWorkspaceOwn(area) && !area.personal;
