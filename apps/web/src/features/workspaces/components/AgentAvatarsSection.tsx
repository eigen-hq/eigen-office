import { AGENT_AVATAR_STYLES, type AgentAvatarStyle, type Workspace } from '@slider/shared';
import { generatedAgentAvatar } from '@/lib/generated-avatar';
import { useSetAgentAvatars } from '@/lib/api';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupCard } from '@/components/ui/radio-group';
import { type ShowToast } from '@/components/ui/sonner';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/** Each style's name, and whose it is. */
const STYLES: Record<AgentAvatarStyle, { label: string; source: string }> = {
  flowers: { label: 'Blumen', source: 'Eigener Stil „Glaze Flowers“' },
  cameo: { label: 'Köpfe', source: '„Cameo“ von DiceBear' },
};

/** Agents of the preview: the same ones in each style, so the styles compare. */
const PREVIEW_SEEDS = ['vorschau-1', 'vorschau-2', 'vorschau-3', 'vorschau-4'];

/**
 * „Agenten“: the pictures the workspace's agents get, everywhere they are drawn. One style is
 * always picked; admins pick another with a click or ←/→ (the kit's `RadioGroup`, React Aria), kept
 * at once – a refusal toasts and brings the old one back. The others see which one it is.
 */
export function AgentAvatarsSection({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const save = useSetAgentAvatars(workspace.id);
  const editable = workspace.role === 'admin';
  const picked = workspace.agentAvatars;

  const pick = (style: AgentAvatarStyle) => {
    if (!editable || style === picked) return;
    save.mutate(style, {
      onSuccess: () => onNotify(`Agenten: ${STYLES[style].label}`),
      onError: (error) => onNotify(error.message, 'danger'),
    });
  };

  return (
    <Card role="region" aria-label="Agenten" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Agenten
        </CardTitle>
        <CardDescription>
          {editable
            ? 'So sehen die Agenten des Workspace aus – überall, für alle Mitglieder.'
            : 'So sehen die Agenten des Workspace aus. Nur Admins können das ändern.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <RadioGroup
          aria-label="Bilder der Agenten"
          value={picked}
          onChange={(style) => pick(style as typeof picked)}
          isReadOnly={!editable}
          className="grid gap-2 sm:grid-cols-2"
        >
          {AGENT_AVATAR_STYLES.map((style) => (
            <RadioGroupCard
              key={style}
              value={style}
              className={cn(!editable && style !== picked && 'opacity-60')}
            >
              <span className="flex gap-2" aria-hidden>
                {PREVIEW_SEEDS.map((seed) => (
                  <img
                    key={seed}
                    src={generatedAgentAvatar(seed, style)}
                    alt=""
                    draggable={false}
                    className="size-10 shrink-0 rounded-control bg-placeholder object-cover"
                  />
                ))}
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium text-fg">{STYLES[style].label}</span>
                <span className="text-xs text-fg-subtle">{STYLES[style].source}</span>
              </span>
            </RadioGroupCard>
          ))}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
