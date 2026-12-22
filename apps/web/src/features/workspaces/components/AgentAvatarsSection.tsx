import { AGENT_AVATAR_STYLES, type AgentAvatarStyle, type Workspace } from '@slider/shared';
import { generatedAgentAvatar } from '@/lib/generated-avatar';
import { useSetAgentAvatars } from '@/lib/api';
import type { Segment } from '@/components/segmented-control';
import { ValueChoice } from '@/components/value-choice';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { type ShowToast } from '@/lib/toast';

const STYLE_LABELS: Record<AgentAvatarStyle, string> = {
  flowers: 'Blumen',
  // „Cameo“ of DiceBear.
  cameo: 'Köpfe',
};

/** Agents of the preview: the same ones in each style, so the styles compare. */
const PREVIEW_SEEDS = ['vorschau-1', 'vorschau-2', 'vorschau-3'];

function Preview({ style }: { style: AgentAvatarStyle }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {PREVIEW_SEEDS.map((seed) => (
        <img
          key={seed}
          src={generatedAgentAvatar(seed, style)}
          alt=""
          draggable={false}
          className="size-5 shrink-0 rounded-sm bg-muted object-cover"
        />
      ))}
    </span>
  );
}

/**
 * „Agenten“: the pictures the workspace's agents get, everywhere they are drawn. Admins pick a
 * style, kept at once – a refusal toasts and brings the old one back. The others see which it is.
 */
export function AgentAvatarsSection({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const save = useSetAgentAvatars(workspace.id);
  const picked = workspace.agentAvatars;
  const segments: readonly Segment<AgentAvatarStyle>[] = AGENT_AVATAR_STYLES.map((style) => ({
    value: style,
    label: STYLE_LABELS[style],
    lead: <Preview style={style} />,
  }));

  return (
    <SettingGroup id="agenten" title="Agenten">
      <SettingRow label="Bilder der Agenten">
        {workspace.role === 'admin' ? (
          <ValueChoice
            label="Bilder der Agenten"
            segments={segments}
            value={picked}
            onChange={(style) => {
              if (style === picked) return;
              save.mutate(style, { onError: (error) => onNotify(error.message, 'danger') });
            }}
          />
        ) : (
          <SettingValue>{STYLE_LABELS[picked]}</SettingValue>
        )}
      </SettingRow>
    </SettingGroup>
  );
}
