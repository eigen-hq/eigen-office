import { AGENT_AVATAR_STYLES, type AgentAvatarStyle, type Workspace } from '@slider/shared';
import { generatedAgentAvatar } from '@slider/shared/avatars';
import { useSetAgentAvatars } from '@/lib/api';
import { PictureRow } from '@/components/picture-row';
import { SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { type ShowToast } from '@/lib/toast';
import { t } from '@/lib/i18n';

/**
 * „KI“: how the workspace's agents look. Admins change it, the others see it. What the AI runs on
 * (keys, models) is the platform's: nothing of it here.
 */
export function AiSection({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  return (
    <SettingGroup id="ki" title={t('KI')}>
      <AgentPictures workspace={workspace} onNotify={onNotify} />
    </SettingGroup>
  );
}

const STYLE_LABELS: Record<AgentAvatarStyle, string> = {
  flowers: t('Blumen'),
  // „Cameo“ of DiceBear.
  cameo: t('Köpfe'),
};

/** Agents of the preview: the same ones in each style, so the styles compare. */
const PREVIEW_SEEDS = ['vorschau-1', 'vorschau-2', 'vorschau-3'];

/**
 * The pictures the workspace's agents get, everywhere they are drawn: a style, kept at once – a
 * refusal toasts and brings the old one back.
 */
function AgentPictures({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const save = useSetAgentAvatars(workspace.id);
  const picked = workspace.agentAvatars;
  if (workspace.role !== 'admin')
    return (
      <SettingRow label={t('Bilder der Agenten')}>
        <SettingValue>{STYLE_LABELS[picked]}</SettingValue>
      </SettingRow>
    );
  return (
    <PictureRow
      label={t('Bilder der Agenten')}
      words={t('Avatar Aussehen')}
      options={AGENT_AVATAR_STYLES.map((style) => ({
        value: style,
        label: STYLE_LABELS[style],
        picture: (
          <span className="flex size-full items-center justify-center gap-2 bg-foreground/5">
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
