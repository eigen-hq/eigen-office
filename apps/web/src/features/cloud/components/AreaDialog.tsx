import { useId, useState, type FormEvent } from 'react';
import type { CloudArea, CloudAreaVisibility } from '@slider/shared';
import { useUpdateCloudArea } from '@/lib/api';
import { isWorkspaceOwn } from '../lib/areas';
import { Switch } from '@/components/ui/switch';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ValueChoice } from '@/components/value-choice';
import { t } from '@/lib/i18n';

/**
 * „Zugriff …“ (the user, 2026-12-21): who sees an area – everyone in the workspace or only its
 * people; an Unterbereich also as the one above. Its name is typed in its row („Umbenennen“).
 * Not for the workspace's own two nor one's own (`hasAreaAccess`).
 */
export function AreaDialog({
  workspaceId,
  area,
  onClose,
}: {
  workspaceId: string;
  area: CloudArea;
  onClose: () => void;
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
    update.mutate({ id: area.id, visibility }, { onSuccess: onClose });
  };

  return (
    <ConfirmDialog
      onClose={onClose}
      title={t('Zugriff auf „{{name}}“', { name: area.name })}
      tone="primary"
      confirmLabel={t('Sichern')}
      form={formId}
      pending={pending}
      error={error}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {/* An Unterbereich: as the area above, for all, or for its people only. */}
        {area.parentId && (
          <Field>
            <FieldLabel>{t('Wer ihn sieht')}</FieldLabel>
            <ValueChoice
              label={t('Wer den Bereich sieht')}
              value={visibility}
              onChange={setVisibility}
              segments={[
                { value: 'parent', label: t('Wie darüber') },
                { value: 'workspace', label: t('Alle') },
                { value: 'members', label: t('Nur seine Personen') },
              ]}
            />
            <FieldDescription>
              {visibility === 'parent'
                ? t('Wer den Bereich darüber sieht, sieht ihn – seine Personen dazu.')
                : visibility === 'workspace'
                  ? t('Alle im Workspace sehen ihn.')
                  : t('Nur wer dazugehört. Admins sehen, dass es ihn gibt, nicht hinein.')}
            </FieldDescription>
          </Field>
        )}
        {!area.parentId && (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={switchId}>{t('Nur für die Personen des Bereichs')}</FieldLabel>
              <FieldDescription id={`${switchId}-description`}>
                {t(
                  'Aus: alle im Workspace sehen den Bereich. An: nur wer dazugehört. Admins sehen, dass es ihn gibt, nicht hinein.',
                )}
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
