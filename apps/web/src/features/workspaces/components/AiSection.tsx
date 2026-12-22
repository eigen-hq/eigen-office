import { useId, useState } from 'react';
import {
  DEFAULT_AI_NAME,
  MAX_AI_NAME_LENGTH,
  updateWorkspaceAiInputSchema,
  type Workspace,
  type WorkspaceAi,
} from '@slider/shared';
import { useUpdateWorkspaceAi, useWorkspaceAi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { Switch } from '@/components/ui/switch';
import { type ShowToast } from '@/lib/toast';

/**
 * „KI“: what the workspace calls its AI and – where spoken words become text – whether an agent
 * writes along in its calls. Admins change it, the others see it. What the AI runs on (keys,
 * models) is the platform's: nothing of it here.
 */
export function AiSection({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const ai = useWorkspaceAi(workspace.id);
  const editable = workspace.role === 'admin';

  return (
    <SettingGroup id="ki" title="KI">
      {ai.isError ? (
        <FieldError className="px-2">{ai.error.message}</FieldError>
      ) : (
        <SettingRow label="Name der KI">
          {ai.data &&
            (editable ? (
              <NameForm workspaceId={workspace.id} saved={ai.data} onNotify={onNotify} />
            ) : (
              <SettingValue>{ai.data.aiName}</SettingValue>
            ))}
        </SettingRow>
      )}
      {ai.data?.hearsCalls && (
        <CallNotesToggle
          workspaceId={workspace.id}
          saved={ai.data.callNotes}
          editable={editable}
          onNotify={onNotify}
        />
      )}
    </SettingGroup>
  );
}

/** What the AI is called in chats and comments; empty gives back `KI`. */
function NameForm({
  workspaceId,
  saved,
  onNotify,
}: {
  workspaceId: string;
  saved: WorkspaceAi;
  onNotify: ShowToast;
}) {
  const [name, setName] = useState(saved.aiName);
  const update = useUpdateWorkspaceAi(workspaceId);
  const parsed = updateWorkspaceAiInputSchema.safeParse({ name });
  const changed = parsed.success && (parsed.data.name || DEFAULT_AI_NAME) !== saved.aiName;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed) return;
        update.mutate(parsed.data, {
          onSuccess: (next) => setName(next.aiName),
          onError: (error) => onNotify(error.message, 'danger'),
        });
      }}
    >
      <TextField
        aria-label="Name der KI"
        value={name}
        onChange={setName}
        isInvalid={!parsed.success}
      >
        {/* The field and its button in one row (shadcn's input with a button). */}
        <div className="flex items-center gap-2">
          <Input maxLength={MAX_AI_NAME_LENGTH} placeholder={DEFAULT_AI_NAME} />
          <Button type="submit" isDisabled={!changed} isPending={update.isPending}>
            {update.isPending && <Spinner data-icon="inline-start" />}
            Speichern
          </Button>
        </div>
        <FieldError>{parsed.success ? null : parsed.error.issues[0]?.message}</FieldError>
      </TextField>
    </form>
  );
}

/** Whether an agent writes along in the workspace's calls – at once, back on a refusal. */
function CallNotesToggle({
  workspaceId,
  saved,
  editable,
  onNotify,
}: {
  workspaceId: string;
  saved: boolean;
  editable: boolean;
  onNotify: ShowToast;
}) {
  const switchId = useId();
  const [on, setOn] = useState(saved);
  const update = useUpdateWorkspaceAi(workspaceId);
  return (
    <SettingRow
      label="Notizen in Anrufen"
      controlId={switchId}
      hint="Ein Agent schreibt in jedem Anruf mit – alle darin sehen es an einem Zeichen."
      hintId={`${switchId}-hint`}
    >
      <Switch
        id={switchId}
        isSelected={on}
        isReadOnly={!editable}
        onChange={(next) => {
          setOn(next);
          update.mutate(
            { callNotes: next },
            {
              onError: (error) => {
                setOn(!next);
                onNotify(error.message, 'danger');
              },
            },
          );
        }}
        aria-describedby={`${switchId}-hint`}
      />
    </SettingRow>
  );
}
