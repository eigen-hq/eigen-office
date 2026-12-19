import { useId, useState } from 'react';
import {
  DEFAULT_AI_NAME,
  MAX_AI_NAME_LENGTH,
  updateWorkspaceAiInputSchema,
  type Workspace,
  type WorkspaceAi,
} from '@slider/shared';
import { useUpdateWorkspaceAi, useWorkspaceAi } from '@/lib/api';
import { Empty } from '@/components/ui/empty';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { type ShowToast } from '@/lib/toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/**
 * „KI“: what the workspace calls its AI and – where spoken words become text – whether an agent
 * writes along in its calls. Admins change it, the others see it. What the AI runs on (keys,
 * models) is the platform's: nothing of it here.
 */
export function AiSection({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const ai = useWorkspaceAi(workspace.id);
  const editable = workspace.role === 'admin';

  return (
    <Card role="region" aria-label="KI" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          KI
        </CardTitle>
        <CardDescription>
          {editable
            ? 'So heißt die KI in Kommentaren, Chats und Anrufen.'
            : 'So heißt die KI in Kommentaren, Chats und Anrufen. Nur Admins können das ändern.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {ai.isError ? (
          <FieldError>{ai.error.message}</FieldError>
        ) : !ai.data ? (
          <Empty aria-busy>
            <Spinner />
          </Empty>
        ) : (
          <FieldGroup>
            <NameForm
              workspaceId={workspace.id}
              saved={ai.data}
              editable={editable}
              onNotify={onNotify}
            />
            {ai.data.hearsCalls && (
              <>
                <FieldSeparator />
                <CallNotesToggle
                  workspaceId={workspace.id}
                  saved={ai.data.callNotes}
                  editable={editable}
                  onNotify={onNotify}
                />
              </>
            )}
          </FieldGroup>
        )}
      </CardContent>
    </Card>
  );
}

/** What the AI is called in chats and comments; empty gives back `KI`. */
function NameForm({
  workspaceId,
  saved,
  editable,
  onNotify,
}: {
  workspaceId: string;
  saved: WorkspaceAi;
  editable: boolean;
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
      <TextField value={name} onChange={setName} isReadOnly={!editable} isInvalid={!parsed.success}>
        <Label>Name</Label>
        {/* The field and its button in one row (shadcn's input with a button). */}
        <div className="flex items-center gap-2">
          <Input maxLength={MAX_AI_NAME_LENGTH} placeholder={DEFAULT_AI_NAME} />
          {editable && (
            <Button type="submit" isDisabled={!changed} isPending={update.isPending}>
              {update.isPending && <Spinner data-icon="inline-start" />}
              Speichern
            </Button>
          )}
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
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={switchId}>Notizen in Anrufen</FieldLabel>
        <FieldDescription id={`${switchId}-description`}>
          In jedem Anruf in einer Unterhaltung schreibt ein Agent mit und antwortet, wenn man ihn
          anspricht. Danach stehen Notizen, Beschlüsse und Aufgaben beim Anruf. Alle im Anruf sehen
          es an einem Zeichen; gilt ab dem nächsten Anruf.
        </FieldDescription>
      </FieldContent>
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
        aria-describedby={`${switchId}-description`}
      />
    </Field>
  );
}
