import { useId, useState } from 'react';
import {
  AGENT_AVATAR_STYLES,
  DEFAULT_AI_NAME,
  MAX_AI_NAME_LENGTH,
  updateWorkspaceAiInputSchema,
  type AgentAvatarStyle,
  type Workspace,
} from '@slider/shared';
import { generatedAgentAvatar } from '@slider/shared/avatars';
import { useSetAgentAvatars, useUpdateWorkspaceAi, useWorkspaceAi } from '@/lib/api';
import { PictureRow } from '@/components/picture-row';
import { FieldError } from '@/components/ui/field';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { SettingTextField } from '@/components/setting-text-field';
import { Switch } from '@/components/ui/switch';
import { type ShowToast } from '@/lib/toast';

/**
 * „KI“: what the workspace calls its AI, how its agents look and – where spoken words become text –
 * whether an agent writes along in its calls. Admins change it, the others see it. What the AI runs
 * on (keys, models) is the platform's: nothing of it here.
 */
export function AiSection({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const ai = useWorkspaceAi(workspace.id);
  const { mutateAsync: save } = useUpdateWorkspaceAi(workspace.id);
  const editable = workspace.role === 'admin';

  return (
    <SettingGroup id="ki" title="KI">
      {ai.isError ? (
        <FieldError>{ai.error.message}</FieldError>
      ) : (
        <SettingRow label="Name der KI" hint="So heißt sie in Chats und Kommentaren.">
          {ai.data &&
            (editable ? (
              <SettingTextField
                key={workspace.id}
                label="Name der KI"
                saved={ai.data.aiName}
                placeholder={DEFAULT_AI_NAME}
                maxLength={MAX_AI_NAME_LENGTH}
                check={(name) =>
                  updateWorkspaceAiInputSchema.safeParse({ name }).error?.issues[0]?.message ?? null
                }
                // Empty gives back `KI`.
                onSave={(name) => save({ name })}
              />
            ) : (
              <SettingValue>{ai.data.aiName}</SettingValue>
            ))}
        </SettingRow>
      )}
      <AgentPictures workspace={workspace} onNotify={onNotify} />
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

const STYLE_LABELS: Record<AgentAvatarStyle, string> = {
  flowers: 'Blumen',
  // „Cameo“ of DiceBear.
  cameo: 'Köpfe',
};

/** Agents of the preview: the same ones in each style, so the styles compare. */
const PREVIEW_SEEDS = ['vorschau-1', 'vorschau-2'];

/**
 * The pictures the workspace's agents get, everywhere they are drawn: a style, kept at once – a
 * refusal toasts and brings the old one back.
 */
function AgentPictures({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const save = useSetAgentAvatars(workspace.id);
  const picked = workspace.agentAvatars;
  if (workspace.role !== 'admin')
    return (
      <SettingRow label="Bilder der Agenten">
        <SettingValue>{STYLE_LABELS[picked]}</SettingValue>
      </SettingRow>
    );
  return (
    <PictureRow
      label="Bilder der Agenten"
      words="Avatar Aussehen"
      options={AGENT_AVATAR_STYLES.map((style) => ({
        value: style,
        label: STYLE_LABELS[style],
        picture: (
          <span className="flex size-full items-center justify-center gap-2 bg-muted">
            {PREVIEW_SEEDS.map((seed) => (
              <img
                key={seed}
                src={generatedAgentAvatar(seed, style)}
                alt=""
                draggable={false}
                className="size-10 rounded-lg object-cover"
              />
            ))}
          </span>
        ),
      }))}
      value={picked}
      onChange={(style) => {
        if (style === picked) return;
        save.mutate(style, { onError: (error) => onNotify(error.message, 'danger') });
      }}
    />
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
